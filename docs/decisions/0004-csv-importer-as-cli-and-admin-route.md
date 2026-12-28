# ADR-0004: CSV importer as both admin API route and CLI

- **Status:** accepted
- **Date:** 2026-06-22
- **Supersedes:** —
- **Superseded by:** —

## Context

Fernhollow periodically receives snapshot CSV exports from AppFolio (positions, contacts, distributions, etc.) and Asana (the Job Board). Onboarding a new dataset means:

- **Wiping** the existing dev/staging DB of transactions, allocations, projects, statuses, companies, title companies, and non-preserved orgs/users.
- **Re-importing** in dependency order: Job Board → Investing Entities → Active Investments → Positions → Contacts.

The original implementation lived under `POST /api/admin/csv-import` and exposed a UI at `/system-admin` with two tabs: "Use repo CSV files" (read from `CSVs/`) and "Upload CSVs" (multipart). It worked but required a browser session with the right system admin email.

Operators wanted to script imports — e.g. import a fresh snapshot as part of a sandbox reset, without clicking around. The system admin email gate is hardcoded; passing through a UI to satisfy it is friction without benefit.

## Decision

Keep the API route. **Additionally**, expose the same logic via a CLI: `scripts/csv-import.ts`, runnable as `npm run csv:import`.

Architecture:

- **Library** (`lib/csv-import/`) — `ingestCsvBundle`, `wipeDatabaseForCsvImport`, the parsers, the address-matcher. Takes a `SupabaseClient` as a parameter (does not construct one).
- **Snapshot resolution** (`lib/csv-import/locate.ts`) — `resolveCsvSnapshotDir` / `findCsvFiles` / `loadCsvBundle`, shared by both entry points. Newest `CSVs/YYYY-MM-DD/` wins, filenames match by prefix, and `CSVs/` root is the fallback for the older flat layout.
- **API route** (`app/api/admin/csv-import/route.ts`) — system admin-gated. Reads CSVs from form data or via `locate.ts`, constructs a service-role Supabase client via `createAdminClient` (which uses `next/headers`), calls the library.
- **CLI** (`scripts/csv-import.ts`) — runs via `tsx`. Loads `.env`, constructs a service-role Supabase client directly via `@supabase/supabase-js` (no `next/headers`), reads CSVs from disk, calls the same library. `--dir` overrides the resolved folder; `--dry-run` reports what the import would do (via `lib/csv-import/analyze.ts`) without connecting to a database.

To make the library work from both contexts, `createUserWithOrgMembership` in `lib/utils-server.ts` was refactored to accept an **optional admin client** parameter. The API route omits it (default — the cookie-aware client); the CLI injects one. `lib/csv-import/ingest.ts` plumbs the parameter through.

CSV file naming is **prefix-based**, not exact: `Investing_Entities*.csv`, `Active_Investments*.csv`, etc. Date suffixes are ignored.

## Consequences

**Positive**

- **One library, two entry points.** API and CLI share `wipeDatabaseForCsvImport` and `ingestCsvBundle`. Changes apply to both.
- **Scriptable.** Sandbox resets, automation, and integration tests can call the CLI directly.
- **No browser dependency** for ops-style work.
- **`createUserWithOrgMembership` is now testable** outside Next.js — useful for future unit tests.

**Negative**

- **Two auth surfaces.** The API route is gated by `isSystemAdminEmail`; the CLI is gated by **whoever has the service-role key in their `.env`**. The CLI bypasses the email allowlist by design — anyone who can run it can wipe the DB. Mitigation: the service-role key is in 1Password, not checked in.
- **Two code paths to keep in sync.** The API route + CLI must both construct the admin client correctly and pass it through. Easy to forget the second `createAdminClient` call inside `createUserWithOrgMembership` (we already missed it once — see commit history). Documented in [`guides/csv-import.md`](../guides/csv-import.md). File resolution *was* a second instance of this — the route read hardcoded dated filenames from `CSVs/` root while the CLI scanned dated subfolders, so the route's bundled mode broke silently when the folder convention changed. Both now share `locate.ts`.
- **`tsx` dependency.** Required for the TS-based CLI. Was already referenced by `db:seed` but not actually installed; this ADR formalised it.
- **There is a single system admin**, named by `NEXT_PUBLIC_SYSTEM_ADMIN_EMAIL`. Supporting several means making it a real permission.

**Neutral**

- The CLI script's auto-detect (latest `CSVs/YYYY-MM-DD/`) is convenient but means an accidental stale folder will be picked if dates conflict. The `--dir` flag is the override.
- `CSVs/2026-*/` is gitignored — customer-data snapshots never land in the repo.

## Alternatives considered

- **CLI only, no API route.** Cleaner one-implementation story, but the API route is convenient for non-technical operators who don't want to set up a local dev environment. Kept.
- **API route only.** The status quo before this ADR. Rejected — no way to script.
- **A dedicated server (long-running job runner).** Overkill for a once-per-snapshot import. Revisit if we ever need incremental sync or streaming.
- **Use Supabase Edge Functions** for the wipe + import. Tempting (runs close to the DB), but Edge Functions can't easily depend on `lib/` code shared with the Next.js app. Stuck with co-located code for now.

## Links

- [`guides/csv-import.md`](../guides/csv-import.md) — how to use it
- [`references/csv-to-db-mapping.md`](../references/csv-to-db-mapping.md) — column-by-column source → destination
- Affects: `lib/csv-import/**`, `app/api/admin/csv-import/route.ts`, `scripts/csv-import.ts`, `lib/utils-server.ts`, `package.json`
