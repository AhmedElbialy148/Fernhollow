import { createAdminClient } from "@/lib/supabase/server";
import { ModuleKey } from "@/lib/constants";
import { fetchActiveConstructionProjectStatusId } from "@/lib/project-status-server";
import { NextResponse } from "next/server";
import { defineRoute } from "@/shared/api/run-route";
import { requireAuth, requirePermission } from "@/shared/api/guards/rbac";

/**
 * GET /api/companies/[id]
 */
export const GET = defineRoute({
  guards: [requireAuth(), requirePermission(ModuleKey.DROPDOWN_CONFIGURATION, "can_view")],
  handler: async function getCompany(_request, ctx) {
  try {
    const { id } = ctx.params;
    const db = await createAdminClient();
    const { data: company, error } = await db.from("companies").select("*").eq("id", id).single();

    if (error || !company) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 });
    }

    return NextResponse.json(company, { status: 200 });
  } catch (error: any) {
    console.error("Error fetching company:", error);
    return NextResponse.json({ error: "Failed to fetch company" }, { status: 500 });
  }
  },
});

/**
 * PUT /api/companies/[id]
 */
export const PUT = defineRoute({
  guards: [requireAuth({ allowInDemo: true }), requirePermission(ModuleKey.DROPDOWN_CONFIGURATION, "can_edit")],
  handler: async function updateCompany(request, ctx) {
  try {
    const { id } = ctx.params;
    const body = await request.json();
    const { name, color_bg, color_text } = body;

    const db = await createAdminClient();
    const updateData: Record<string, any> = {};
    if (name !== undefined) updateData.name = name;
    if (color_bg !== undefined) updateData.color_bg = color_bg || null;
    if (color_text !== undefined) updateData.color_text = color_text || null;

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ error: "No fields to update" }, { status: 400 });
    }

    const { data: company, error } = await db.from("companies").update(updateData).eq("id", id).select().single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (!company) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 });
    }

    return NextResponse.json(company, { status: 200 });
  } catch (error: any) {
    console.error("Error updating company:", error);
    return NextResponse.json({ error: "Failed to update company" }, { status: 500 });
  }
  },
});

/**
 * DELETE /api/companies/[id]
 * Returns 409 with activeProjects when the company has active projects linked to it.
 */
export const DELETE = defineRoute({
  guards: [requireAuth({ allowInDemo: true }), requirePermission(ModuleKey.DROPDOWN_CONFIGURATION, "can_delete")],
  handler: async function deleteCompany(_request, ctx) {
  try {
    const { id } = ctx.params;
    const db = await createAdminClient();

    const acStatusId = await fetchActiveConstructionProjectStatusId(db);
    if (!acStatusId) {
      return NextResponse.json({ error: "Active Construction project status is not configured" }, { status: 500 });
    }

    const { data: activeProjects, error: fetchError } = await db
      .from("projects")
      .select("id, address, project_status:project_statuses(name)")
      .eq("company_id", id)
      .eq("project_status_id", acStatusId);

    if (fetchError) {
      return NextResponse.json({ error: fetchError.message }, { status: 500 });
    }

    if (activeProjects && activeProjects.length > 0) {
      type Embed = { name?: string } | { name?: string }[] | null | undefined;
      const label = (embed: Embed): string => {
        if (embed == null) return "";
        return Array.isArray(embed) ? embed[0]?.name ?? "" : embed.name ?? "";
      };
      return NextResponse.json(
        {
          error: "Company cannot be deleted because it has active projects linked to it.",
          code: "HAS_ACTIVE_PROJECTS",
          activeProjects: activeProjects.map(
            (p: { id: string; address: string; project_status?: Embed }) => ({
              id: p.id,
              address: p.address,
              status: label(p.project_status),
            })
          ),
        },
        { status: 409 }
      );
    }

    const { error } = await db.from("companies").delete().eq("id", id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ message: "Company deleted successfully" }, { status: 200 });
  } catch (error: any) {
    console.error("Error deleting company:", error);
    return NextResponse.json({ error: "Failed to delete company" }, { status: 500 });
  }
  },
});
