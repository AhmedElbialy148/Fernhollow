import { createAdminClient } from "@/lib/supabase/server";
import { ModuleKey } from "@/lib/constants";
import { NextResponse } from "next/server";
import { mapAllocationsVariables, buildAllocationUpdateData } from "../route";
import { defineRoute } from "@/shared/api/run-route";
import { requireAuth, requirePermission, asAppPrincipal } from "@/shared/api/guards/rbac";

// F-20: narrow created_by to id+name — staff email/phone must not leak into reads.
const ALLOCATION_SELECT =
  "*, investor_org:orgs(*), project:projects(*, company:companies(*), project_status:project_statuses(*)), created_by:users(id, name), transactions(*)";

/**
 * GET /api/allocations/[id]
 * Auth: any signed-in user; non-internal callers are scoped to allocations of
 * their own investor org.
 */
export const GET = defineRoute({
  guards: [requireAuth()],
  handler: async function getAllocation(_request, ctx) {
    try {
      const { id } = ctx.params;
      const principal = asAppPrincipal(ctx.principal);

      const db = await createAdminClient();
      const { data: allocation, error } = await db
        .from("allocations")
        .select(ALLOCATION_SELECT)
        .eq("id", id)
        .single();

      if (error || !allocation)
        return NextResponse.json({ error: "Allocation not found" }, { status: 404 });

      const isInvestor = principal.orgMemberships.some(
        (m) => m.org_id === allocation.investor_org_id,
      );
      if (!principal.isInternal && !isInvestor) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      const [mapped] = mapAllocationsVariables([allocation]);
      return NextResponse.json(mapped, { status: 200 });
    } catch (error: any) {
      console.error("Error fetching allocation:", error);
      return NextResponse.json({ error: "Failed to fetch allocation" }, { status: 500 });
    }
  },
});

/**
 * PUT /api/allocations/[id]
 * F-02: requires INVESTORS.can_edit and writes only an allowlisted field set —
 * a caller can no longer mass-assign allocation_amount / interest_rate /
 * investor_org_id / project_id by replaying the request with extra fields.
 */
export const PUT = defineRoute({
  guards: [requireAuth({ allowInDemo: true }), requirePermission(ModuleKey.INVESTORS, "can_edit")],
  handler: async function updateAllocation(request, ctx) {
    try {
      const { id } = ctx.params;
      const db = await createAdminClient();
      const { data: existingAllocation, error: fetchError } = await db
        .from("allocations")
        .select("*")
        .eq("id", id)
        .single();
      if (fetchError || !existingAllocation)
        return NextResponse.json({ error: "Allocation not found" }, { status: 404 });

      const body = await request.json();
      const updateData = buildAllocationUpdateData(body, existingAllocation);

      const { data: allocation, error } = await db
        .from("allocations")
        .update(updateData)
        .eq("id", id)
        .select(ALLOCATION_SELECT)
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });

      const [mapped] = mapAllocationsVariables([allocation!]);
      return NextResponse.json(mapped, { status: 200 });
    } catch (error: any) {
      console.error("Error updating allocation:", error);
      return NextResponse.json({ error: "Failed to update allocation" }, { status: 500 });
    }
  },
});

/**
 * DELETE /api/allocations/[id]
 */
export const DELETE = defineRoute({
  guards: [requireAuth({ allowInDemo: true }), requirePermission(ModuleKey.INVESTORS, "can_delete")],
  handler: async function deleteAllocation(_request, ctx) {
    try {
      const { id } = ctx.params;
      const db = await createAdminClient();
      const { data: existingAllocation, error: fetchError } = await db
        .from("allocations")
        .select("id, investor_org_id")
        .eq("id", id)
        .single();
      if (fetchError || !existingAllocation)
        return NextResponse.json({ error: "Allocation not found" }, { status: 404 });

      const { error } = await db.from("allocations").delete().eq("id", id);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ message: "Allocation deleted successfully" }, { status: 200 });
    } catch (error: any) {
      console.error("Error deleting allocation:", error);
      return NextResponse.json({ error: "Failed to delete allocation" }, { status: 500 });
    }
  },
});
