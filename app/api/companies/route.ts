import { createAdminClient } from "@/lib/supabase/server";
import { ModuleKey } from "@/lib/constants";
import { NextResponse } from "next/server";
import { defineRoute } from "@/shared/api/run-route";
import { requireAuth, requirePermission } from "@/shared/api/guards/rbac";

function mapCompaniesVariables(companiesList: any[], options: { includeProjects: boolean; includeProjectsCount: boolean }) {
  if (!companiesList || !Array.isArray(companiesList)) return [];
  return companiesList.map((company) => ({
    ...company,
    projects: options.includeProjects ? company.projects : undefined,
    projects_count: options.includeProjectsCount ? (company.projects?.length || 0) : undefined,
  }));
}

/**
 * GET /api/companies
 */
export const GET = defineRoute({
  guards: [requireAuth(), requirePermission(ModuleKey.DROPDOWN_CONFIGURATION, "can_view")],
  handler: async function listCompanies(request) {
  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search");
    const includeProjectsCount = searchParams.get("includeProjectsCount") === "true";
    const includeProjects = searchParams.get("includeProjects") === "true";
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "10", 10)));
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const db = await createAdminClient();
    const selectFields =
      includeProjectsCount || includeProjects
        ? "*, projects(*, project_status:project_statuses(*))"
        : "*";
    let query = db.from("companies").select(selectFields, { count: "exact" }).order("name", { ascending: true });
    if (search) query = query.ilike("name", `%${search}%`);

    const { data: companies, count, error } = await query.range(from, to);
    if (error) {
      return NextResponse.json({ error: "Failed to fetch companies" }, { status: 500 });
    }

    const mappedCompanies = mapCompaniesVariables(companies ?? [], {
      includeProjects,
      includeProjectsCount,
    });
    const totalPages = Math.ceil((count ?? 0) / limit);

    return NextResponse.json({
      data: mappedCompanies,
      total: count ?? 0,
      page,
      limit,
      totalPages,
    }, { status: 200 });
  } catch (error: any) {
    console.error("Error fetching companies:", error);
    return NextResponse.json({ error: "Failed to fetch companies" }, { status: 500 });
  }
  },
});

/**
 * POST /api/companies
 */
export const POST = defineRoute({
  guards: [requireAuth({ allowInDemo: true }), requirePermission(ModuleKey.DROPDOWN_CONFIGURATION, "can_create")],
  handler: async function createCompany(request) {
  try {
    const body = await request.json();
    const { name, color_bg, color_text } = body;

    if (!name) {
      return NextResponse.json({ error: "Name is required" }, { status: 400 });
    }

    const db = await createAdminClient();
    const { data: company, error } = await db
      .from("companies")
      .insert({
        name,
        color_bg: color_bg ?? null,
        color_text: color_text ?? null,
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(company, { status: 201 });
  } catch (error: any) {
    console.error("Error creating company:", error);
    return NextResponse.json({ error: "Failed to create company" }, { status: 500 });
  }
  },
});
