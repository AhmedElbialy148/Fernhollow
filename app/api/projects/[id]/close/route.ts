import { createAdminClient } from "@/lib/supabase/server";
import { AllocationStatusEnum, ModuleKey } from "@/lib/constants";
import { NextResponse } from "next/server";
import { defineRoute } from "@/shared/api/run-route";
import { requireAuth, requirePermission } from "@/shared/api/guards/rbac";

/**
 * POST /api/projects/[id]/close
 *
 * Closes the project: stamps `closing_date`, moves it into the Closed Properties
 * column, marks the live allocations under the project as inactive (with
 * inactive_date = today; ones settled earlier keep their own date), and sets covered_amount = amount for all transactions
 * belonging to those allocations.
 *
 * `closing_date` is the lifecycle flag — the record that this flow actually ran.
 * It is deliberately distinct from `project_status_id`, the Kanban column: staff
 * often drag a sold property into Closed Properties without running the closeout,
 * and those projects still have live allocations. `needs_closeout` on the board
 * (see get_projects_with_facets) surfaces that gap.
 *
 * This previously read and wrote a `projects.status` column that does not exist,
 * so the handler fell into its "not found" branch and every close 404'd. No
 * project had ever been closed successfully.
 */
export const POST = defineRoute({
  guards: [requireAuth({ allowInDemo: true }), requirePermission(ModuleKey.PROJECT_BOARD, "can_edit")],
  handler: async function closeProject(_request, ctx) {
  try {
    const { id: projectId } = ctx.params;
    const db = await createAdminClient();

    const { data: project, error: projectError } = await db
      .from("projects")
      .select("id, closing_date, project_status_id")
      .eq("id", projectId)
      .single();

    if (projectError || !project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const today = new Date().toISOString().slice(0, 10);

    // Closing also files the project under Closed Properties, so the board reflects
    // the lifecycle rather than leaving a sold deal sitting in an active column.
    // Matched by name because statuses are recreated from the Asana board on import
    // and have no stable ids; if the board has no such column, the move is skipped
    // rather than failing the close.
    const { data: closedStatuses } = await db
      .from("project_statuses")
      .select("id, name")
      .ilike("name", "%closed%")
      .order("sort_order", { ascending: true });
    const closedStatusId = closedStatuses?.[0]?.id ?? null;

    const projectUpdate: Record<string, unknown> = { closing_date: today };
    if (closedStatusId) projectUpdate.project_status_id = closedStatusId;

    const { error: updateProjectError } = await db
      .from("projects")
      .update(projectUpdate)
      .eq("id", projectId);

    if (updateProjectError) {
      return NextResponse.json(
        { error: "Failed to update project status" },
        { status: 500 }
      );
    }

    const { data: allocations, error: allocError } = await db
      .from("allocations")
      .select("id")
      .eq("project_id", projectId);

    if (allocError) {
      return NextResponse.json(
        { error: "Failed to fetch allocations" },
        { status: 500 }
      );
    }

    const allocationIds = (allocations ?? []).map((a: any) => a.id);
    if (allocationIds.length > 0) {
      const { error: updateAllocError } = await db
        .from("allocations")
        .update({
          status: AllocationStatusEnum.INACTIVE,
          inactive_date: today,
        })
        .in("id", allocationIds)
        // Interest stops on inactive_date, so moving it would add interest to a settled note.
        .neq("status", AllocationStatusEnum.INACTIVE);

      if (updateAllocError) {
        return NextResponse.json(
          { error: "Failed to update allocations" },
          { status: 500 }
        );
      }

      const { data: transactions, error: txFetchError } = await db
        .from("transactions")
        .select("id, amount")
        .in("allocation_id", allocationIds);

      if (!txFetchError && transactions?.length) {
        for (const tx of transactions as { id: string; amount: number }[]) {
          await db
            .from("transactions")
            .update({ covered_amount: Number(tx.amount) })
            .eq("id", tx.id);
        }
      }
    }

    return NextResponse.json(
      {
        message: "Project closed successfully",
        projectId,
        closingDate: today,
        movedToClosedProperties: Boolean(closedStatusId),
        allocationsUpdated: allocationIds.length,
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error("Error closing project:", error);
    return NextResponse.json(
      { error: error?.message ?? "Failed to close project" },
      { status: 500 }
    );
  }
  },
});
