# Architecture — Containers (C4 Level 2)

Zoom into Fernhollow from the [System Context](./01-context.md). Each box below is an independently-runnable unit (a service, app, datastore, or queue). "Container" in C4 predates Docker — it doesn't mean Docker container specifically.

```mermaid
C4Container
    title Containers — Fernhollow

    Person(internal,  "Internal staff")
    Person(investor,  "Investor")
    Person(sysadmin,  "system admin")

    System_Boundary(fernhollow, "Fernhollow") {
        Container(web,       "Web app",       "Next.js 15 / React 19",   "UI for staff + investors. App Router pages + API routes co-hosted.")
        Container(api,       "API routes",    "Next.js API (same process)", "REST handlers under app/api/*. Auth, permissions, CRUD, computed metrics.")
        Container(cli,       "CSV import CLI","Node + tsx",              "scripts/csv-import.ts. Wipes + re-imports the Supabase DB from local CSVs.")
        Container(resetCli,  "Badge reset CLI","Node",                   "scripts/reset-badge-colors-to-transparent.mjs. Bulk-sets color_bg='transparent'.")
        ContainerDb(db,      "Postgres",      "Supabase-managed Postgres", "Source of truth: projects, allocations, transactions, orgs, users, statuses.")
        Container(rpc,       "SQL functions", "PL/pgSQL in prisma/functions/", "get_projects_with_facets, get_distributions_with_facets, monthly-distribution math.")
        Container(auth,      "Auth service",  "Supabase Auth (GoTrue)",  "Email/password identity; JWT-backed sessions.")
        ContainerDb(storage, "Object storage","Supabase Storage / S3",   "User avatars; future doc storage.")
    }

    System_Ext(appfolio,    "AppFolio (CSV exports)")
    System_Ext(asana,       "Asana (CSV export)")
    System_Ext(vercel,      "Vercel")

    Rel(internal,  web, "Uses",                  "HTTPS")
    Rel(investor,  web, "Uses",                  "HTTPS")
    Rel(sysadmin,  cli, "Runs locally",          "Shell")
    Rel(sysadmin,  resetCli, "Runs locally",     "Shell")

    Rel(web,  api,    "Same Next.js process; client → /api/* routes", "HTTP")
    Rel(api,  auth,   "Verifies JWT, refreshes session",              "HTTPS / Supabase SDK")
    Rel(api,  db,     "Reads + writes via service-role client",       "HTTPS / Supabase SDK")
    Rel(api,  rpc,    "Invokes RPCs for heavy aggregation",           "HTTPS / Supabase SDK")
    Rel(api,  storage,"Pre-signed avatar upload URLs",                "HTTPS / S3")

    Rel(cli,      db, "Wipe + re-import",                             "HTTPS / Supabase service-role")
    Rel(resetCli, db, "UPDATE color_bg='transparent'",                "HTTPS / Supabase service-role")

    Rel(sysadmin, appfolio, "Exports CSVs",         "Browser")
    Rel(sysadmin, asana,    "Exports Job Board",    "Browser")

    Rel(web, vercel, "Hosted on", "Build + deploy")

    UpdateLayoutConfig($c4ShapeInRow="3", $c4BoundaryInRow="1")
```

### ASCII fallback

```
   ┌───────────────┐  ┌───────────┐  ┌───────────┐
   │ Internal staff│  │ Investor  │  │ system admin │
   └───────┬───────┘  └─────┬─────┘  └─────┬─────┘
           │ HTTPS          │ HTTPS         │ shell
           ▼                ▼               ▼
   ┌───────────────────────────────┐   ┌─────────────────────────┐  ┌──────────────────────────┐
   │  Web app (Next.js 15 / React) │   │ CSV import CLI          │  │ Badge reset CLI          │
   │  • UI for staff + investors   │   │ scripts/csv-import.ts   │  │ scripts/reset-badge-     │
   │  • App Router pages           │   │ (tsx; auto-picks latest │  │  colors-to-transparent   │
   │  • Co-hosts API routes        │   │  CSVs/YYYY-MM-DD/)      │  │  .mjs (pure ESM)         │
   └──────────────┬────────────────┘   └────────────┬────────────┘  └────────────┬─────────────┘
                  │ same Next process               │ service-role               │ service-role
                  ▼                                 ▼                            ▼
       ┌──────────────────────────┐      ┌──────────────────────────────────────────────────┐
       │  API routes (app/api/*)  │      │                  Supabase Postgres               │
       │  • auth + perm gates     │      │  • projects, allocations, transactions, orgs,    │
       │  • REST CRUD             │─────▶│    users, statuses (schema in prisma/schema)     │
       │  • computed metrics      │  SQL │  • SQL functions (prisma/functions/*.sql):       │
       └──────┬───────────────────┘      │      get_projects_with_facets                    │
              │ JWT verify                │      get_distributions_with_facets               │
              ▼                            │      uuid7()                                     │
       ┌──────────────────────┐           └──────────────────────────────────────────────────┘
       │  Supabase Auth       │                              ▲
       │  (GoTrue; email+pw)  │                              │ S3 pre-signed URLs
       └──────────────────────┘                              ▼
                                                ┌────────────────────────┐
                                                │  Supabase Storage / S3 │
                                                │  (avatars; future docs)│
                                                └────────────────────────┘
```

## Containers

- **Web app (Next.js 16 / React 19)** — the only user-facing surface. App Router. Server components + client islands. Tailwind + next-themes. Redux Toolkit for session/user/permissions. The big shared UI primitive — `features/filtering-wrapper-multi-display` — powers tables, kanban, filters across dashboard, project board, investors, and reports.
- **API routes (same Next.js process)** — REST handlers under `app/api/*`. Every route declares guards through `defineRoute`: a verified Supabase session, then module permissions. Most routes use the Supabase service-role client (server-side only); a few admin routes (`/api/admin/csv-import`) are system admin-gated.
- **CSV import CLI (`scripts/csv-import.ts`)** — Node script (tsx) that mirrors `POST /api/admin/csv-import` (upload mode), running from the terminal without UI/login. Auto-picks the latest `CSVs/YYYY-MM-DD/` subfolder. **Destructive** — wipes transactions/allocations/projects/orgs/companies/title_companies/non-preserved users before re-import.
- **Badge reset CLI (`scripts/reset-badge-colors-to-transparent.mjs`)** — pure ESM Node script that bulk-sets `color_bg='transparent'` across companies, orgs, title_companies, project_statuses, projects.
- **Postgres** — managed by Supabase. Schema in `prisma/schema.prisma` (the canonical Prisma model) and `prisma/migrations/`. Most app code accesses the DB via the Supabase JS client; `lib/prisma.ts` is available for direct Prisma queries but rarely used.
- **SQL functions** — `prisma/functions/*.sql`. Heavy aggregations live here:
  - `get_projects_with_facets` — paginated, filterable, faceted project list with global search, sort, embedded `project_status`, `lender_org`, `realtor_org`, `contractor_org`.
  - `get_distributions_with_facets` — paginated distributions report; runs the per-allocation distribution math at query time.
  - `uuid7` — `uuid7()` generator used as default for most PKs.
  - These functions are **not auto-deployed** by `prisma generate`. Run `npm run db:functions` when they change — see [`runbooks/sql-functions.md`](../../runbooks/sql-functions.md).
- **Auth service (Supabase Auth / GoTrue)** — email/password identity. JWT issued on sign-in; middleware refreshes session cookies. Service-role key is used only server-side for admin operations.
- **Object storage (Supabase Storage)** — currently only user avatars. The S3-compatible endpoint is wired in `lib/s3.ts`. Built for future document storage.

## Notable flows

- **Login & session restore.** Browser → `POST /api/auth/login` → Supabase Auth (`signInWithPassword`) → load `users` + `org_members` + `roles` + `role_module_permissions` → merge OR-of-roles into a `permissions` map keyed by `app_modules.key`. Redux `userSlice` holds everything. On page reload, `SessionRestorer` calls `GET /api/users/me` to repopulate Redux from the Supabase session cookie.
- **Project Board fetch.** Browser → `GET /api/projects/with-facets?…` → Supabase RPC `get_projects_with_facets` (single round trip; SQL does all aggregation, faceting, search, sort) → response shaped with embedded relations → table or kanban view renders.
- **Distribution math.** API route loads allocations + their transactions → `mapAllocationsVariables` → per allocation: `computeAllocationDistribution` in `lib/monthly-distributions.ts` reads `interest_rate_percentage`, `allocation_amount`, dates, transactions (`amount`, `covered_amount`) → returns `paidToDate` / `amountDue` / `accruedInterest`. See [allocations.md](../allocations.md) and [monthly-distribution.md](../monthly-distribution.md) for the deep dive.
- **CSV import (CLI).** `npm run csv:import` → loads CSVs from `CSVs/YYYY-MM-DD/` (auto-picks latest) → `wipeDatabaseForCsvImport(supabase)` → `ingestCsvBundle(supabase, bundle)` → prints stats + warnings.

## What's next

- **Components (C4 L3)** — `c4/03-components-<container>.md` per-container drill-down. None drawn yet; add one when a single container gets architecturally interesting (e.g. the `filtering-wrapper-multi-display` UI primitive).
- **[Decisions](../../decisions/README.md)** — why Supabase + Prisma both, why org-based auth, why per-allocation math instead of stored aggregates.

## Maintenance

- **When to update:** any container added, removed, or protocol/responsibility changes. E.g. if we introduce a separate background worker for monthly cron processing, draw it.
