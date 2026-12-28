# Architecture — System Context (C4 Level 1)

Fernhollow is an internal web application for **real estate investment operations**: tracking property projects, private-investor allocations, the interest/distribution math that comes off them, and the admin master data that drives every screen.

```mermaid
C4Context
    title System Context — Fernhollow

    Person(internal,    "Internal staff",     "Run the portfolio: project managers, ops, accountants, leadership.")
    Person(investor,    "Investor",           "Private investor with allocations in one or more projects.")
    Person(sysadmin,    "system admin",          "Platform admin with DB-level access; runs CSV imports and badge resets.")

    System(fernhollow, "Fernhollow", "Portfolio management + investor distribution math. Web UI + REST API + Postgres.")

    System_Ext(supabase,    "Supabase",            "Postgres + Auth + Storage (managed).")
    System_Ext(s3,          "Object storage",      "User avatars, file uploads (via Supabase S3-compatible endpoint).")
    System_Ext(appfolio,    "AppFolio",            "External property-management system; CSV exports feed the importer.")
    System_Ext(asana,       "Asana",               "External task tracker; the Job Board CSV is an Asana export.")
    System_Ext(quickbooks,  "QuickBooks",          "External accounting (link-out only today).")
    System_Ext(buildertrend,"Buildertrend",        "External construction-management (link-out only today).")
    System_Ext(vercel,      "Vercel",              "Hosts the Next.js app.")

    Rel(internal, fernhollow, "Manage projects, run reports, edit master data", "HTTPS / web")
    Rel(investor, fernhollow, "View own positions, distributions, statements",  "HTTPS / web")
    Rel(sysadmin, fernhollow, "CSV imports, badge resets, schema migrations",   "HTTPS / SSH / CLI")

    Rel(fernhollow, supabase,  "Auth + Postgres queries + Storage",  "HTTPS / SQL")
    Rel(fernhollow, s3,        "Reads / writes user avatars",         "HTTPS / S3")
    Rel(fernhollow, vercel,    "Hosted on",                           "Build + deploy")

    Rel(sysadmin, appfolio,    "Exports CSVs from",  "Browser")
    Rel(sysadmin, asana,       "Exports Job Board",  "Browser")
    Rel(sysadmin, fernhollow,      "Uploads CSVs to importer", "CLI / HTTPS")

    Rel(internal, appfolio,     "Link out",   "Browser")
    Rel(internal, quickbooks,   "Link out",   "Browser")
    Rel(internal, buildertrend, "Link out",   "Browser")

    UpdateLayoutConfig($c4ShapeInRow="3", $c4BoundaryInRow="1")
```

### ASCII fallback

For environments that don't render Mermaid (terminal, plain-text diff, some markdown viewers):

```
                ┌──────────────────────┐    ┌────────────────────┐    ┌───────────────────┐
                │  Internal staff      │    │  Investor          │    │  system admin        │
                │  (PM/ops/leadership) │    │  (private LP)      │    │  (admin@misol…)   │
                └──────────┬───────────┘    └─────────┬──────────┘    └────────┬──────────┘
                           │ HTTPS / web              │ HTTPS / web            │ CLI / HTTPS
                           ▼                          ▼                         ▼
                ┌────────────────────────────────────────────────────────────────────────┐
                │                              FERNHOLLOW                                   │
                │   Portfolio management + investor distribution math (web + REST + DB) │
                └─┬──────────────────┬─────────────────────┬───────────────────┬────────┘
                  │ SQL + Auth       │ S3                  │ Build + deploy    │ link-out
                  ▼                  ▼                     ▼                   ▼
            ┌──────────┐    ┌────────────────┐     ┌────────────┐     ┌──────────────────┐
            │ Supabase │    │ Object storage │     │   Vercel   │     │ AppFolio / Asana │
            │  (PG +   │    │  (avatars,     │     │  (hosting) │     │  QuickBooks /    │
            │   Auth)  │    │   future docs) │     │            │     │  Buildertrend    │
            └──────────┘    └────────────────┘     └────────────┘     └──────────────────┘
                                                                           ▲
                                                                           │ Browser export
                                                                  ┌────────┴────────┐
                                                                  │   system admin     │
                                                                  │ pulls CSVs from │
                                                                  └─────────────────┘
```

## Persons

- **Internal staff** — Fernhollow employees managing the portfolio. Day-to-day users of the dashboard, project board, investor views, and financial reports. Permissions vary by role.
- **Investor** — Private investor with one or more allocations. Sees only their own positions and distribution history. Limited dashboard variant.
- **system admin** — Platform admin (one configured email). Runs destructive operations: CSV imports, badge resets, database migrations. Gated by email allowlist (`isSystemAdminEmail`).

## External systems

- **Supabase** — managed Postgres + Auth + Storage. Source of truth for everything the app reads or writes. Includes RPC functions (`get_projects_with_facets`, `get_distributions_with_facets`) that do heavy lifting in SQL.
- **Object storage** — S3-compatible (Supabase Storage). Currently only user avatars; built for future doc storage.
- **AppFolio** — external property-management system. Investors, positions, contacts, distributions are exported from here as CSVs.
- **Asana** — task tracking. The "Job Board" CSV is an Asana board export; rows become Fernhollow projects.
- **QuickBooks** / **Buildertrend** — link-out only today (sidebar deep links). No data integration.
- **Vercel** — hosting platform for the Next.js app.

## What's next

- **[Containers (C4 L2)](02-containers.md)** — zoom into what's inside Fernhollow.

## Maintenance

- **When to update:** any time a new external SaaS is integrated (or removed), or a new persona appears (e.g. a read-only "auditor" role).
