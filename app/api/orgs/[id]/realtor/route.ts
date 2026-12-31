import { ModuleKey, RoleEnum, AllocationStatusEnum } from "@/lib/constants";
import { createAdminClient } from "@/lib/supabase/server";
import { normalizeEmail } from "@/lib/utils-server";
import { fetchNonSoldProjectStatusIds } from "@/lib/project-status-server";
import { NextResponse, type NextRequest } from "next/server";
import { defineRoute } from "@/shared/api/run-route";
import { requireAuth, requirePermission, requireOrgMembership } from "@/shared/api/guards/rbac";

type RelatedProject = { id: string; address: string; status: string };

type StatusEmbed = { name?: string } | { name?: string }[] | null | undefined;

/** Resolve the org id from route params for the tenant guard. */
const orgIdParam = (ctx: { params: Record<string, string> }) => ctx.params.id;

/**
 * PUT /api/orgs/[id]/realtor
 * Updates the admin user of this realtor org (name, email, phone).
 * If email is changed, checks uniqueness and updates auth.users.
 * F-06: non-internal callers must be a member of this org.
 */
export const PUT = defineRoute({
  guards: [
    requireAuth(),
    requirePermission(ModuleKey.USER_MANAGEMENT, "can_edit"),
    requireOrgMembership(orgIdParam),
  ],
  handler: updateRealtorHandler,
});

async function updateRealtorHandler(
  request: NextRequest,
  ctx: { params: Record<string, string> },
) {
  try {
    const { id: orgId } = ctx.params;
    const body = await request.json();
    const { name, phone, color_bg, color_text } = body;
    const email = typeof body.email === "string" ? normalizeEmail(body.email) : undefined;
    if (email === "") {
      return NextResponse.json({ error: "Email is required" }, { status: 400 });
    }

    const db = await createAdminClient();

    const { data: adminRole } = await db.from("roles").select("id").eq("key", RoleEnum.ADMIN).single();
    if (!adminRole) {
      return NextResponse.json({ error: "Admin role not found" }, { status: 500 });
    }

    const { data: membership, error: memError } = await db
      .from("org_members")
      .select("user_id")
      .eq("org_id", orgId)
      .eq("role_id", adminRole.id)
      .limit(1)
      .single();

    if (memError || !membership) {
      return NextResponse.json({ error: "Realtor admin user not found" }, { status: 404 });
    }

    const userId = membership.user_id as string;

    const { data: existingUser, error: userError } = await db
      .from("users")
      .select("id, email, name, phone")
      .eq("id", userId)
      .single();

    if (userError || !existingUser) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const updateData: Record<string, unknown> = {};
    if (name !== undefined) updateData.name = name;
    if (email !== undefined) updateData.email = email;
    if (phone !== undefined) updateData.phone = phone ?? null;

    const isNewEmail = email !== undefined && email !== existingUser.email;
    if (isNewEmail) {
      const { data: otherUser } = await db
        .from("users")
        .select("id")
        .eq("email", email)
        .neq("id", userId)
        .maybeSingle();
      if (otherUser) {
        return NextResponse.json({ error: "This email is already in use" }, { status: 409 });
      }
      // The login goes first: it is the step that can refuse the address.
      const { error: authError } = await db.auth.admin.updateUserById(userId, { email });
      if (authError) {
        return NextResponse.json({ error: authError.message }, { status: 500 });
      }
    }

    if (Object.keys(updateData).length > 0) {
      const { error: updateError } = await db.from("users").update(updateData).eq("id", userId);
      if (updateError) {
        if (isNewEmail && existingUser.email) {
          await db.auth.admin.updateUserById(userId, { email: existingUser.email });
        }
        return NextResponse.json({ error: updateError.message }, { status: 500 });
      }
    }

    // Optionally update org color fields if present
    if (color_bg !== undefined || color_text !== undefined) {
      const orgUpdate: Record<string, any> = {};
      if (color_bg !== undefined) orgUpdate.color_bg = color_bg || null;
      if (color_text !== undefined) orgUpdate.color_text = color_text || null;
      await db.from("orgs").update(orgUpdate).eq("id", orgId);
    }

    const { data: updatedUser } = await db.from("users").select("*").eq("id", userId).single();
    const { data: org } = await db.from("orgs").select("*").eq("id", orgId).single();
    const { data: members } = await db
      .from("org_members")
      .select("org_id, user_id, role_id, users(id, name, email, phone), roles(id, name, key)")
      .eq("org_id", orgId)
      .eq("role_id", adminRole.id);

    const membersWithUser = (members ?? []).map((m: any) => ({
      org_id: m.org_id,
      user_id: m.user_id,
      role_id: m.role_id,
      user: m.users,
      role: m.roles,
    }));

    return NextResponse.json(
      { ...org, members: membersWithUser, updatedUser },
      { status: 200 }
    );
  } catch (error: unknown) {
    console.error("Error updating realtor:", error);
    return NextResponse.json({ error: "Failed to update realtor" }, { status: 500 });
  }
}

function statusLabelFromEmbed(embed: StatusEmbed): string {
  if (embed == null) return "";
  return Array.isArray(embed) ? embed[0]?.name ?? "" : embed.name ?? "";
}

const toRelatedProject = (p: { id: string; address: string; project_status?: StatusEmbed }): RelatedProject => ({
  id: p.id,
  address: p.address,
  status: statusLabelFromEmbed(p.project_status),
});

/**
 * DELETE /api/orgs/[id]/realtor
 * Returns 409 with relatedProjects when the realtor is assigned to any active project.
 * Otherwise deletes the org's memberships and the org, then deletes the auth users of
 * members who belonged to no other org. Members with another membership keep their login.
 */
export const DELETE = defineRoute({
  guards: [
    requireAuth(),
    requirePermission(ModuleKey.USER_MANAGEMENT, "can_delete"),
    requireOrgMembership(orgIdParam),
  ],
  handler: deleteRealtorHandler,
});

/**
 * Of `userIds`, the ones with no membership in any org other than `orgId` — i.e. the
 * users whose login should be removed when that org is deleted.
 *
 * @param db - service-role client
 * @param userIds - members of the org being deleted
 * @param orgId - the org being deleted
 * @returns the subset with no other membership, or null if the lookup failed
 */
async function findUsersWithNoOtherOrg(
  db: Awaited<ReturnType<typeof createAdminClient>>,
  userIds: string[],
  orgId: string,
): Promise<string[] | null> {
  if (userIds.length === 0) return [];
  const { data, error } = await db
    .from("org_members")
    .select("user_id")
    .in("user_id", userIds)
    .neq("org_id", orgId);
  if (error) {
    console.error("Error checking other memberships:", error);
    return null;
  }
  const hasOtherOrg = new Set((data ?? []).map((m: { user_id: string }) => m.user_id));
  return userIds.filter((id) => !hasOtherOrg.has(id));
}

async function deleteRealtorHandler(
  _request: NextRequest,
  ctx: { params: Record<string, string> },
) {
  try {
    const { id: orgId } = ctx.params;

    // orgId is interpolated into a PostgREST .or(...) below; require a UUID so
    // no metacharacters can reach the filter string (defense-in-depth, cf. F-16).
    if (!/^[0-9a-f-]{36}$/i.test(orgId)) {
      return NextResponse.json({ error: "Invalid organization id" }, { status: 400 });
    }

    const db = await createAdminClient();

    // F-19: an org can be referenced by an active project as the realtor,
    // lender, OR contractor — check all three, not just realtor_org_id, so we
    // don't orphan a live project's FK. Also block when the org still holds an
    // active allocation (as an investor org).
    const nonSoldIds = await fetchNonSoldProjectStatusIds(db);
    const { data: activeProjects } =
      nonSoldIds.length === 0
        ? { data: [] as { id: string; address: string; project_status?: StatusEmbed }[] }
        : await db
            .from("projects")
            .select("id, address, project_status:project_statuses(name)")
            .or(
              `realtor_org_id.eq.${orgId},lender_org_id.eq.${orgId},contractor_org_id.eq.${orgId}`,
            )
            .in("project_status_id", nonSoldIds);

    const relatedProjects = (activeProjects ?? []).map(toRelatedProject);

    if (relatedProjects.length > 0) {
      return NextResponse.json(
        {
          error: "This realtor cannot be deleted because they are assigned to active projects.",
          code: "HAS_ACTIVE_PROJECTS",
          relatedProjects,
        },
        { status: 409 }
      );
    }

    const { count: activeAllocationCount } = await db
      .from("allocations")
      .select("id", { count: "exact", head: true })
      .eq("investor_org_id", orgId)
      .eq("status", AllocationStatusEnum.ACTIVE);

    if ((activeAllocationCount ?? 0) > 0) {
      return NextResponse.json(
        {
          error: "This realtor cannot be deleted because they hold active allocations.",
          code: "HAS_ACTIVE_ALLOCATIONS",
        },
        { status: 409 }
      );
    }

    const { data: members, error: membersError } = await db
      .from("org_members")
      .select("user_id")
      .eq("org_id", orgId);
    if (membersError) {
      return NextResponse.json({ error: membersError.message }, { status: 500 });
    }

    const memberIds = [
      ...new Set((members ?? []).map((m: { user_id: string }) => m.user_id).filter(Boolean)),
    ];
    const soloMemberIds = await findUsersWithNoOtherOrg(db, memberIds, orgId);
    if (soloMemberIds === null) {
      return NextResponse.json({ error: "Failed to check other memberships" }, { status: 500 });
    }

    const { error: deleteMembersError } = await db.from("org_members").delete().eq("org_id", orgId);
    if (deleteMembersError) {
      return NextResponse.json({ error: deleteMembersError.message }, { status: 500 });
    }

    const { error: deleteOrgError } = await db.from("orgs").delete().eq("id", orgId);
    if (deleteOrgError) {
      return NextResponse.json({ error: deleteOrgError.message }, { status: 500 });
    }

    // Logins go last, and only for people this org was their only membership: a user who
    // also belongs to another org (an investor who is also a realtor contact, or internal
    // staff) keeps their account and just loses this membership.
    for (const uid of soloMemberIds) {
      const { error: authError } = await db.auth.admin.deleteUser(uid);
      if (authError) {
        console.error("Error deleting auth user:", uid, authError);
      }
    }

    return NextResponse.json({ message: "Realtor deleted successfully" }, { status: 200 });
  } catch (error: unknown) {
    console.error("Error deleting realtor:", error);
    return NextResponse.json({ error: "Failed to delete realtor" }, { status: 500 });
  }
}
