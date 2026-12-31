import { createAdminClient } from "@/lib/supabase/server";
import { ModuleKey } from "@/lib/constants";
import { makeDefaultStatus } from "@/lib/project-status-server";
import { NextResponse } from "next/server";
import { defineRoute } from "@/shared/api/run-route";
import { requireAuth, requirePermission } from "@/shared/api/guards/rbac";

/**
 * GET /api/project-statuses
 * Ordered by sort_order, then name.
 * Board viewers may read them too: the board has one column per status.
 */
export const GET = defineRoute({
  guards: [requireAuth(), requirePermission([ModuleKey.PROJECT_BOARD, ModuleKey.DROPDOWN_CONFIGURATION], "can_view")],
  handler: async function listProjectStatuses(request) {
  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search");
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(1000, Math.max(1, parseInt(searchParams.get("limit") || "100", 10)));
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const db = await createAdminClient();
    let query = db
      .from("project_statuses")
      .select("*", { count: "exact" })
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true });
    if (search) query = query.ilike("name", `%${search}%`);

    const { data, count, error } = await query.range(from, to);
    if (error) {
      return NextResponse.json({ error: "Failed to fetch project statuses" }, { status: 500 });
    }

    const totalPages = Math.ceil((count ?? 0) / limit);

    return NextResponse.json(
      {
        data: data ?? [],
        total: count ?? 0,
        page,
        limit,
        totalPages,
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    console.error("Error fetching project statuses:", error);
    return NextResponse.json({ error: "Failed to fetch project statuses" }, { status: 500 });
  }
  },
});

/**
 * POST /api/project-statuses
 */
export const POST = defineRoute({
  guards: [requireAuth({ allowInDemo: true }), requirePermission(ModuleKey.DROPDOWN_CONFIGURATION, "can_create")],
  handler: async function createProjectStatus(request) {
  try {
    const body = await request.json();
    const { name, color_bg, color_text, sort_order, is_default, include_in_arv } = body;

    if (!name || typeof name !== "string" || !name.trim()) {
      return NextResponse.json({ error: "Name is required" }, { status: 400 });
    }

    const db = await createAdminClient();

    const wantDefault = Boolean(is_default);
    const insertRow: Record<string, unknown> = {
      name: name.trim(),
      color_bg: color_bg ?? null,
      color_text: color_text ?? null,
      sort_order: typeof sort_order === "number" && Number.isFinite(sort_order) ? Math.trunc(sort_order) : 0,
      // Made the default below, once the insert worked: only one row may have it.
      is_default: false,
      // Defaults to true: a new status counts toward the portfolio totals unless opted out.
      include_in_arv: include_in_arv === undefined ? true : Boolean(include_in_arv),
    };

    const { data: row, error } = await db.from("project_statuses").insert(insertRow).select().single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(wantDefault ? await makeDefaultStatus(db, row.id) : row, { status: 201 });
  } catch (error: unknown) {
    console.error("Error creating project status:", error);
    return NextResponse.json({ error: "Failed to create project status" }, { status: 500 });
  }
  },
});
