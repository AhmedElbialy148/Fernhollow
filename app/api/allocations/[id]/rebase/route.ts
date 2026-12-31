/**
 * POST /api/allocations/[id]/rebase
 *
 * Capitalizes a compounding note: settles the current position and opens a new one in the
 * **same project** whose principal is the old principal plus the unpaid interest accrued up to
 * the anniversary. Interest then accrues on that grown principal.
 *
 * Why re-basing rather than compounding in the formula: AppFolio capitalizes exactly this
 * way, so imported principals already contain prior interest. Two of them reproduce
 * arithmetically to the cent —
 *
 *   100,000 x (1 + 0.15 x 366/365) = 115,041.10   (stored verbatim)
 *   300,000 x (1 + 0.15 x 366/365) = 345,123.29   (stored verbatim)
 *
 * — so compounding inside `accrueInterest` as well would have counted the same interest
 * twice. Accrual stays simple and
 * capitalization is this explicit, audited step.
 *
 * Only `investment_type = 'compounded interest'` notes are eligible, and only once their
 * anniversary has passed.
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { AllocationStatusEnum, ModuleKey } from "@/lib/constants";
import { defineRoute } from "@/shared/api/run-route";
import { requireAuth, requirePermission } from "@/shared/api/guards/rbac";
import { AuditAction, AuditEntityType, writeAuditEvent } from "@/lib/audit";
import {
  isCapitalizationDue,
  nextCapitalizationDate,
  reBasedPrincipal,
  resolveInterestBasis,
} from "@/lib/interest-basis";
import { parseUTCDate, todayUTC } from "@/lib/utils";

const SOURCE_SELECT =
  "id, investor_org_id, project_id, company_id, allocation_amount, accrual_basis_amount, " +
  "interest_rate_percentage, investment_type, investment_date, note_maturity_date, status, " +
  "inactive_date, payment_term, investment_method, transactions(amount)";

/** The source row as selected above. */
type RebaseSourceRow = {
  id: string;
  investor_org_id: string;
  project_id: string;
  company_id: string | null;
  allocation_amount: number | string;
  accrual_basis_amount: number | string | null;
  interest_rate_percentage: number | string;
  investment_type: string | null;
  investment_date: string | null;
  note_maturity_date: string | null;
  status: string;
  inactive_date: string | null;
  payment_term: string | null;
  investment_method: string | null;
  transactions: { amount: number | string }[] | null;
};

export const POST = defineRoute({
  guards: [requireAuth({ allowInDemo: true }), requirePermission(ModuleKey.INVESTORS, "can_edit")],
  handler: async function rebaseAllocation(_request, ctx) {
    try {
      const { id: sourceId } = ctx.params;
      const db = await createAdminClient();

      const { data: raw, error: sourceError } = await db
        .from("allocations")
        .select(SOURCE_SELECT)
        .eq("id", sourceId)
        .single();

      if (sourceError || !raw) {
        return NextResponse.json({ error: "Allocation not found" }, { status: 404 });
      }
      const source = raw as unknown as RebaseSourceRow;

      if (String(source.status).toLowerCase() === AllocationStatusEnum.INACTIVE) {
        return NextResponse.json(
          { error: "This allocation is already settled" },
          { status: 409 },
        );
      }

      const invDate = parseUTCDate(source.investment_date);
      if (!invDate) {
        return NextResponse.json(
          { error: "This allocation has no investment date, so no anniversary can be determined" },
          { status: 400 },
        );
      }

      const rate = Number(source.interest_rate_percentage) || 0;
      const basis = resolveInterestBasis(source.investment_type, rate);

      if (basis.capitalization !== "annual") {
        return NextResponse.json(
          { error: "Only compounded-interest notes capitalize; this one accrues simple interest" },
          { status: 400 },
        );
      }

      const asOf = todayUTC();
      if (!isCapitalizationDue(basis, invDate, asOf)) {
        const due = nextCapitalizationDate(basis, invDate);
        return NextResponse.json(
          {
            error: `Not yet due to capitalize — next anniversary is ${due?.toISOString().slice(0, 10)}`,
          },
          { status: 409 },
        );
      }

      const capitalizationDate = nextCapitalizationDate(basis, invDate)!;
      const capDateStr = capitalizationDate.toISOString().slice(0, 10);

      // Interest earns on the accrual basis, which for an already-reallocated note is the
      // original principal rather than the position.
      const currentBasis = Number(source.accrual_basis_amount) || Number(source.allocation_amount) || 0;
      const position = Number(source.allocation_amount) || 0;
      const grownBasis = reBasedPrincipal(basis, currentBasis, invDate, capitalizationDate);
      const accruedInterest = grownBasis - currentBasis;

      if (accruedInterest <= 0) {
        return NextResponse.json(
          { error: "No interest has accrued to capitalize" },
          { status: 400 },
        );
      }

      // Interest already paid out has left the position, so only the rest is added to it.
      // Same rule as the reallocate route: available interest = accrued - paid.
      const paid = (source.transactions ?? []).reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
      if (paid > accruedInterest + 0.01) {
        // The excess belongs to the next period, and the new allocation would lose it.
        return NextResponse.json(
          {
            error: `Payments on this allocation (${paid.toFixed(2)}) exceed the interest being capitalized (${accruedInterest.toFixed(2)}). Correct the payments first.`,
          },
          { status: 409 },
        );
      }
      const capitalizedInterest = Math.max(0, accruedInterest - paid);

      // The new position carries the whole balance forward, and from here it is all
      // principal — that is what capitalizing means — so basis and amount are equal.
      const newAmount = position + capitalizedInterest;

      const { data: created, error: insertError } = await db
        .from("allocations")
        .insert({
          investor_org_id: source.investor_org_id,
          project_id: source.project_id,
          company_id: source.company_id,
          created_by_user_id: ctx.principal.id,
          allocation_amount: newAmount,
          accrual_basis_amount: newAmount,
          source_allocation_id: source.id,
          interest_rate_percentage: rate,
          investment_method: source.investment_method ?? "cash",
          investment_type: source.investment_type,
          payment_term: source.payment_term,
          // The term does not restart because interest capitalized.
          note_maturity_date: source.note_maturity_date,
          investment_date: capDateStr,
          status: AllocationStatusEnum.ACTIVE,
        })
        .select("id, allocation_amount, accrual_basis_amount, investment_date")
        .single();

      if (insertError || !created) {
        return NextResponse.json(
          { error: `Failed to create the re-based allocation: ${insertError?.message}` },
          { status: 500 },
        );
      }

      const { error: updateError } = await db
        .from("allocations")
        .update({
          status: AllocationStatusEnum.INACTIVE,
          inactive_date: capDateStr,
          // The new allocation holds the whole balance. Totals add up every allocation,
          // settled ones too, so a balance left here would be counted twice.
          allocation_amount: 0,
          accrual_basis_amount: null,
        })
        .eq("id", source.id);

      if (updateError) {
        // Compensate: PostgREST gives no transaction, and leaving both live would double
        // the investor's position.
        await db.from("allocations").delete().eq("id", created.id);
        return NextResponse.json(
          { error: `Failed to settle the previous position: ${updateError.message}` },
          { status: 500 },
        );
      }

      const audited = await writeAuditEvent(db, {
        actorUserId: ctx.principal.id,
        action: AuditAction.ALLOCATION_REBASED,
        entityType: AuditEntityType.ALLOCATION,
        entityId: source.id,
        payload: {
          capitalization_date: capDateStr,
          project_id: source.project_id,
          investor_org_id: source.investor_org_id,
          before: { allocation_amount: position, accrual_basis_amount: currentBasis },
          capitalized_interest: capitalizedInterest,
          after: { allocation_id: created.id, allocation_amount: newAmount },
        },
      });

      return NextResponse.json(
        {
          message: "Interest capitalized",
          capitalization_date: capDateStr,
          capitalized_interest: capitalizedInterest,
          previous: { id: source.id, status: AllocationStatusEnum.INACTIVE },
          current: created,
          audited,
        },
        { status: 200 },
      );
    } catch (error: unknown) {
      console.error("Error re-basing allocation:", error);
      return NextResponse.json({ error: "Failed to capitalize interest" }, { status: 500 });
    }
  },
});
