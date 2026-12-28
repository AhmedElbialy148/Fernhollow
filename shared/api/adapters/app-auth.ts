/**
 * @file shared/api/adapters/app-auth.ts
 * Fernhollow's auth adapter for the guard pipeline. Resolves the principal from the
 * *verified* Supabase session (`getUser()` re-validates the JWT against the auth
 * server — it does not trust cookies blindly and is immune to the X_AUTH_USER
 * header bypass), then loads org memberships + merged module permissions via
 * `loadUserContext`. Returns null when there is no session OR no matching
 * `public.users` row, mirroring the legacy `getUserData` semantics (→ 401).
 */
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { AuthAdapter } from "@/shared/api/adapters/types";
import type { Principal } from "@/shared/api/types";
import { loadUserContext, type UserWithMemberships } from "@/lib/utils-server";
import { isInternal, isInternalAdmin, isSystemAdminEmail } from "@/lib/utils";
import type { ModulePermissions } from "@/lib/types";

/**
 * The Fernhollow-specific principal. Extends the base {@link Principal} with the
 * claims our RBAC + tenant guards read: the nested module-permission map, the
 * caller's org memberships, and precomputed internal/system admin flags. `roles`
 * is intentionally left empty — the stock `roles()`/`permissions()` admin-bypass
 * must NOT fire for org-level admins; authorization goes through the repo guards
 * in `shared/api/guards/rbac.ts`.
 */
export interface AppPrincipal extends Principal {
  /** Email from `public.users` (used by the system admin gate). */
  readonly email: string | null;
  /** Merged `role_module_permissions` keyed by ModuleKey → action flags. */
  readonly modulePermissions: ModulePermissions;
  /** The caller's org memberships (for tenant-scoping guards). */
  readonly orgMemberships: UserWithMemberships["org_memberships"];
  /** True when the caller belongs to an org with `org_types` including `internal`. */
  readonly isInternal: boolean;
  /** True when the caller is an admin of an internal org. */
  readonly isInternalAdmin: boolean;
  /** True when the caller's email is the single system admin account. */
  readonly isSystemAdmin: boolean;
  /** The full loaded user context, for handlers that need the legacy shape. */
  readonly user: UserWithMemberships;
}

/** Build a {@link AppPrincipal} from a loaded user context. */
function buildPrincipal(ctx: UserWithMemberships): AppPrincipal {
  return {
    id: ctx.id,
    email: ctx.email,
    roles: [],
    modulePermissions: ctx.permissions,
    orgMemberships: ctx.org_memberships,
    isInternal: isInternal(ctx),
    isInternalAdmin: isInternalAdmin(ctx),
    isSystemAdmin: isSystemAdminEmail(ctx.email),
    user: ctx,
  };
}

/**
 * Build the Fernhollow {@link AuthAdapter}.
 *
 * @returns an adapter that resolves the principal from the verified session
 */
export function appAuth(): AuthAdapter {
  return {
    async getPrincipal() {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
      if (!url || !anonKey) {
        throw new Error(
          "appAuth: missing NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
        );
      }
      const cookieStore = await cookies();
      const supabase = createServerClient(url, anonKey, {
        cookies: {
          getAll() {
            return cookieStore.getAll();
          },
          setAll() {
            // Route handlers don't refresh the session cookie; no-op.
          },
        },
      });
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user) return null;
      const ctx = await loadUserContext(data.user.id, { includePermissions: true });
      if (!ctx) return null;
      return buildPrincipal(ctx);
    },
  };
}
