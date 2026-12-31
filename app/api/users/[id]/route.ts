import { ModuleKey, INTERNAL_ORG_ID } from "@/lib/constants";
import { createAdminClient } from "@/lib/supabase/server";
import { hasModulePermission } from "@/lib/utils";
import { normalizeEmail } from "@/lib/utils-server";
import { NextResponse } from "next/server";
import { defineRoute } from "@/shared/api/run-route";
import { requireAuth, requirePermission, asAppPrincipal, readableOrgIds } from "@/shared/api/guards/rbac";

// F-22: use the shared, env-overridable internal org id instead of a second
// hard-coded copy of the same UUID.
const DEFAULT_ORG_ID = INTERNAL_ORG_ID;

/**
 * GET /api/users/[id]
 * Visible to the user themselves and to USER_MANAGEMENT.can_view holders. A holder who is not
 * internal can open only people in their own orgs, and sees only the orgs they share.
 */
export const GET = defineRoute({
  guards: [requireAuth()],
  handler: async function getUser(_request, ctx) {
    try {
      const { id } = ctx.params;
      const principal = asAppPrincipal(ctx.principal);
      const canManageUsers = hasModulePermission(
        principal.modulePermissions,
        ModuleKey.USER_MANAGEMENT,
        "can_view",
      );
      if (!canManageUsers && principal.id !== id) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
      }

      const db = await createAdminClient();
      let membershipsQuery = db
        .from("org_members")
        .select("org_id, user_id, role_id, created_at, orgs(*), roles(*)")
        .eq("user_id", id);
      const sharedOrgIds = principal.id === id ? null : readableOrgIds(principal);
      if (sharedOrgIds) membershipsQuery = membershipsQuery.in("org_id", sharedOrgIds);
      const { data: memberships } = await membershipsQuery;

      // Same answer for a stranger and an unknown id, so ids cannot be probed.
      if (sharedOrgIds && !memberships?.length) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
      }

      const { data: user, error: userError } = await db.from("users").select("*").eq("id", id).single();

      if (userError || !user) {
        return NextResponse.json({ error: "User not found" }, { status: 404 });
      }

      const org_memberships = (memberships ?? []).map((m: any) => ({
        org_id: m.org_id,
        user_id: m.user_id,
        role_id: m.role_id,
        created_at: m.created_at,
        org: m.orgs,
        role: m.roles,
      }));

      return NextResponse.json({ ...user, org_memberships }, { status: 200 });
    } catch (error: any) {
      console.error("Error fetching user:", error);
      return NextResponse.json({ error: "Failed to fetch user" }, { status: 500 });
    }
  },
});

/**
 * PUT /api/users/[id]
 * Editable by USER_MANAGEMENT.can_edit holders, or the user themselves.
 * F-04: role_id / org_id are only honored for callers who hold can_edit — a
 * self-editing user can no longer elevate their own membership role.
 */
export const PUT = defineRoute({
  guards: [requireAuth()],
  handler: async function updateUser(request, ctx) {
    try {
      const { id } = ctx.params;
      const principal = asAppPrincipal(ctx.principal);
      const canEditUsers = hasModulePermission(
        principal.modulePermissions,
        ModuleKey.USER_MANAGEMENT,
        "can_edit",
      );
      if (!canEditUsers && principal.id !== id) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
      }

      const body = await request.json();
      const { name, phone, role_id: bodyRoleId, org_id: bodyOrgId } = body;
      const email = typeof body.email === "string" ? normalizeEmail(body.email) : undefined;
      if (email === "") {
        return NextResponse.json({ error: "Email is required" }, { status: 400 });
      }

      const db = await createAdminClient();

      const { data: existingUser, error: existingUserError } = await db
        .from("users")
        .select("*")
        .eq("id", id)
        .single();
      if (existingUserError) {
        return NextResponse.json({ error: existingUserError.message }, { status: 500 });
      }

      // F-24: changing the login email is an account-takeover-adjacent action,
      // so it stays an admin-only operation — only USER_MANAGEMENT.can_edit
      // holders may change it. A self-editing user (canEditUsers === false) can
      // update their name/phone but NOT their email (mirrors the F-04 role gate).
      const canChangeEmail = canEditUsers;

      const updateData: Record<string, unknown> = {};
      if (name !== undefined) updateData.name = name;
      if (canChangeEmail && email !== undefined) updateData.email = email;
      if (phone !== undefined) updateData.phone = phone ?? null;

      // The login goes first: it is the step that can refuse the address.
      const isNewEmail = canChangeEmail && email !== undefined && email !== existingUser?.email;
      if (isNewEmail) {
        const { error: updateAuthError } = await db.auth.admin.updateUserById(id, { email });
        if (updateAuthError) {
          return NextResponse.json({ error: updateAuthError.message }, { status: 500 });
        }
      }

      if (Object.keys(updateData).length > 0) {
        const { error: updateError } = await db.from("users").update(updateData).eq("id", id);
        if (updateError) {
          if (isNewEmail && existingUser.email) {
            await db.auth.admin.updateUserById(id, { email: existingUser.email });
          }
          return NextResponse.json({ error: updateError.message }, { status: 500 });
        }
      }

      // F-04: only privileged user-managers may change a membership role. The
      // self-edit path (canEditUsers === false) cannot touch role_id / org_id.
      if (canEditUsers && bodyRoleId != null) {
        const orgId = bodyOrgId ?? DEFAULT_ORG_ID;
        const { data: changed, error: roleError } = await db
          .from("org_members")
          .update({ role_id: bodyRoleId })
          .eq("user_id", id)
          .eq("org_id", orgId)
          .select("user_id");
        if (roleError) {
          return NextResponse.json({ error: roleError.message }, { status: 500 });
        }
        if (!changed?.length) {
          return NextResponse.json({ error: "This user is not a member of that organization" }, { status: 404 });
        }
      }

      const { data: user } = await db.from("users").select("*").eq("id", id).single();
      const { data: memberships } = await db
        .from("org_members")
        .select("org_id, user_id, role_id, created_at, orgs(*), roles(*)")
        .eq("user_id", id);
      const org_memberships = (memberships ?? []).map((m: any) => ({
        org_id: m.org_id,
        user_id: m.user_id,
        role_id: m.role_id,
        created_at: m.created_at,
        org: m.orgs,
        role: m.roles,
      }));

      return NextResponse.json({ ...user, org_memberships }, { status: 200 });
    } catch (error: any) {
      console.error("Error updating user:", error);
      return NextResponse.json({ error: "Failed to update user" }, { status: 500 });
    }
  },
});

/**
 * DELETE /api/users/[id]
 * Deletes the user from auth.users only. The public.users row is removed
 * automatically (e.g. via database trigger or Supabase behavior).
 */
export const DELETE = defineRoute({
  guards: [requireAuth(), requirePermission(ModuleKey.USER_MANAGEMENT, "can_delete")],
  handler: async function deleteUser(_request, ctx) {
    try {
      const { id } = ctx.params;
      const supabase = await createAdminClient();
      const { error } = await supabase.auth.admin.deleteUser(id);
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      return NextResponse.json({ message: "User deleted successfully" }, { status: 200 });
    } catch (error: any) {
      console.error("Error deleting user:", error);
      return NextResponse.json({ error: "Failed to delete user" }, { status: 500 });
    }
  },
});
