import { createAdminClient } from "@/lib/supabase/server";
import { ModuleKey } from "@/lib/constants";
import { NextResponse } from "next/server";
import { defineRoute } from "@/shared/api/run-route";
import { requireAuth, requirePermission, asAppPrincipal } from "@/shared/api/guards/rbac";

function mapTransactionVariables(transactions: any[]) {
  return transactions.map((t) => ({ ...t, amount: Number(t.amount) }));
}

const TRANSACTION_SELECT =
  "*, from_company:companies(*), to_org:orgs(*), allocation:allocations(*, investor_org:orgs(*)), project:projects(*, company:companies(*))";

/**
 * GET /api/transactions/[id]
 * Non-internal callers may read only transactions paid to one of their orgs.
 */
export const GET = defineRoute({
  guards: [requireAuth()],
  handler: async function getTransaction(_request, ctx) {
    try {
      const { id } = ctx.params;
      const principal = asAppPrincipal(ctx.principal);

      const db = await createAdminClient();
      const { data: transaction, error } = await db
        .from("transactions")
        .select(TRANSACTION_SELECT)
        .eq("id", id)
        .single();

      if (error || !transaction) {
        return NextResponse.json({ error: "Transaction not found" }, { status: 404 });
      }

      const isToOrgMember = principal.orgMemberships.some((m) => m.org_id === transaction.to_org_id);
      if (!principal.isInternal && !isToOrgMember) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      const [mapped] = mapTransactionVariables([transaction]);
      return NextResponse.json(mapped, { status: 200 });
    } catch (error: any) {
      console.error("Error fetching transaction:", error);
      return NextResponse.json({ error: "Failed to fetch transaction" }, { status: 500 });
    }
  },
});

/**
 * PUT /api/transactions/[id]
 * F-13: non-internal callers must own (be a member of) the transaction's
 * recipient org — and, if reassigning to_org_id, the new org too.
 */
export const PUT = defineRoute({
  guards: [requireAuth({ allowInDemo: true }), requirePermission(ModuleKey.INVESTORS, "can_edit")],
  handler: async function updateTransaction(request, ctx) {
    try {
      const { id } = ctx.params;
      const principal = asAppPrincipal(ctx.principal);
      const db = await createAdminClient();
      const { data: existingTransaction, error: fetchError } = await db
        .from("transactions")
        .select("id, amount, allocation_id, to_org_id")
        .eq("id", id)
        .single();

      if (fetchError || !existingTransaction) {
        return NextResponse.json({ error: "Transaction not found" }, { status: 404 });
      }

      const body = await request.json();

      if (!principal.isInternal) {
        const ownsCurrent = principal.orgMemberships.some(
          (m) => m.org_id === existingTransaction.to_org_id,
        );
        const ownsTarget =
          body.to_org_id === undefined ||
          principal.orgMemberships.some((m) => m.org_id === body.to_org_id);
        if (!ownsCurrent || !ownsTarget) {
          return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }
      }

      const updateData: any = {};

      if (body.amount !== undefined) {
        const newAmount = Number(body.amount);
        if (newAmount <= 0) {
          return NextResponse.json({ error: "Amount must be greater than 0" }, { status: 400 });
        }
        updateData.amount = newAmount;
      }
      if (body.from_company_id !== undefined) {
        const { data: company } = await db.from("companies").select("id").eq("id", body.from_company_id).single();
        if (!company) return NextResponse.json({ error: `Company ${body.from_company_id} not found` }, { status: 404 });
        updateData.from_company_id = body.from_company_id;
      }
      if (body.to_org_id !== undefined) {
        const { data: org } = await db.from("orgs").select("id").eq("id", body.to_org_id).single();
        if (!org) return NextResponse.json({ error: `Organization ${body.to_org_id} not found` }, { status: 404 });
        updateData.to_org_id = body.to_org_id;
      }
      if (body.allocation_id !== undefined) {
        const { data: alloc } = await db.from("allocations").select("id").eq("id", body.allocation_id).single();
        if (!alloc) return NextResponse.json({ error: `Allocation ${body.allocation_id} not found` }, { status: 404 });
        updateData.allocation_id = body.allocation_id;
      }
      if (body.project_id !== undefined) {
        const { data: proj } = await db.from("projects").select("id").eq("id", body.project_id).single();
        if (!proj) return NextResponse.json({ error: `Project ${body.project_id} not found` }, { status: 404 });
        updateData.project_id = body.project_id;
      }

      const { data: updatedTransaction, error: updateError } = await db
        .from("transactions")
        .update(updateData)
        .eq("id", id)
        .select(TRANSACTION_SELECT)
        .single();

      if (updateError) return NextResponse.json({ error: updateError.message }, { status: 500 });

      const [mapped] = mapTransactionVariables([updatedTransaction!]);
      return NextResponse.json(mapped, { status: 200 });
    } catch (error: any) {
      console.error("Error updating transaction:", error);
      return NextResponse.json({ error: "Failed to update transaction" }, { status: 500 });
    }
  },
});

/**
 * DELETE /api/transactions/[id]
 * F-13: non-internal callers may delete only transactions paid to one of their
 * orgs.
 */
export const DELETE = defineRoute({
  guards: [requireAuth({ allowInDemo: true }), requirePermission(ModuleKey.INVESTORS, "can_delete")],
  handler: async function deleteTransaction(_request, ctx) {
    try {
      const { id } = ctx.params;
      const principal = asAppPrincipal(ctx.principal);
      const db = await createAdminClient();

      const { data: existing } = await db
        .from("transactions")
        .select("id, to_org_id")
        .eq("id", id)
        .single();
      if (!existing) {
        return NextResponse.json({ error: "Transaction not found" }, { status: 404 });
      }
      if (
        !principal.isInternal &&
        !principal.orgMemberships.some((m) => m.org_id === existing.to_org_id)
      ) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      const { error: deleteError } = await db.from("transactions").delete().eq("id", id);
      if (deleteError) return NextResponse.json({ error: deleteError.message }, { status: 500 });

      return NextResponse.json({ message: "Transaction deleted successfully" }, { status: 200 });
    } catch (error: any) {
      console.error("Error deleting transaction:", error);
      return NextResponse.json({ error: "Failed to delete transaction" }, { status: 500 });
    }
  },
});
