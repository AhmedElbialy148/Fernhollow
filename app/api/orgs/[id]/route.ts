import { INTERNAL_ORG_ID, ModuleKey } from "@/lib/constants";
import { DEMO_BLOCKED_MESSAGE, DEMO_INVESTOR_ORG_ID, DEMO_MODE } from "@/lib/demo";
import { createAdminClient } from "@/lib/supabase/server";
import { fetchNonSoldProjectStatusIds } from "@/lib/project-status-server";
import { NextResponse, type NextRequest } from "next/server";
import { defineRoute } from "@/shared/api/run-route";
import { requireAuth, requirePermission, requireOrgMembership } from "@/shared/api/guards/rbac";
import type { Guard } from "@/shared/api/types";

/** Resolve the org id from route params for the tenant guard. */
const orgIdParam = (ctx: { params: Record<string, string> }) => ctx.params.id;

/**
 * Demo visitors may edit organizations, except the two the demo depends on: the reseed only
 * runs while the internal org is intact, and the investor persona needs its org to sign in.
 */
const protectDemoOrgs: Guard = {
  name: "protectDemoOrgs",
  run(ctx) {
    if (!DEMO_MODE) return;
    const orgId = ctx.params.id?.toLowerCase();
    if (orgId === INTERNAL_ORG_ID || (orgId === DEMO_INVESTOR_ORG_ID && ctx.req.method === "DELETE")) {
      return NextResponse.json({ error: DEMO_BLOCKED_MESSAGE }, { status: 403 });
    }
  },
};

/**
 * GET /api/orgs/[id]
 * F-06: non-internal callers must be a member of the requested org — a
 * USER_MANAGEMENT.can_view permission no longer lets anyone read any org.
 */
export const GET = defineRoute({
  guards: [
    requireAuth(),
    requirePermission(ModuleKey.USER_MANAGEMENT, "can_view"),
    requireOrgMembership(orgIdParam),
  ],
  handler: async function getOrg(_request, ctx) {
    try {
      const { id } = ctx.params;
      const db = await createAdminClient();
      const { data: org, error } = await db.from("orgs").select("*").eq("id", id).single();

      if (error || !org) {
        return NextResponse.json({ error: "Organization not found" }, { status: 404 });
      }

      return NextResponse.json(org, { status: 200 });
    } catch (error: unknown) {
      console.error("Error fetching org:", error);
      return NextResponse.json({ error: "Failed to fetch organization" }, { status: 500 });
    }
  },
});

/**
 * PUT /api/orgs/[id]
 * F-06: non-internal callers must be a member of the org being edited.
 */
export const PUT = defineRoute({
  guards: [
    requireAuth({ allowInDemo: true }),
    protectDemoOrgs,
    requirePermission(ModuleKey.USER_MANAGEMENT, "can_edit"),
    requireOrgMembership(orgIdParam),
  ],
  handler: async function updateOrg(request, ctx) {
    try {
      const { id } = ctx.params;
      const body = await request.json();
      const { name, color_bg, color_text, note_expiration_date, investment_date } = body;

      const db = await createAdminClient();
      const updateData: Record<string, any> = {};
      if (name !== undefined) updateData.name = name;
      if (color_bg !== undefined) updateData.color_bg = color_bg || null;
      if (color_text !== undefined) updateData.color_text = color_text || null;
      // Empty string clears the date rather than writing an invalid value.
      if (note_expiration_date !== undefined)
        updateData.note_expiration_date = note_expiration_date || null;
      if (investment_date !== undefined)
        updateData.investment_date = investment_date || null;

      if (Object.keys(updateData).length === 0) {
        return NextResponse.json({ error: "No fields to update" }, { status: 400 });
      }

      const { data: org, error } = await db
        .from("orgs")
        .update(updateData)
        .eq("id", id)
        .select()
        .single();

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      if (!org) {
        return NextResponse.json({ error: "Organization not found" }, { status: 404 });
      }

      return NextResponse.json(org, { status: 200 });
    } catch (error: unknown) {
      console.error("Error updating org:", error);
      return NextResponse.json({ error: "Failed to update organization" }, { status: 500 });
    }
  },
});

type RemoveType = "contractor" | "lender";

type RelatedProject = { id: string; address: string; status: string };

type DbClient = Awaited<ReturnType<typeof createAdminClient>>;

type StatusEmbed = { name?: string } | { name?: string }[] | null | undefined;

function statusLabelFromEmbed(embed: StatusEmbed): string {
  if (embed == null) return "";
  return Array.isArray(embed) ? embed[0]?.name ?? "" : embed.name ?? "";
}

const toRelatedProject = (p: { id: string; address: string; project_status?: StatusEmbed }): RelatedProject => ({
  id: p.id,
  address: p.address,
  status: statusLabelFromEmbed(p.project_status),
});

const dedupeById = (projects: RelatedProject[]): RelatedProject[] =>
  Array.from(new Map(projects.map((p) => [p.id, p])).values());

const typesAfterRemoval = (currentTypes: string[] | unknown, removeType: string): string[] =>
  (Array.isArray(currentTypes) ? currentTypes : []).filter((t) => t !== removeType);

const conflictPayload = (relatedProjects: RelatedProject[]) => ({
  error: "This organization cannot be deleted because it is assigned to active projects.",
  code: "HAS_ACTIVE_PROJECTS" as const,
  relatedProjects,
});

async function fetchActiveProjectsByContractor(
  db: DbClient,
  orgId: string
): Promise<RelatedProject[]> {
  const nonSoldIds = await fetchNonSoldProjectStatusIds(db);
  if (nonSoldIds.length === 0) return [];
  const { data } = await db
    .from("projects")
    .select("id, address, project_status:project_statuses(name)")
    .eq("contractor_org_id", orgId)
    .in("project_status_id", nonSoldIds);
  return (data ?? []).map(toRelatedProject);
}

async function fetchActiveProjectsByLender(
  db: DbClient,
  orgId: string
): Promise<RelatedProject[]> {
  const nonSoldIds = await fetchNonSoldProjectStatusIds(db);
  if (nonSoldIds.length === 0) return [];
  const { data } = await db
    .from("projects")
    .select("id, address, project_status:project_statuses(name)")
    .eq("lender_org_id", orgId)
    .in("project_status_id", nonSoldIds);
  return (data ?? []).map(toRelatedProject);
}

async function fetchOrgTypes(
  db: DbClient,
  orgId: string
): Promise<{ id: string; org_types: string[] } | null> {
  const { data, error } = await db
    .from("orgs")
    .select("id, org_types")
    .eq("id", orgId)
    .single();
  return error || !data ? null : data as { id: string; org_types: string[] };
}

async function collectActiveProjectsForOrg(
  db: DbClient,
  orgId: string,
  removeType: RemoveType | null
): Promise<RelatedProject[]> {
  const shouldCheckContractor = !removeType || removeType === "contractor";
  const shouldCheckLender = !removeType || removeType === "lender";

  const [byContractor, byLender] = await Promise.all([
    shouldCheckContractor ? fetchActiveProjectsByContractor(db, orgId) : [],
    shouldCheckLender ? fetchActiveProjectsByLender(db, orgId) : [],
  ]);

  return dedupeById([...byContractor, ...byLender]);
}

/**
 * DELETE /api/orgs/[id]
 * Query param: remove_type=contractor | lender — when set, only that type is removed from org_types
 * (and the org is only fully deleted if no types remain). Otherwise the org is deleted entirely.
 * Returns 409 with relatedProjects when the org is assigned to any active (non-sold) project
 * for the relevant role(s).
 */
export const DELETE = defineRoute({
  guards: [
    requireAuth({ allowInDemo: true }),
    protectDemoOrgs,
    requirePermission(ModuleKey.USER_MANAGEMENT, "can_delete"),
    requireOrgMembership(orgIdParam),
  ],
  handler: deleteOrgHandler,
});

async function deleteOrgHandler(
  request: NextRequest,
  ctx: { params: Record<string, string> },
) {
  try {
    const { id } = ctx.params;
    const removeType = new URL(request.url).searchParams.get("remove_type") as RemoveType | null;
    const db = await createAdminClient();

    const relatedProjects = await collectActiveProjectsForOrg(db, id, removeType);
    if (relatedProjects.length > 0) {
      return NextResponse.json(conflictPayload(relatedProjects), { status: 409 });
    }

    if (removeType === "contractor" || removeType === "lender") {
      const org = await fetchOrgTypes(db, id);
      if (!org) {
        return NextResponse.json({ error: "Organization not found" }, { status: 404 });
      }

      const newTypes = typesAfterRemoval(org.org_types, removeType);

      if (newTypes.length === 0) {
        const { error } = await db.from("orgs").delete().eq("id", id);
        if (error) {
          return NextResponse.json({ error: error.message }, { status: 500 });
        }
        return NextResponse.json({ message: "Organization deleted successfully" }, { status: 200 });
      }

      const { data: updated, error } = await db
        .from("orgs")
        .update({ org_types: newTypes })
        .eq("id", id)
        .select()
        .single();

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      return NextResponse.json(
        { message: "Organization type removed", org: updated },
        { status: 200 }
      );
    }

    const { error } = await db.from("orgs").delete().eq("id", id);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ message: "Organization deleted successfully" }, { status: 200 });
  } catch (error: unknown) {
    console.error("Error deleting org:", error);
    return NextResponse.json({ error: "Failed to delete organization" }, { status: 500 });
  }
}
