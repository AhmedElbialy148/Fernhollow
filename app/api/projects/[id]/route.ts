import { createAdminClient } from "@/lib/supabase/server";
import { AllocationStatusEnum, ModuleKey } from "@/lib/constants";
import { NextResponse } from "next/server";
import { mapProjectsVariables } from "../route";
import { parseIsoDateOnly } from "@/lib/utils";
import { visibleAllocations } from "@/lib/projects-visibility";
import { defineRoute } from "@/shared/api/run-route";
import { requireAuth, requirePermission, asAppPrincipal } from "@/shared/api/guards/rbac";

const PROJECT_SELECT =
  "*, company:companies(*), lender_org:orgs!lender_org_id(*), realtor_org:orgs!realtor_org_id(*), contractor_org:orgs!contractor_org_id(*), title_company:title_companies(*), project_status:project_statuses(*)";

/**
 * Fields a caller may change on an existing project. Excludes immutable
 * identifiers (id, created_at, updated_at) and the derived `status` string so a
 * PUT can never mass-assign them (F-07). FK assignment + financials remain
 * editable for staff who hold PROJECT_BOARD.can_edit.
 */
const ALLOWED_PROJECT_UPDATE_FIELDS = [
  "address",
  "purchase_price",
  "rehab_budget",
  "after_repair_value",
  "mortgage_amount",
  "monthly_mortgage_payment",
  "company_id",
  "lender_org_id",
  "realtor_org_id",
  "contractor_org_id",
  "title_company_id",
  "project_status_id",
  "purchase_closing_date",
  "sale_date",
  "closing_date",
  "manual_sorting",
  "color_bg",
  "color_text",
] as const;

/**
 * GET /api/projects/[id]
 * Visible to internal callers and to orgs related to the project
 * (lender/realtor/contractor/investor); investors see only their own
 * allocations on the project.
 */
export const GET = defineRoute({
  guards: [requireAuth()],
  handler: async function getProject(_request, ctx) {
    try {
      const { id } = ctx.params;
      const principal = asAppPrincipal(ctx.principal);

      const db = await createAdminClient();
      const { data: project, error } = await db
        .from("projects")
        .select(
          // F-20: narrow created_by to id+name — no staff email/phone leak.
          "*, company:companies(*), lender_org:orgs!lender_org_id(*), realtor_org:orgs!realtor_org_id(*), contractor_org:orgs!contractor_org_id(*), title_company:title_companies(*), project_status:project_statuses(*), allocations(*, investor_org:orgs(*), created_by:users(id, name), transactions(*))",
        )
        .eq("id", id)
        .single();

      if (error || !project) return NextResponse.json({ error: "Project not found" }, { status: 404 });

      const userOrgIds = principal.orgMemberships.map((m) => m.org_id);
      const isLender = project.lender_org_id && userOrgIds.includes(project.lender_org_id);
      const isRealtor = project.realtor_org_id && userOrgIds.includes(project.realtor_org_id);
      const isContractor = project.contractor_org_id && userOrgIds.includes(project.contractor_org_id);
      const allocs = project.allocations ?? [];
      const isInvestor = allocs.some((a: any) => userOrgIds.includes(a.investor_org_id));

      if (!principal.isInternal && !isLender && !isRealtor && !isContractor && !isInvestor) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      project.allocations = visibleAllocations(project, { isInternal: principal.isInternal, orgIds: userOrgIds });

      const mapped = mapProjectsVariables([project])[0];
      return NextResponse.json(mapped, { status: 200 });
    } catch (error: any) {
      console.error("Error fetching project:", error);
      return NextResponse.json({ error: "Failed to fetch project" }, { status: 500 });
    }
  },
});

/**
 * PUT /api/projects/[id]
 * F-07: writes only an allowlisted field set (no `...body`), and non-internal
 * callers must be the project's lender / realtor / contractor — a contractor on
 * project A can no longer rewrite project B.
 */
export const PUT = defineRoute({
  guards: [requireAuth({ allowInDemo: true }), requirePermission(ModuleKey.PROJECT_BOARD, "can_edit")],
  handler: async function updateProject(request, ctx) {
    try {
      const { id } = ctx.params;
      const principal = asAppPrincipal(ctx.principal);
      const db = await createAdminClient();

      // Tenant scope: non-internal editors must be related to this project.
      if (!principal.isInternal) {
        const { data: proj } = await db
          .from("projects")
          .select("lender_org_id, realtor_org_id, contractor_org_id")
          .eq("id", id)
          .single();
        if (!proj) return NextResponse.json({ error: "Project not found" }, { status: 404 });
        const userOrgIds = principal.orgMemberships.map((m) => m.org_id);
        const related =
          (proj.lender_org_id && userOrgIds.includes(proj.lender_org_id)) ||
          (proj.realtor_org_id && userOrgIds.includes(proj.realtor_org_id)) ||
          (proj.contractor_org_id && userOrgIds.includes(proj.contractor_org_id));
        if (!related) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      const body = await request.json();
      const update: Record<string, unknown> = {};
      for (const key of ALLOWED_PROJECT_UPDATE_FIELDS) {
        if (body[key] !== undefined) update[key] = body[key];
      }

      if (Object.prototype.hasOwnProperty.call(body, "project_status_id")) {
        const pid = body.project_status_id;
        if (pid != null && pid !== "") {
          const { data: st } = await db.from("project_statuses").select("id").eq("id", String(pid)).maybeSingle();
          if (!st) {
            return NextResponse.json({ error: "Invalid project_status_id" }, { status: 400 });
          }
        }
      }

      if (Object.prototype.hasOwnProperty.call(body, "purchase_closing_date")) {
        const raw = body.purchase_closing_date;
        if (raw == null || raw === "") update.purchase_closing_date = null;
        else {
          const p = parseIsoDateOnly(String(raw));
          if (!p) {
            return NextResponse.json(
              { error: "Invalid purchase_closing_date; expected YYYY-MM-DD" },
              { status: 400 },
            );
          }
          update.purchase_closing_date = p;
        }
      }
      if (Object.prototype.hasOwnProperty.call(body, "sale_date")) {
        const raw = body.sale_date;
        if (raw == null || raw === "") update.sale_date = null;
        else {
          const p = parseIsoDateOnly(String(raw));
          if (!p) {
            return NextResponse.json({ error: "Invalid sale_date; expected YYYY-MM-DD" }, { status: 400 });
          }
          update.sale_date = p;
        }
      }

      const { data: project, error } = await db
        .from("projects")
        .update(update)
        .eq("id", id)
        .select(PROJECT_SELECT)
        .single();

      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json(project, { status: 200 });
    } catch (error: any) {
      console.error("Error updating project:", error);
      return NextResponse.json({ error: "Failed to update project" }, { status: 500 });
    }
  },
});

/**
 * DELETE /api/projects/[id]
 */
export const DELETE = defineRoute({
  guards: [requireAuth({ allowInDemo: true }), requirePermission(ModuleKey.PROJECT_BOARD, "can_delete")],
  handler: async function deleteProject(_request, ctx) {
    try {
      const { id } = ctx.params;
      const db = await createAdminClient();
      const { data: allocations } = await db
        .from("allocations")
        .select("id")
        .eq("project_id", id)
        .eq("status", AllocationStatusEnum.ACTIVE);
      if ((allocations ?? []).length > 0) {
        return NextResponse.json({ error: "Project has active allocations" }, { status: 400 });
      }

      const { error } = await db.from("projects").delete().eq("id", id);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ message: "Project deleted successfully" }, { status: 200 });
    } catch (error: any) {
      console.error("Error deleting project:", error);
      return NextResponse.json({ error: "Failed to delete project" }, { status: 500 });
    }
  },
});
