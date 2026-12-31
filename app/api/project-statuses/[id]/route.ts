import { createAdminClient } from "@/lib/supabase/server";
import { ModuleKey } from "@/lib/constants";
import { makeDefaultStatus } from "@/lib/project-status-server";
import { NextResponse } from "next/server";
import { defineRoute } from "@/shared/api/run-route";
import { requireAuth, requirePermission } from "@/shared/api/guards/rbac";

/**
 * GET /api/project-statuses/[id]
 */
export const GET = defineRoute({
  guards: [requireAuth(), requirePermission([ModuleKey.PROJECT_BOARD, ModuleKey.DROPDOWN_CONFIGURATION], "can_view")],
  handler: async function getProjectStatus(_request, ctx) {
  try {
    const { id } = ctx.params;
    const db = await createAdminClient();
    const { data: row, error } = await db.from("project_statuses").select("*").eq("id", id).single();

    if (error || !row) {
      return NextResponse.json({ error: "Project status not found" }, { status: 404 });
    }

    return NextResponse.json(row, { status: 200 });
  } catch (error: unknown) {
    console.error("Error fetching project status:", error);
    return NextResponse.json({ error: "Failed to fetch project status" }, { status: 500 });
  }
  },
});

/**
 * PUT /api/project-statuses/[id]
 * When is_default is set true, clears is_default on all other rows once the update worked.
 */
export const PUT = defineRoute({
  guards: [requireAuth({ allowInDemo: true }), requirePermission(ModuleKey.DROPDOWN_CONFIGURATION, "can_edit")],
  handler: async function updateProjectStatus(request, ctx) {
  try {
    const { id } = ctx.params;
    const body = await request.json();
    const { name, color_bg, color_text, sort_order, is_default, include_in_arv } = body;

    const db = await createAdminClient();

    const updateData: Record<string, unknown> = {};
    if (name !== undefined) {
      if (typeof name !== "string" || !name.trim()) {
        return NextResponse.json({ error: "Name cannot be empty" }, { status: 400 });
      }
      updateData.name = name.trim();
    }
    if (color_bg !== undefined) updateData.color_bg = color_bg || null;
    if (color_text !== undefined) updateData.color_text = color_text || null;
    if (sort_order !== undefined) {
      if (typeof sort_order !== "number" || !Number.isFinite(sort_order)) {
        return NextResponse.json({ error: "sort_order must be a number" }, { status: 400 });
      }
      updateData.sort_order = Math.trunc(sort_order);
    }
    const wantDefault = is_default === true;
    if (is_default !== undefined && !wantDefault) updateData.is_default = Boolean(is_default);
    if (include_in_arv !== undefined) updateData.include_in_arv = Boolean(include_in_arv);

    const hasUpdates = Object.keys(updateData).length > 0;
    if (!hasUpdates && !wantDefault) {
      return NextResponse.json({ error: "No fields to update" }, { status: 400 });
    }

    const statuses = db.from("project_statuses");
    const { data: row, error } = await (hasUpdates
      ? statuses.update(updateData).eq("id", id).select().single()
      : statuses.select("*").eq("id", id).single());

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (!row) {
      return NextResponse.json({ error: "Project status not found" }, { status: 404 });
    }

    return NextResponse.json(wantDefault ? await makeDefaultStatus(db, id) : row, { status: 200 });
  } catch (error: unknown) {
    console.error("Error updating project status:", error);
    return NextResponse.json({ error: "Failed to update project status" }, { status: 500 });
  }
  },
});

/**
 * DELETE /api/project-statuses/[id]
 * Returns 409 with relatedProjects when any project uses this status.
 */
export const DELETE = defineRoute({
  guards: [requireAuth({ allowInDemo: true }), requirePermission(ModuleKey.DROPDOWN_CONFIGURATION, "can_delete")],
  handler: async function deleteProjectStatus(_request, ctx) {
  try {
    const { id } = ctx.params;
    const db = await createAdminClient();

    const { data: relatedProjects, error: fetchError } = await db
      .from("projects")
      .select("id, address, project_status:project_statuses(name)")
      .eq("project_status_id", id);

    if (fetchError) {
      return NextResponse.json({ error: fetchError.message }, { status: 500 });
    }

    if (relatedProjects && relatedProjects.length > 0) {
      type Embed = { name?: string } | { name?: string }[] | null | undefined;
      type RelatedRow = { id: string; address: string; project_status?: Embed };
      const rows = relatedProjects as RelatedRow[];
      const label = (embed: Embed): string => {
        if (embed == null) return "";
        return Array.isArray(embed) ? embed[0]?.name ?? "" : embed.name ?? "";
      };
      return NextResponse.json(
        {
          error: "Project status cannot be deleted because it has projects linked to it.",
          code: "HAS_RELATED_PROJECTS",
          relatedProjects: rows.map((p) => ({
            id: p.id,
            address: p.address,
            status: label(p.project_status),
          })),
        },
        { status: 409 }
      );
    }

    const { error } = await db.from("project_statuses").delete().eq("id", id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ message: "Project status deleted successfully" }, { status: 200 });
  } catch (error: unknown) {
    console.error("Error deleting project status:", error);
    return NextResponse.json({ error: "Failed to delete project status" }, { status: 500 });
  }
  },
});
