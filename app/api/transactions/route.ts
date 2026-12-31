import { createAdminClient } from "@/lib/supabase/server";
import { ModuleKey } from "@/lib/constants";
import {
  getRemainingAmountToBePaid,
  mapTransactionVariables,
} from "@/lib/utils";
import { NextResponse, type NextRequest } from "next/server";
import { defineRoute } from "@/shared/api/run-route";
import { requireAuth, requirePermission, asAppPrincipal } from "@/shared/api/guards/rbac";
import type { Principal } from "@/shared/api/types";

/**
 * GET /api/transactions
 */
export const GET = defineRoute({
  guards: [requireAuth()],
  handler: async function listTransactions(request, ctx) {
  try {
    const principal = asAppPrincipal(ctx.principal);

    const { searchParams } = new URL(request.url);
    const toOrgId = searchParams.get("to_org_id");
    const allocationId = searchParams.get("allocation_id");
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(
      100,
      Math.max(1, parseInt(searchParams.get("limit") || "10", 10)),
    );
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const db = await createAdminClient();
    let query = db
      .from("transactions")
      .select(
        "*, to_org:orgs(*), allocation:allocations(*, investor_org:orgs(*), project:projects(*, company:companies(*)))",
        { count: "exact" },
      )
      .order("transfer_date", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false });

    const isInternalUser = principal.isInternal;
    if (!isInternalUser) {
      const userOrgIds = principal.orgMemberships.map((m) => m.org_id);
      query = query.in("to_org_id", userOrgIds);
    }
    if (toOrgId) query = query.eq("to_org_id", toOrgId);
    if (allocationId) query = query.eq("allocation_id", allocationId);

    const { data: transactions, count, error } = await query.range(from, to);
    if (error) {
      return NextResponse.json(
        { error: "Failed to fetch transactions" },
        { status: 500 },
      );
    }

    const totalPages = Math.ceil((count ?? 0) / limit);
    const mappedTransactions = mapTransactionVariables(transactions ?? []);

    return NextResponse.json(
      {
        data: mappedTransactions,
        total: count ?? 0,
        page,
        limit,
        totalPages,
      },
      { status: 200 },
    );
  } catch (error: any) {
    console.error("Error fetching transactions:", error);
    return NextResponse.json(
      { error: "Failed to fetch transactions" },
      { status: 500 },
    );
  }
  },
});

/**
 * POST /api/transactions
 *
 * Body: to_org_id, project_id, amount, transfer_date (optional).
 * Fetches active allocations for that investor and project (with transactions populated).
 * - If one allocation → use it and create the transaction.
 * - If multiple → compute remaining to-be-paid per allocation (same formulas as distributions API), pick one with remaining >= amount, then create the transaction.
 */
export const POST = defineRoute({
  guards: [requireAuth({ allowInDemo: true }), requirePermission(ModuleKey.INVESTORS, "can_create")],
  handler: postTransactionHandler,
});

async function postTransactionHandler(
  request: NextRequest,
  ctx: { principal: Principal },
) {
  try {
    const principal = asAppPrincipal(ctx.principal);

    const body = await request.json();
    const data = Array.isArray(body) ? body[0] : body;
    if (!data || (Array.isArray(body) && body.length !== 1)) {
      return NextResponse.json(
        {
          error:
            "Exactly one transaction is required: to_org_id, project_id, amount, optional transfer_date; or allocation_id, to_org_id, amount for closeout (optional covered_amount)",
        },
        { status: 400 },
      );
    }

    // F-13: non-internal callers may only pay out to an org they belong to.
    if (!principal.isInternal) {
      const targetOrgId = data?.to_org_id;
      if (!targetOrgId || !principal.orgMemberships.some((m) => m.org_id === targetOrgId)) {
        return NextResponse.json(
          { error: "Forbidden: not a member of the recipient organization" },
          { status: 403 },
        );
      }
    }

    const db = await createAdminClient();

    let normalized: {
      to_org_id: string;
      allocation_id: string;
      amount: number;
      transfer_date?: string | null;
      covered_amount?: number;
    };

    if (data.allocation_id) {
      const validation = validateCloseoutTransactionData(data);
      if (!validation.valid) {
        return NextResponse.json({ error: validation.error }, { status: 400 });
      }
      const allocId = String(data.allocation_id);
      const { data: allocation, error: allocError } = await db
        .from("allocations")
        .select("id, investor_org_id, project_id")
        .eq("id", allocId)
        .single();
      if (allocError || !allocation) {
        return NextResponse.json({ error: "Allocation not found" }, { status: 404 });
      }
      if (allocation.investor_org_id !== data.to_org_id) {
        return NextResponse.json(
          { error: "to_org_id must match the allocation's investor" },
          { status: 400 },
        );
      }
      const amount = Number(data.amount);
      const covered = data.covered_amount != null ? Number(data.covered_amount) : amount;
      normalized = {
        to_org_id: allocation.investor_org_id,
        allocation_id: allocation.id,
        amount,
        transfer_date: data.transfer_date ?? null,
        covered_amount: covered,
      };
    } else {
      const validation = validatePostTransactionData(data);
      if (!validation.valid) {
        return NextResponse.json({ error: validation.error }, { status: 400 });
      }
      const resolved = await resolveTransactionPayload(db, {
        to_org_id: data.to_org_id,
        project_id: data.project_id,
        amount: Number(data.amount),
        transfer_date: data.transfer_date ?? null,
      });
      normalized = { ...resolved, covered_amount: 0 };
    }

    const insertPayload = {
      to_org_id: normalized.to_org_id,
      allocation_id: normalized.allocation_id,
      amount: normalized.amount,
      transfer_date: normalized.transfer_date ?? null,
      ...(normalized.covered_amount != null ? { covered_amount: normalized.covered_amount } : {}),
    };

    const { data: result, error: createError } = await db
      .from("transactions")
      .insert(insertPayload)
      .select("*, to_org:orgs(*), allocation:allocations(*, investor_org:orgs(*), project:projects(*, company:companies(*)))")
      .single();
    if (createError || !result) {
      console.error("Error creating transaction:", createError);
      return NextResponse.json({ error: "Failed to create transaction" }, { status: 500 });
    }

    return NextResponse.json(
      { message: "Transaction created successfully", data: mapTransactionVariables([result]), error: null },
      { status: 201 },
    );
  } catch (error: any) {
    console.error("Error creating transaction:", error);
    if (error.message?.includes("not found")) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    if (error.message?.includes("does not belong")) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (
      error.message?.includes("No active allocations") ||
      error.message?.includes("sufficient remaining amount")
    ) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: "Failed to create transaction" },
      { status: 500 },
    );
  }
}

/** Validate POST body: to_org_id, project_id, amount, optional transfer_date */
function validatePostTransactionData(data: any): {
  valid: boolean;
  error?: string;
} {
  if (!data.to_org_id || typeof data.to_org_id !== "string") {
    return {
      valid: false,
      error: "to_org_id is required and must be a string",
    };
  }
  if (!data.project_id || typeof data.project_id !== "string") {
    return {
      valid: false,
      error: "project_id is required and must be a string",
    };
  }
  if (
    data.amount == null ||
    (typeof data.amount !== "number" && typeof data.amount !== "string")
  ) {
    return { valid: false, error: "amount is required and must be a number" };
  }
  if (!(Number(data.amount) > 0)) {
    return { valid: false, error: "amount must be greater than 0" };
  }
  return { valid: true };
}

/** Validate closeout transaction: allocation_id, to_org_id, amount; optional transfer_date, covered_amount */
function validateCloseoutTransactionData(data: any): {
  valid: boolean;
  error?: string;
} {
  if (!data.allocation_id || typeof data.allocation_id !== "string") {
    return { valid: false, error: "allocation_id is required and must be a string" };
  }
  if (!data.to_org_id || typeof data.to_org_id !== "string") {
    return { valid: false, error: "to_org_id is required and must be a string" };
  }
  if (
    data.amount == null ||
    (typeof data.amount !== "number" && typeof data.amount !== "string")
  ) {
    return { valid: false, error: "amount is required and must be a number" };
  }
  if (!(Number(data.amount) > 0)) {
    return { valid: false, error: "amount must be greater than 0" };
  }
  return { valid: true };
}

/**
 * Resolve which allocation to use: fetch active allocations with transactions, then either use the only one
 * or compute remaining amount to be paid (same formulas as distributions) and pick one with remaining >= amount.
 */
async function resolveTransactionPayload(
  db: Awaited<ReturnType<typeof createAdminClient>>,
  params: {
    to_org_id: string;
    project_id: string;
    amount: number;
    transfer_date?: string | null;
  },
): Promise<{
  to_org_id: string;
  allocation_id: string;
  amount: number;
  transfer_date?: string | null;
}> {
  const { to_org_id, project_id, amount, transfer_date } = params;

  const { data: allocations, error: allocError } = await db
    .from("allocations")
    .select(
      "id, project_id, investor_org_id, allocation_amount, accrual_basis_amount, interest_rate_percentage, investment_type, investment_date, note_maturity_date, status, inactive_date, payment_term, investor_org:orgs(note_expiration_date), transactions(amount, covered_amount, transfer_date, created_at)",
    )
    .eq("investor_org_id", to_org_id)
    .eq("project_id", project_id)
    .eq("status", "active");

  if (allocError) throw new Error("Failed to fetch allocations");
  const list = (allocations ?? []).filter((a: any) => a && a.id);
  if (list.length === 0) {
    throw new Error(
      "No active allocations found for this investor and project.",
    );
  }

  if (list.length === 1) {
    return {
      to_org_id,
      amount,
      allocation_id: list[0].id,
      transfer_date: transfer_date ?? null,
    };
  }

  // Multiple allocations: compute remaining to-be-paid per allocation (same formulas as distributions), pick one >= amount
  const withRemaining = list.map((a: any) => ({
    ...a,
    remaining: getRemainingAmountToBePaid({
      allocation_amount: a.allocation_amount,
      accrual_basis_amount: a.accrual_basis_amount,
      interest_rate_percentage: a.interest_rate_percentage,
      investment_type: a.investment_type,
      investment_date: a.investment_date,
      note_maturity_date: a.note_maturity_date,
      investor_note_expiration_date: a.investor_org?.note_expiration_date ?? null,
      status: a.status,
      inactive_date: a.inactive_date,
      payment_term: a.payment_term,
      transactions: a.transactions ?? [],
    }),
  }));
  const chosen = withRemaining.find((a: any) => a.remaining >= amount);
  if (!chosen) {
    throw new Error(
      "No allocation has sufficient remaining amount for this transaction.",
    );
  }

  return {
    to_org_id,
    amount,
    allocation_id: chosen.id,
    transfer_date: transfer_date ?? null,
  };
}
