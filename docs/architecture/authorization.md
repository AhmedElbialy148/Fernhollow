# Authorization

How Fernhollow decides whether a request is allowed: multi-tenant org-based authorization layered on top of Supabase Auth identity.

> **Sibling docs:** [`allocations.md`](allocations.md) for the data flow, [`monthly-distribution.md`](monthly-distribution.md) for the math. ADR: [0002-org-based-multi-tenant-authorization](../decisions/0002-org-based-multi-tenant-authorization.md).

## Model

```
auth.users (Supabase Auth)
        │ 1:1
public.users (profile)
        │ N:M via org_members
        ▼
orgs (org_types: internal | investor | lender | realtor | contractor)
        │
        └── roles (admin | user | hr | viewer)
                │
                └── role_module_permissions ── app_modules
                        (can_view, can_create, can_edit, can_delete)
```

- **Users** — identity is `auth.users` (Supabase); the profile row is `public.users` with the same `id`.
- **Orgs** — tenants. Each has one or more `org_types` (an enum array). The relevant types:
  - **`internal`** — Fernhollow staff org. Internal users see all data across the platform.
  - **`investor`** — a private investing entity. Members see only allocations tied to their org.
  - **`lender`** / **`realtor`** / **`contractor`** — external partners. Members see only projects they're attached to.
- **Roles** — generic privilege sets (`admin`, `user`, `hr`, `viewer`). A role's privileges only have meaning within an org membership.
- **OrgMembers** — `users × orgs × roles`. A user can belong to multiple orgs with different roles in each.
- **App modules** — feature areas (`dashboard`, `project_board`, `investors`, etc.) defined as DB rows in `app_modules`.
- **Role-module permissions** — per `(role, module)` row of `can_view / can_create / can_edit / can_delete`. The permissions a user has on a module are the **OR** across all their roles (most permissive wins), except that **only a role held in an `internal` org grants create, edit or delete**. The same role in any other org grants view only (`fetchModulePermissions`). A user can still edit their own profile.

## Login & session

1. **`POST /api/auth/login`** — Supabase `signInWithPassword`. On success, the route loads:
   - the `users` row,
   - all `org_members` with linked `orgs` and `roles`,
   - all `role_module_permissions` for the user's roles, merged via `fetchModulePermissions` in `lib/permissions.ts` (OR across roles).
2. **Redux `userSlice`** (`hooks/useAuth.ts`) stores the profile, memberships, and a `permissions` map keyed by `app_modules.key` (see `ModuleKey` in `lib/constants.ts`).
3. **`SessionRestorer`** (`components/session-restorer.tsx`) runs on app boot — if a Supabase session cookie exists, it calls **`GET /api/users/me`** and repopulates Redux with the same shape.

Password reset lives under `/auth/forgot-password` and `/auth/reset-password` with matching `/api/auth/*` routes.

## Server-side checks

Every API route follows the same pattern:

```ts
export const GET = defineRoute({
  guards: [requireAuth(), requirePermission(ModuleKey.PROJECT_BOARD, "can_view")],
  handler: async function listProjects(request, ctx) { … },
});
```

`requireAuth()` resolves the caller from the verified Supabase session, never from a header, and loads their memberships and merged permissions onto `ctx.principal`.

### Two layers of authorization

1. **Module permission** — does the user's role allow this *kind* of action on this module? Enforced via `hasModulePermission(user, ModuleKey, 'can_view' | 'can_create' | 'can_edit' | 'can_delete')`.
2. **Row scoping** — does the user have a relationship that lets them see *this specific row*?

The second layer is enforced **per route** in the query. Examples:

- **Internal users** (`isInternalAdminOrUser`) — see everything. Bypass row scoping in most routes.
- **Investor users** — `GET /api/allocations` filters by `investor_org_id IN <user's org IDs>`.
- **Lender / realtor / contractor users** — project queries filter by `lender_org_id` / `realtor_org_id` / `contractor_org_id` matching the user's memberships.
- **Organizations and people** — `GET /api/orgs`, `/api/org-members`, `/api/users` and `/api/users/[id]` return only the caller's own orgs and the people in them (`readableOrgIds`), because they carry emails and phone numbers. Tests: `tests/contact-details.test.ts`.
- **Allocations inside a project** — `visibleAllocations` (`lib/projects-visibility.ts`): an investor gets only their own; internal staff and the project's lender, realtor or contractor get all of them.

When you add a new API route, **always do both checks**. Module permission alone is not enough — without row scoping, an investor user with `can_view: true` on the Investors module could read all allocations system-wide by hitting the API directly.

## Database access

The browser uses Supabase only to sign in. `prisma/functions/zz-lockdown.sql` revokes every table and function from the `anon` and `authenticated` roles (except `keep_alive()`, which returns only the time) and enables RLS with no policies, so the publishable key reads nothing. API routes use the service role through `createAdminClient()`, after the guards have run.

That client is deliberately built without the request cookies. A Supabase server client that can see the user's session sends the user's token instead of the service key, and then runs as that user.

## Client-side gates (UX only)

Server-side checks are the source of truth. Client gates exist to hide UI a user can't use, not to enforce security.

- **Sidebar nav** — `components/side-nav/config.ts` assigns a `ModuleKey` to each nav item. `filterNavByPermissions` (`lib/utils.ts`) hides entries the user lacks `can_view` on.
- **`PermissionGate`** (`components/permission-gate.tsx`) — wraps protected screens. While permissions load, shows a shimmer. Without `can_view`, shows `Unauthorized` with a link to the first route the user *can* view (`lib/first-accessible-route.ts`).
- **Buttons** — pages call `usePermissions()` and conditionally render Add / Edit / Delete buttons based on `can_create` / `can_edit` / `can_delete` for the relevant module.

Profile (`/profile`) is **not** module-gated — every authenticated user can edit their own profile.

## Special cases

- **system admin** — `lib/utils.ts` exports `isSystemAdminEmail(email)` which matches the single address in `NEXT_PUBLIC_SYSTEM_ADMIN_EMAIL` (unset means nobody). Used to gate `/system-admin`, `POST /api/admin/csv-import`, and the CSV import CLI. See [ADR-0004](../decisions/0004-csv-importer-as-cli-and-admin-route.md).
- **Internal limited dashboard** — `isInternalLimitedDashboard` (`lib/utils.ts`) detects internal users with certain roles (Project Manager, Realtor, Marketing) and gives them a **compact** dashboard variant. Implemented as a `variant` prop on `DashboardContent`. See `features/dashboard/dashboard-content.tsx`.
- **Demo mode** — with `NEXT_PUBLIC_DEMO_MODE=true`, `requireAuth()` refuses every non-GET request unless the route passes `allowInDemo: true`, which also limits each visitor to 120 writes per 15 minutes. Only routes whose changes the daily reseed undoes may pass it: never accounts, roles or passwords. The internal org and the investor persona's org are protected in `app/api/orgs/[id]/route.ts`.
- **AI assistant** — its tools call the GET route handlers inside the user's own request, so the same guards and row scoping apply. Tools that change data (`lib/assistant/change-tools.ts`) only return a proposal; after the user presses Confirm, the browser calls the normal route. Never give a tool a write handler or direct database access.

## Example scenarios

**User A** is `admin` in **Investor Org X** and `user` in **Realtor Org Y**.

- **As investor:** can view allocations for Org X. Cannot see other investors' allocations.
- **As realtor:** can view projects where Org Y is `realtor_org_id`. Cannot see other projects.
- **Cannot:** create, edit or delete anything (that's internal-only, even with the `admin` role), or see allocations from other investor orgs.

**User B** is `admin` in the **internal** org.

- Sees all projects, all allocations, all users. Can create/edit/delete anywhere `role_module_permissions` allows for the admin role.
- If theirs is the system admin email, can also run the CSV importer and other system admin operations.

## Common gotchas

- **`can_view` ≠ "can view everything"** — it's "is allowed to use the feature *if* row scoping permits". Always pair with a row-scoping query.
- **Don't use the service-role client based on user input.** The service-role key bypasses RLS. It's fine to use server-side for trusted code (and we do, in every API route), but **never** thread an unfiltered `supabase.from('…').select('*')` based on client query params without first proving the user is allowed to see those rows.
- **Test new routes as a non-internal user.** Most bugs in this space come from devs implicitly relying on internal-org access.

## Files

| File | Role |
|------|------|
| `lib/utils-server.ts` | `getUserData`, `createUserWithOrgMembership`, header/JWT resolution |
| `lib/utils.ts` | `hasModulePermission`, `isInternalAdminOrUser`, `isSystemAdminEmail`, `isInternalLimitedDashboard`, `filterNavByPermissions` |
| `lib/permissions.ts` | `fetchModulePermissions` — OR-merge of role × module permissions |
| `lib/constants.ts` | `ModuleKey`, `RoleEnum`, `OrgType` |
| `lib/first-accessible-route.ts` | Where to bounce a user without `can_view` on the requested module |
| `components/permission-gate.tsx` | Page-level permission gate |
| `components/side-nav/config.ts` | Module-key-tagged sidebar |
| `hooks/useAuth.ts`, `usePermissions` | Client access to session + permissions |
| `prisma/schema.prisma` | `User`, `Org`, `Role`, `OrgMember`, `AppModule`, `RoleModulePermission` |

## See also

- [ADR-0002: Org-based multi-tenant authorization](../decisions/0002-org-based-multi-tenant-authorization.md)
