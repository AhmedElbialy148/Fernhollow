import { createAdminClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import { mapAllocationsVariables, buildAllocationUpdateData } from "../route";
import { ModuleKey } from "@/lib/constants";
import { defineRoute } from "@/shared/api/run-route";
import { requireAuth, requirePermission } from "@/shared/api/guards/rbac";

/**
 * PUT /api/allocations/bulk
 * Body: { updates: Array<{ id: string, allocation_amount?, interest_rate_percentage?, ... }> }
 * F-02: requires INVESTORS.can_edit and writes only an allowlisted field set per
 * item (no `...rest` mass-assignment).
 */
export const PUT = defineRoute({
  guards: [requireAuth({ allowInDemo: true }), requirePermission(ModuleKey.INVESTORS, "can_edit")],
  handler: async function bulkUpdateAllocations(request) {
    try {
      const body = await request.json();
      const updates = Array.isArray(body?.updates) ? body.updates : [];
      if (updates.length === 0) {
        return NextResponse.json({ data: [] }, { status: 200 });
      }

      const db = await createAdminClient();
      const results: any[] = [];

      for (let i = 0; i < updates.length; i++) {
        const item = updates[i];
        const id = item?.id;
        if (!id || typeof id !== "string") {
          return NextResponse.json({ error: `Update ${i + 1}: Missing or invalid id` }, { status: 400 });
        }

        const { data: existingAllocation, error: fetchError } = await db
          .from("allocations")
          .select("*")
          .eq("id", id)
          .single();

        if (fetchError || !existingAllocation) {
          return NextResponse.json({ error: `Allocation ${id} not found` }, { status: 404 });
        }

        const updateData = buildAllocationUpdateData(item, existingAllocation);

        const { data: allocation, error } = await db
          .from("allocations")
          .update(updateData)
          .eq("id", id)
          .select(
            // F-20: narrow created_by to id+name — no staff email/phone leak.
            "*, investor_org:orgs(*), project:projects(*, company:companies(*), project_status:project_statuses(*)), created_by:users(id, name), transactions(*)",
          )
          .single();

        if (error) {
          return NextResponse.json(
            { error: `Failed to update allocation ${id}: ${error.message}` },
            { status: 500 },
          );
        }
        results.push(allocation);
      }

      const mapped = mapAllocationsVariables(results);
      return NextResponse.json({ data: mapped }, { status: 200 });
    } catch (error: any) {
      console.error("Error bulk updating allocations:", error);
      return NextResponse.json({ error: "Failed to bulk update allocations" }, { status: 500 });
    }
  },
});
