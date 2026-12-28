# ADR-0001: Supabase + Prisma dual stack

- **Status:** accepted
- **Date:** 2026-06-22
- **Supersedes:** —
- **Superseded by:** —

## Context

Fernhollow needs a Postgres database, an auth provider, and a way to keep the schema source-controlled. The team is small (one to two engineers + AI assistance) and wants to ship product features, not run database infrastructure.

Two questions had to be answered together:

1. **Where does Postgres run?** Self-hosted (RDS / Cloud SQL / Fly Postgres) vs. managed (Supabase, Neon, PlanetScale).
2. **What's the application's data access layer?** Direct PG client, Prisma ORM, Supabase JS client, or some combination.

Constraints:

- **Auth needs to be solved.** Building a password / session / reset flow from scratch is not core to the product.
- **Schema must live in the repo.** Drift between prod DB and code is a recurring source of bugs.
- **RLS is desirable but not blocking for v1.** App-layer checks are sufficient if RLS isn't ready.

## Decision

Use **Supabase** for hosting (Postgres + Auth + Storage), and use **Prisma** *only* for schema and migrations. Application code accesses the DB primarily through the **Supabase JS client** (server-side, with the service-role key in API routes).

Specifically:

- **`prisma/schema.prisma`** is the canonical schema. `npm run db:generate` generates the client; `npm run db:migrate` produces migrations under `prisma/migrations/`.
- **`lib/prisma.ts`** exports a Prisma client. It is rarely used at runtime — present for ad-hoc scripts or where ORM semantics are clearly easier than raw queries.
- **`lib/supabase/server.ts`** exports `createClient()` (cookie-aware, for user-scoped reads) and `createAdminClient()` (service-role, for trusted writes). Every API route uses one of these.
- **Heavy aggregations live in PL/pgSQL** under `prisma/functions/*.sql` — `get_projects_with_facets`, `get_distributions_with_facets`, etc. These are deployed manually against Supabase (not by Prisma).
- **RLS is not enabled today.** Authorization is enforced in API-route code (see [ADR-0002](0002-org-based-multi-tenant-authorization.md)). RLS is a future hardening step.

## Consequences

**Positive**

- Auth, magic links, password reset, JWT sessions, email confirmations — all from Supabase. No bespoke code.
- Prisma keeps schema source-controlled and reviewable. Migrations are explicit files in `prisma/migrations/`.
- Supabase JS client is ergonomic for typical read/write patterns and integrates with their Auth context.
- Heavy SQL stays in SQL — `get_projects_with_facets` does pagination, faceting, search, and join shaping in a single round trip.

**Negative**

- **Two clients to know:** Prisma client vs. Supabase JS client. New engineers need to learn which to use when (most of the time: Supabase).
- **Schema in two places:** Prisma schema **and** the SQL functions under `prisma/functions/`. Adding a column means changing both; missing one is a common bug. Mitigated by [`runbooks/sql-functions.md`](../runbooks/sql-functions.md).
- **Service-role key in app code** — every API route effectively runs with full DB access. Auth correctness becomes a code-review concern, not a database guarantee.
- **No RLS** ⇒ a missed permission check in an API route can leak data across orgs. This is the highest-priority class of bug to catch in review.

**Neutral**

- Vendor lock-in on Supabase is moderate — the Auth integration is the stickiest part. Migrating to self-hosted Postgres + a different auth provider is conceivable but not trivial.
- Prisma is a soft dependency at runtime — could be replaced by Kysely or just schema-as-SQL if Prisma stops fitting.

## Alternatives considered

- **Prisma as the runtime client (no Supabase JS).** Cleaner mental model, but the Supabase Auth integration becomes harder; using Supabase JS for auth and Prisma for everything else means two connection pools. Rejected.
- **Direct `pg` / Kysely / Drizzle.** Lighter, more explicit. Loses Supabase Auth integration and forces us to maintain our own session/refresh flow. Rejected for v1; reconsider if we ever migrate away from Supabase.
- **Self-hosted Postgres (RDS / Fly).** Cheaper at scale, more control, but adds an ops surface (backups, replication, upgrades) that a small team can't sustain right now. Defer until traffic justifies.
- **Full RLS from day 1.** Strongly considered. Deferred because the org/role/permission model was still evolving and writing RLS policies against a moving schema is wasteful. Re-evaluate once the auth model is stable (currently is — see [ADR-0002](0002-org-based-multi-tenant-authorization.md)).

## Links

- [ADR-0002: Org-based multi-tenant authorization](0002-org-based-multi-tenant-authorization.md)
- [`runbooks/sql-functions.md`](../runbooks/sql-functions.md) — manual SQL deploy steps
- Affects: every file under `lib/supabase/`, `lib/prisma.ts`, `prisma/`, `app/api/`
