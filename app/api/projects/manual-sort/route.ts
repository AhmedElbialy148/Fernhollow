import { createAdminClient } from "@/lib/supabase/server";
import { ModuleKey } from "@/lib/constants";
import { NextResponse } from "next/server";
import { defineRoute } from "@/shared/api/run-route";
import { requireAuth, requirePermission } from "@/shared/api/guards/rbac";

const MAX_UPDATES = 200;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ManualSortUpdate = {
  id: string;
  project_status_id: string;
  manual_sorting: number;
};

function sanitizeUpdates(
  body: unknown,
  validStatusIds: Set<string>
): { ok: true; updates: ManualSortUpdate[] } | { ok: false; error: string } {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Invalid body" };
  }
  const raw = body as { updates?: unknown };
  if (!Array.isArray(raw.updates) || raw.updates.length === 0) {
    return { ok: false, error: "updates must be a non-empty array" };
  }
  if (raw.updates.length > MAX_UPDATES) {
    return { ok: false, error: `At most ${MAX_UPDATES} updates per request` };
  }

  const updates: ManualSortUpdate[] = [];
  for (const entry of raw.updates) {
    if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
      return { ok: false, error: "Each update must be an object" };
    }
    const row = entry as Record<string, unknown>;
    const id = typeof row.id === "string" ? row.id.trim() : "";
    const project_status_id =
      typeof row.project_status_id === "string" ? row.project_status_id.trim() : "";
    const ms = row.manual_sorting;

    if (!id || !UUID_RE.test(id)) {
      return { ok: false, error: "Each update requires a valid id" };
    }
    if (!project_status_id || !UUID_RE.test(project_status_id) || !validStatusIds.has(project_status_id)) {
      return { ok: false, error: "Each update requires a valid project_status_id" };
    }
    if (typeof ms !== "number" || !Number.isInteger(ms) || ms < 0) {
      return { ok: false, error: "manual_sorting must be a non-negative integer" };
    }
    if (Object.keys(row).some((k) => k !== "id" && k !== "project_status_id" && k !== "manual_sorting")) {
      return { ok: false, error: "Unknown fields in update object" };
    }
    updates.push({ id, project_status_id, manual_sorting: ms });
  }

  const idSet = new Set(updates.map((u) => u.id));
  if (idSet.size !== updates.length) {
    return { ok: false, error: "Duplicate id in updates" };
  }

  return { ok: true, updates };
}

/**
 * PATCH /api/projects/manual-sort
 * Batch update project_status_id + manual_sorting for Kanban / subheadings reorder.
 */
export const PATCH = defineRoute({
  guards: [requireAuth({ allowInDemo: true }), requirePermission(ModuleKey.PROJECT_BOARD, "can_edit")],
  handler: async function manualSortProjects(request) {
  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }

    const db = await createAdminClient();
    const { data: statusRows, error: stErr } = await db.from("project_statuses").select("id");
    if (stErr) {
      return NextResponse.json({ error: stErr.message }, { status: 500 });
    }
    const validStatusIds = new Set((statusRows ?? []).map((r) => r.id as string));

    const parsed = sanitizeUpdates(body, validStatusIds);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    const { updates } = parsed;
    const ids = updates.map((u) => u.id);

    const { data: existing, error: selErr } = await db.from("projects").select("id").in("id", ids);
    if (selErr) {
      console.error("manual-sort select:", selErr);
      return NextResponse.json({ error: "Failed to validate projects" }, { status: 500 });
    }
    const found = new Set((existing ?? []).map((r: { id: string }) => r.id));
    if (found.size !== ids.length) {
      return NextResponse.json({ error: "One or more project ids were not found" }, { status: 400 });
    }

    const results = await Promise.all(
      updates.map((u) =>
        db
          .from("projects")
          .update({ project_status_id: u.project_status_id, manual_sorting: u.manual_sorting })
          .eq("id", u.id)
      )
    );
    const failed = results.find((r) => r.error);
    if (failed?.error) {
      console.error("manual-sort update:", failed.error);
      return NextResponse.json({ error: failed.error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, updated: updates.length }, { status: 200 });
  } catch (error: unknown) {
    console.error("PATCH /api/projects/manual-sort:", error);
    return NextResponse.json({ error: "Failed to apply manual sort" }, { status: 500 });
  }
  },
});
