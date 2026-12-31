/**
 * POST /api/allocations/[id]/reallocate
 *
 * Moves one investor's position out of a project without closing that project.
 *
 * The existing Distribution & Reallocation popup does the same job client-side, looping
 * over generic CRUD endpoints with no transaction boundary — a failure part-way leaves the
 * source allocation active and orphan destinations created. This route is the server-side
 * replacement for both callers.
 *
 * Three things it does that the old flow did not:
 *
 *  1. **Splits principal from accrued interest.** The popup only ever saw a fused
 *     `amountDue`, so an admin could not say how much of each to move.
 *  2. **Sets `accrual_basis_amount` on each destination** to the principal moved, so the
 *     transferred interest does not itself start earning interest. The old flow wrote
 *     `allocation_amount = principal + accrued` with no basis and silently compounded.
 *  3. **Writes an audit row** recording source, destinations, amounts, date and actor.
 *
 * The source project's status is never touched — this is not a closeout.
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { AllocationStatusEnum, ModuleKey } from "@/lib/constants";
import { defineRoute } from "@/shared/api/run-route";
import { requireAuth, requirePermission } from "@/shared/api/guards/rbac";
import { AuditAction, AuditEntityType, writeAuditEvent } from "@/lib/audit";
import {
  allocationRowToDistributionInput,
  computeAllocationDistribution,
} from "@/lib/monthly-distributions";

/** Cents tolerance when comparing requested amounts against the available position. */
const EPSILON = 0.01;

const SOURCE_SELECT =
  "id, investor_org_id, project_id, company_id, allocation_amount, accrual_basis_amount, " +
  "interest_rate_percentage, investment_type, investment_date, note_maturity_date, status, " +
  "inactive_date, payment_term, investment_method, investor_org:orgs(note_expiration_date), transactions(amount, transfer_date, created_at)";

/**
 * The source row as selected above. Declared explicitly because the nested `transactions`
 * embed defeats PostgREST's inferred result type.
 */
type SourceAllocationRow = {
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
  investor_org: { note_expiration_date: string | null } | null;
  transactions: { amount: number; transfer_date: string | null; created_at: string | null }[] | null;
};

interface DestinationInput {
  project_id: string;
  principal: number;
  interest: number;
}

/** Parsed and validated request body. */
interface ReallocateBody {
  destinations: DestinationInput[];
  /** ISO date the move is effective; defaults to today. */
  date: string;
}

function parseBody(raw: unknown): { ok: true; body: ReallocateBody } | { ok: false; error: string } {
  const data = raw as Record<string, unknown> | null;
  if (!data || typeof data !== "object") return { ok: false, error: "Body must be an object" };

  const rawDestinations = data.destinations;
  if (!Array.isArray(rawDestinations) || rawDestinations.length === 0) {
    return { ok: false, error: "At least one destination is required" };
  }

  const destinations: DestinationInput[] = [];
  for (const entry of rawDestinations) {
    const d = entry as Record<string, unknown>;
    const projectId = typeof d.project_id === "string" ? d.project_id.trim() : "";
    const principal = Number(d.principal ?? 0);
    const interest = Number(d.interest ?? 0);

    if (!projectId) return { ok: false, error: "Each destination needs a project_id" };
    if (!Number.isFinite(principal) || !Number.isFinite(interest)) {
      return { ok: false, error: "Destination amounts must be numbers" };
    }
    if (principal < 0 || interest < 0) {
      return { ok: false, error: "Destination amounts cannot be negative" };
    }
    if (principal + interest <= 0) {
      return { ok: false, error: "Each destination must move a non-zero amount" };
    }
    destinations.push({ project_id: projectId, principal, interest });
  }

  const date =
    typeof data.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data.date)
      ? data.date
      : new Date().toISOString().slice(0, 10);

  return { ok: true, body: { destinations, date } };
}

export const POST = defineRoute({
  guards: [requireAuth({ allowInDemo: true }), requirePermission(ModuleKey.INVESTORS, "can_edit")],
  handler: async function reallocateAllocation(request, ctx) {
    try {
      const { id: sourceId } = ctx.params;
      const parsed = parseBody(await request.json().catch(() => null));
      if (!parsed.ok) {
        return NextResponse.json({ error: parsed.error }, { status: 400 });
      }
      const { destinations, date } = parsed.body;

      const db = await createAdminClient();

      const { data: sourceRaw, error: sourceError } = await db
        .from("allocations")
        .select(SOURCE_SELECT)
        .eq("id", sourceId)
        .single();

      if (sourceError || !sourceRaw) {
        return NextResponse.json({ error: "Allocation not found" }, { status: 404 });
      }
      const source = sourceRaw as unknown as SourceAllocationRow;
      if (String(source.status).toLowerCase() === AllocationStatusEnum.INACTIVE) {
        return NextResponse.json(
          { error: "This allocation is already settled and cannot be reallocated" },
          { status: 409 },
        );
      }

      // What is actually available to move, from the same engine the rest of the app uses.
      const distribution = computeAllocationDistribution(
        allocationRowToDistributionInput(source as unknown as Record<string, unknown>),
      );
      const availablePrincipal = Number(source.allocation_amount) || 0;
      const availableInterest = Math.max(0, distribution.accruedInterest - distribution.paidToDate);

      const principalMoved = destinations.reduce((s, d) => s + d.principal, 0);
      const interestMoved = destinations.reduce((s, d) => s + d.interest, 0);

      if (principalMoved > availablePrincipal + EPSILON) {
        return NextResponse.json(
          {
            error: `Principal requested (${principalMoved.toFixed(2)}) exceeds the position (${availablePrincipal.toFixed(2)})`,
          },
          { status: 400 },
        );
      }
      if (interestMoved > availableInterest + EPSILON) {
        return NextResponse.json(
          {
            error: `Accrued interest requested (${interestMoved.toFixed(2)}) exceeds what has accrued (${availableInterest.toFixed(2)})`,
          },
          { status: 400 },
        );
      }

      const projectIds = [...new Set(destinations.map((d) => d.project_id))];
      const { data: projectRows } = await db
        .from("projects")
        .select("id, company_id")
        .in("id", projectIds);
      const knownProjects = new Map(
        (projectRows ?? []).map((p) => [String(p.id), (p as { company_id: string | null }).company_id]),
      );
      const unknown = projectIds.filter((p) => !knownProjects.has(p));
      if (unknown.length > 0) {
        return NextResponse.json(
          { error: `Unknown destination project: ${unknown.join(", ")}` },
          { status: 400 },
        );
      }

      // Destinations carry principal + interest as their position, but accrue only on the
      // principal — this is the rule that prevents interest-on-interest.
      const rows = destinations.map((d) => ({
        investor_org_id: source.investor_org_id,
        project_id: d.project_id,
        company_id: knownProjects.get(d.project_id) ?? source.company_id ?? null,
        created_by_user_id: ctx.principal.id,
        allocation_amount: d.principal + d.interest,
        accrual_basis_amount: d.principal,
        source_allocation_id: source.id,
        interest_rate_percentage: Number(source.interest_rate_percentage) || 0,
        investment_method: source.investment_method ?? "cash",
        investment_type: source.investment_type,
        payment_term: source.payment_term,
        // Carried over deliberately: the note's term does not restart because the money
        // moved. The old popup dropped this, leaving reallocated notes with no maturity
        // cap so they accrued forever.
        note_maturity_date: source.note_maturity_date,
        investment_date: date,
        status: AllocationStatusEnum.ACTIVE,
      }));

      const { data: created, error: insertError } = await db
        .from("allocations")
        .insert(rows)
        .select("id, project_id, allocation_amount, accrual_basis_amount");

      if (insertError) {
        return NextResponse.json(
          { error: `Failed to create destination allocations: ${insertError.message}` },
          { status: 500 },
        );
      }

      // Reduce the source by what left it. A fully-emptied position is settled; a partial
      // move leaves the remainder live, which is the whole point of not closing the project.
      const remainingPrincipal = availablePrincipal - principalMoved;
      const fullyMoved = remainingPrincipal <= EPSILON;
      const sourceBasis = Number(source.accrual_basis_amount) || availablePrincipal;

      const sourceUpdate: Record<string, unknown> = fullyMoved
        ? { status: AllocationStatusEnum.INACTIVE, inactive_date: date, allocation_amount: 0, accrual_basis_amount: null }
        : {
            allocation_amount: remainingPrincipal,
            // Keep the basis in step so the remainder does not accrue on the pre-move figure,
            // but never raise it: interest moved here earlier must not start earning interest.
            accrual_basis_amount: Math.min(sourceBasis, remainingPrincipal),
          };

      const { error: updateError } = await db
        .from("allocations")
        .update(sourceUpdate)
        .eq("id", source.id);

      if (updateError) {
        // Roll back the destinations by hand — PostgREST gives us no transaction, and
        // leaving them behind would double-count the investor's money.
        const createdIds = (created ?? []).map((r) => String(r.id));
        if (createdIds.length > 0) {
          await db.from("allocations").delete().in("id", createdIds);
        }
        return NextResponse.json(
          { error: `Failed to update the source allocation: ${updateError.message}` },
          { status: 500 },
        );
      }

      const audited = await writeAuditEvent(db, {
        actorUserId: ctx.principal.id,
        action: AuditAction.ALLOCATION_REALLOCATED,
        entityType: AuditEntityType.ALLOCATION,
        entityId: source.id,
        payload: {
          date,
          source: {
            allocation_id: source.id,
            project_id: source.project_id,
            investor_org_id: source.investor_org_id,
            principal_before: availablePrincipal,
            accrued_interest_available: availableInterest,
          },
          moved: { principal: principalMoved, interest: interestMoved },
          source_after: fullyMoved
            ? { status: AllocationStatusEnum.INACTIVE, principal: 0 }
            : { status: AllocationStatusEnum.ACTIVE, principal: remainingPrincipal },
          destinations: (created ?? []).map((row) => ({
            allocation_id: row.id,
            project_id: row.project_id,
            allocation_amount: row.allocation_amount,
            accrual_basis_amount: row.accrual_basis_amount,
          })),
        },
      });

      return NextResponse.json(
        {
          message: "Reallocation complete",
          source: { id: source.id, status: fullyMoved ? "inactive" : "active", allocation_amount: fullyMoved ? 0 : remainingPrincipal },
          destinations: created ?? [],
          moved: { principal: principalMoved, interest: interestMoved },
          audited,
        },
        { status: 200 },
      );
    } catch (error: unknown) {
      console.error("Error reallocating allocation:", error);
      return NextResponse.json({ error: "Failed to reallocate" }, { status: 500 });
    }
  },
});
