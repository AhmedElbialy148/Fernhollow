# ADR-0002: Org-based multi-tenant authorization

- **Status:** accepted
- **Date:** 2026-06-22
- **Supersedes:** —
- **Superseded by:** —

## Context

Fernhollow serves three distinct user populations that must not see each other's data:

- **Internal staff** — the Fernhollow team. See everything.
- **Investors** — private investors. See only their own allocations.
- **External partners** — lenders, realtors, contractors. See only projects they're attached to.

Constraints:

- Some users span multiple populations (e.g. someone who is both an investor and a realtor on different deals).
- Authorization decisions need to flow into both server-side query scoping and UI gating (hide nav items the user can't use).
- Permissions need to be editable by non-engineers (e.g. "give the marketing role view-only access to dashboards") without a code deploy.

Identity is Supabase Auth ([ADR-0001](0001-supabase-and-prisma-dual-stack.md)). Identity ≠ authorization — we still need an app-layer permission model.

## Decision

Adopt a **multi-tenant, org-membership-based authorization model** with these layers:

1. **Orgs** are tenants. Each org has one or more `org_types` (`internal | investor | lender | realtor | contractor`).
2. **Users** belong to orgs via **`org_members`**, which carries a **role** per membership. A user can be in N orgs with different roles in each.
3. **Roles** are generic privilege sets (`admin | user | hr | viewer`) defined as DB rows. A role's privileges are meaningful only inside an org membership.
4. **App modules** are feature areas (`dashboard`, `project_board`, `investors`, etc.) defined as DB rows. Each module has a stable `key` referenced in code.
5. **`role_module_permissions`** is the cross-table `(role, module) → can_view | can_create | can_edit | can_delete`. A user's effective permission on a module is the **OR** across all their roles.

API routes do **two** checks:

- **Module-level:** does the user's role allow this kind of action? `hasModulePermission(user, ModuleKey.Projects, 'can_view')`
- **Row-scoping:** is the user allowed to see *this specific* row? Internal users bypass; non-internal users get a query restricted to their org memberships.

Both checks live in route code today — there is **no RLS** at the DB layer. See [ADR-0001](0001-supabase-and-prisma-dual-stack.md) for why.

## Consequences

**Positive**

- Permissions are **data**, not code. Marketing can be given dashboard access by inserting a row in `role_module_permissions`, no deploy.
- The model maps cleanly to the real world: investors really are orgs; people really do span roles.
- Server-side checks are explicit and grep-able — every protected route calls `hasModulePermission` and (for non-internal) scopes by `investor_org_id IN`.
- UI follows from server truth: the same `permissions` map drives both `PermissionGate` and sidebar visibility.

**Negative**

- **No RLS** ⇒ a missed scope filter in a single API route can leak data across orgs. Mitigated by: code review focus, guards that every route declares, and (added since) database lockdown, described in [authorization](../architecture/authorization.md#database-access).
- **Two layers to think about per route.** Devs sometimes do the module check and forget the row scope. Most common subtle bug in this area.
- **"Internal" is a power level.** Any user in an org with `org_types` including `internal` is effectively admin for read-only operations. Bar for joining the internal org is intentionally high.
- **System admin is a single email** (`NEXT_PUBLIC_SYSTEM_ADMIN_EMAIL`) and is therefore neither in the role model nor data-editable. See [ADR-0004](0004-csv-importer-as-cli-and-admin-route.md). Should be promoted to a real permission once we have more than one system admin.

**Neutral**

- The OR-of-roles merge means adding any role is monotonically permissive. There's no "deny" — only progressively more `true` flags. Fine for v1.
- Permissions are flat per module. No hierarchical permissions, no per-row ACLs. Adequate for foreseeable Fernhollow features.

## Alternatives considered

- **Just identity, no roles.** Use Supabase Auth user IDs and put all authorization in each query. Rejected — doesn't scale past three or four endpoints.
- **Single global role per user.** Simple, but doesn't fit the "investor in one place, realtor in another" reality.
- **Casbin / ABAC.** Powerful, but the policy DSL adds a learning curve and the model is overkill for the cardinality of decisions Fernhollow makes.
- **Supabase Row-Level Security (RLS) from day 1.** Strongly considered. Deferred — see [ADR-0001](0001-supabase-and-prisma-dual-stack.md). Should be added as a defense-in-depth layer once the auth model is fully stable (it is now — RLS is the next hardening step).

## Links

- [ADR-0001: Supabase + Prisma dual stack](0001-supabase-and-prisma-dual-stack.md)
- [Authorization architecture](../architecture/authorization.md)
- Affects: `lib/utils-server.ts`, `lib/utils.ts`, `lib/permissions.ts`, `lib/constants.ts`, every file under `app/api/`
