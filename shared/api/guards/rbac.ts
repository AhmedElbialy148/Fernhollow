/**
 * @file shared/api/guards/rbac.ts
 * Fernhollow-specific authentication + authorization guards, built on the generic
 * Guard contract but expressing this app's model: a session-verified principal,
 * module-permission checks (`role_module_permissions`), internal/system admin
 * gates, and org-membership tenant scoping.
 *
 * Failure responses use the legacy flat `{ error: string }` shape (status
 * codes unchanged) so existing frontend hooks that read `data.error` keep
 * working — we deliberately do NOT switch to the skill's `{ ok, error:{...} }`
 * envelope in this pass to avoid a frontend-wide refactor.
 *
 * Behaviour is identical to the legacy inline checks (`hasModulePermission`,
 * `isInternal`, `isSystemAdminEmail`) — only moved into declarative, reusable
 * guards.
 */
// Side-effect import: wires the guard adapters (configureGuards) as part of
// loading any RBAC guard. Every guarded route imports from this module, so this
// guarantees the AuthAdapter is configured in the SAME module instance the
// route runs in — independent of instrumentation.ts, which is unreliable across
// Vercel's per-function serverless bundles (it caused "auth() guard used but no
// AuthAdapter configured" 500s on /api/* in production).
import "@/shared/api/bootstrap";
import { NextResponse } from "next/server";
import { getAuthAdapter } from "@/shared/api/config";
import type { Guard, GuardContext, Principal } from "@/shared/api/types";
import type { AppPrincipal } from "@/shared/api/adapters/app-auth";
import { hasModulePermission } from "@/lib/utils";
import type { ModulePermissionAction } from "@/lib/utils";
import type { ModuleKey } from "@/lib/constants";
import { DEMO_BLOCKED_MESSAGE, DEMO_MODE } from "@/lib/demo";
import { enforceRateLimit } from "@/lib/rate-limit";

const READ_METHODS = new Set(["GET", "HEAD"]);

/** Legacy-shaped failure response so existing clients keep reading `data.error`. */
function denied(status: number, message: string): NextResponse {
  return NextResponse.json({ error: message }, { status });
}

/** Narrow the base principal to the Fernhollow shape the adapter always produces. */
export function asAppPrincipal(principal: Principal): AppPrincipal {
  return principal as AppPrincipal;
}

/**
 * The orgs whose records and people the caller may read: their own, or `null` for staff,
 * who see every org. A route that lists orgs or people must filter by this.
 */
export function readableOrgIds(principal: Principal): string[] | null {
  const { isInternal, orgMemberships } = asAppPrincipal(principal);
  return isInternal ? null : orgMemberships.map((m) => m.org_id);
}

/**
 * Require a verified session, resolved from the configured auth adapter (the
 * Supabase session — never a header). Adds `{ principal }` for downstream
 * guards and the handler; returns 401 (flat shape) when there is none.
 *
 * Every guarded route starts here, so this is also where demo mode refuses writes.
 *
 * @param options.allowInDemo - accept a non-GET request in demo mode, within a limit per
 *   visitor. Only for routes that change nothing, or only data the daily reseed restores:
 *   never accounts, roles or anything outside the tables it replaces.
 */
export function requireAuth(options: { allowInDemo?: boolean } = {}): Guard<object, { principal: Principal }> {
  return {
    name: "requireAuth",
    async run(ctx) {
      const principal = await getAuthAdapter().getPrincipal(ctx.req);
      if (!principal) return denied(401, "Unauthorized");
      if (DEMO_MODE && !READ_METHODS.has(ctx.req.method)) {
        if (!options.allowInDemo) return denied(403, DEMO_BLOCKED_MESSAGE);
        const limited = await enforceRateLimit(ctx.req, { name: "demo-write", max: 120, windowSeconds: 15 * 60 });
        if (limited) return limited;
      }
      return { principal };
    },
  };
}

/**
 * Require `action` permission on `moduleKey` (per `role_module_permissions`).
 * Returns 403 when missing. Equivalent to the legacy
 * `hasModulePermission(userData.permissions, moduleKey, action)` check.
 *
 * @param moduleKey - the app module being accessed, or several when access to any one is enough
 * @param action - can_view | can_create | can_edit | can_delete
 */
export function requirePermission(
  moduleKey: ModuleKey | ModuleKey[],
  action: ModulePermissionAction,
): Guard<{ principal: Principal }, object> {
  return {
    name: "requirePermission",
    run(ctx) {
      const principal = asAppPrincipal(ctx.principal);
      if (![moduleKey].flat().some((key) => hasModulePermission(principal.modulePermissions, key, action))) {
        return denied(403, "Unauthorized");
      }
    },
  };
}

/** Require the caller to belong to an internal org. Returns 403 otherwise. */
export function requireInternal(): Guard<{ principal: Principal }, object> {
  return {
    name: "requireInternal",
    run(ctx) {
      if (!asAppPrincipal(ctx.principal).isInternal) {
        return denied(403, "Internal access required");
      }
    },
  };
}

/** Require the caller to be an admin of an internal org. Returns 403 otherwise. */
export function requireInternalAdmin(): Guard<{ principal: Principal }, object> {
  return {
    name: "requireInternalAdmin",
    run(ctx) {
      if (!asAppPrincipal(ctx.principal).isInternalAdmin) {
        return denied(403, "Internal admin access required");
      }
    },
  };
}

/** Require the caller to be the single system admin account. Returns 403 otherwise. */
export function requireSystemAdmin(): Guard<{ principal: Principal }, object> {
  return {
    name: "requireSystemAdmin",
    run(ctx) {
      if (!asAppPrincipal(ctx.principal).isSystemAdmin) {
        return denied(403, "Forbidden: system admin only");
      }
    },
  };
}

/**
 * Tenant-scope a route to an organization: non-internal callers must be members
 * of the org id resolved from the request (params/body). Internal callers
 * bypass. Returns 403 when the caller is not a member. Closes IDOR-class holes
 * (F-06) where a module permission alone let any caller touch any org's data.
 *
 * @param extractOrgId - resolve the target org id from the context (e.g. params)
 */
export function requireOrgMembership(
  extractOrgId: (ctx: GuardContext & { principal: Principal }) => string | undefined,
): Guard<{ principal: Principal }, object> {
  return {
    name: "requireOrgMembership",
    run(ctx) {
      const principal = asAppPrincipal(ctx.principal);
      if (principal.isInternal) return;
      const orgId = extractOrgId(ctx);
      const isMember =
        !!orgId && principal.orgMemberships.some((m) => m.org_id === orgId);
      if (!isMember) {
        return denied(403, "Not a member of this organization");
      }
    },
  };
}
