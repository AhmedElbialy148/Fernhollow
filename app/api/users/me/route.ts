import { deleteOneFromS3, uploadAvatar, AvatarValidationError } from "@/lib/s3";
import { createAdminClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import { defineRoute } from "@/shared/api/run-route";
import { requireAuth, asAppPrincipal } from "@/shared/api/guards/rbac";

/**
 * GET /api/users/me
 * Get the current authenticated user's data including memberships
 * 
 * Example response:
 * {
 *   id: "uuid",
 *   email: "user@example.com",
 *   name: "User Name",
 *   created_at: "2024-01-01T00:00:00.000Z",
 *   updated_at: "2024-01-01T00:00:00.000Z",
 *   memberships: [
 *     {
 *       org_id: "uuid",
 *       user_id: "uuid",
 *       role_id: "uuid",
 *       created_at: "2024-01-01T00:00:00.000Z",
 *       org: { id: "uuid", name: "Org Name", org_types: ["internal"] },
 *       role: { id: "uuid", key: "admin", name: "Admin" }
 *     }
 *   ]
 * }
 */
export const GET = defineRoute({
  guards: [requireAuth()],
  handler: async function getMe(_request, ctx) {
  try {
    const userData = asAppPrincipal(ctx.principal).user;

    return NextResponse.json(
      {
        id: userData.id,
        email: userData.email,
        name: userData.name,
        phone: userData.phone,
        avatar: userData.avatar,
        created_at: userData.created_at,
        updated_at: userData.updated_at,
        memberships: userData.org_memberships || [],
        permissions: userData.permissions ?? {},
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error("Error fetching current user:", error);
    return NextResponse.json(
      { error: "Failed to fetch user data" },
      { status: 500 }
    );
  }
  },
});

export const PATCH = defineRoute({
  guards: [requireAuth()],
  handler: async function updateMe(request, ctx) {
  try {
    const userData = asAppPrincipal(ctx.principal).user;

    const formData = await request.formData();
    const name = formData.get("name");
    const email = formData.get("email");
    const phone = formData.get("phone");
    const password = formData.get("password");
    const avatarFile = formData.get("avatar");

    const db = await createAdminClient();
    const updateData: Record<string, unknown> = {};
    const isUpdatingPassword = password && typeof password === "string" && password.trim() !== "";
    const isUpdatingEmail = email && typeof email === "string" && userData.email !== email;

    // F-24: changing the login email is account-takeover-adjacent and stays an
    // admin-only action. Self-service (this route) may not change it — reject
    // with a clear message rather than silently ignoring so the UI can explain.
    if (isUpdatingEmail) {
      return NextResponse.json(
        { error: "Email can only be changed by an administrator" },
        { status: 403 },
      );
    }

    if (name && typeof name === "string") updateData.name = name;
    if (typeof phone === "string") updateData.phone = phone.trim() || null;

    if (isUpdatingPassword) {
      const { error: authUserError } = await db.auth.admin.updateUserById(userData.id, {
        password: String(password),
      });
      if (authUserError) {
        return NextResponse.json({ error: authUserError.message }, { status: 500 });
      }
    }

    // Avatar: validate + re-encode + upload new file, set URL. The old file goes last, once nothing points to it.
    // F-11: uploadAvatar now throws AvatarValidationError on a bad/oversized file;
    // surface that as a 400 instead of a generic 500.
    if (avatarFile instanceof File && avatarFile?.size > 0) {
      let avatarUrl: string | null;
      try {
        avatarUrl = await uploadAvatar(avatarFile);
      } catch (uploadError) {
        if (uploadError instanceof AvatarValidationError) {
          return NextResponse.json({ error: uploadError.message }, { status: uploadError.status });
        }
        throw uploadError;
      }
      if (!avatarUrl) {
        return NextResponse.json({ error: "Failed to upload avatar" }, { status: 500 });
      }
      updateData.avatar = avatarUrl;
    }

    if (Object.keys(updateData).length > 0) {
      const { error: updateError } = await db.from("users").update(updateData).eq("id", userData.id);
      if (updateError) {
        return NextResponse.json({ error: updateError.message }, { status: 500 });
      }
      if (updateData.avatar && userData.avatar) await deleteOneFromS3(userData.avatar);
    }

    return NextResponse.json({ message: "User updated successfully" }, { status: 200 });
  } catch (error: any) {
    console.error("Error updating user:", error);
    return NextResponse.json(
      { error: "Failed to update user" },
      { status: 500 }
    );
  }
  },
});