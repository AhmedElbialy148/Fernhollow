import { createAdminClient } from "@/lib/supabase/server";
import { ModuleKey } from "@/lib/constants";
import { NextResponse } from "next/server";
import { defineRoute } from "@/shared/api/run-route";
import { requireAuth, requirePermission } from "@/shared/api/guards/rbac";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(s: unknown): s is string {
  return typeof s === "string" && UUID_RE.test(s);
}

/**
 * POST /api/project-statuses/reorder
 * Body: { orderedIds: string[] } — every project status id exactly once, in the desired order.
 * Sets sort_order to 0..n-1 accordingly.
 */
export const POST = defineRoute({
  guards: [requireAuth({ allowInDemo: true }), requirePermission(ModuleKey.DROPDOWN_CONFIGURATION, "can_edit")],
  handler: async function reorderProjectStatuses(request) {
  try {
    const body = await request.json();
    const { orderedIds } = body;

    if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
      return NextResponse.json({ error: "orderedIds must be a non-empty array" }, { status: 400 });
    }

    if (!orderedIds.every(isUuid)) {
      return NextResponse.json({ error: "orderedIds must contain valid UUID strings" }, { status: 400 });
    }

    const seen = new Set<string>();
    for (const id of orderedIds) {
      if (seen.has(id)) {
        return NextResponse.json({ error: "orderedIds must not contain duplicates" }, { status: 400 });
      }
      seen.add(id);
    }

    const db = await createAdminClient();
    const { data: rows, error: fetchError } = await db.from("project_statuses").select("id");

    if (fetchError) {
      return NextResponse.json({ error: fetchError.message }, { status: 500 });
    }

    const dbIds = new Set((rows ?? []).map((r) => r.id as string));
    if (orderedIds.length !== dbIds.size) {
      return NextResponse.json(
        { error: "orderedIds must include every project status exactly once" },
        { status: 400 }
      );
    }

    for (const id of orderedIds) {
      if (!dbIds.has(id)) {
        return NextResponse.json({ error: `Unknown project status id: ${id}` }, { status: 400 });
      }
    }

    const updates = orderedIds.map((id, sort_order) =>
      db.from("project_statuses").update({ sort_order }).eq("id", id)
    );

    const results = await Promise.all(updates);
    const failed = results.find((r) => r.error);
    if (failed?.error) {
      return NextResponse.json({ error: failed.error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error: unknown) {
    console.error("Error reordering project statuses:", error);
    return NextResponse.json({ error: "Failed to reorder project statuses" }, { status: 500 });
  }
  },
});
