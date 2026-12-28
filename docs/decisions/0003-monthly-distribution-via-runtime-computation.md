# ADR-0003: Distribution numbers via runtime computation

- **Status:** accepted
- **Date:** 2026-06-22
- **Supersedes:** —
- **Superseded by:** —

## Context

Each investor allocation has several derived numbers that the UI surfaces constantly:

- `paid_to_date` — what the investor has effectively been paid (sum of manual transactions + modeled automatic monthly payments)
- `amount_due` — what's owed right now
- `accrued_interest` — simple-interest accrual to date, net of payments
- `current_investment` — principal + accrued
- `months` — per-month breakdown for the timeline UI

Two options to produce these:

1. **Persist them** as columns on `allocations`, updated by triggers or app code on every transaction insert / date change.
2. **Compute them at query time** from the persisted inputs (principal, rate, dates, payment_term, transactions).

The math is non-trivial. Three payment terms (`monthly`, `annually`, `at maturity`) have meaningfully different logic. Monthly carries an "advance pool" — manual payments made mid-period absorb subsequent accruals month by month (see [monthly-distribution.md](../architecture/monthly-distribution.md)).

When the math changes (and it has, multiple times), persisted columns would need to be backfilled. Inconsistent rows would silently linger.

## Decision

**Compute all derived distribution numbers at API query time.** Persist only the inputs (principal, rate, dates, payment terms, transactions). No `distributed_to_date`, `paid_to_date`, `amount_due`, `accrued_interest` columns on `allocations`.

One canonical entry point: **`computeAllocationDistribution`** in `lib/monthly-distributions.ts`, called via **`mapAllocationsVariables`** in `app/api/allocations/route.ts`. Every list / get / create response runs through this transformer before serializing.

The TypeScript `Allocation` type (`lib/types.ts`) documents the derived fields so the client can rely on them being present.

Reports that need the same numbers (Monthly Distributions, Note Expirations) go through equivalent PL/pgSQL in `prisma/functions/get-distributions-with-facets.sql`. Both implementations must agree — if you change one, change the other.

## Consequences

**Positive**

- **One source of truth for the math.** Bug fixes go in one place and apply everywhere.
- **No backfills.** Changing the math is a code deploy, not a data migration.
- **Time-travel is free.** Pass `asOf` to `computeAllocationDistribution` and you get "what would the numbers have looked like on date X". Useful for audits.
- **Schema stays simple.** Fewer columns to keep consistent across migrations.
- **Tests can target the engine directly** without seeding stored aggregates.

**Negative**

- **Compute cost on every request.** Negligible at current scale (~100 allocations); becomes a problem at ~10k+. Caching can be added at the API layer if it ever bites.
- **Duplicated logic between TS and SQL.** `lib/monthly-distributions.ts` and `prisma/functions/get-distributions-with-facets.sql` implement the same algorithm. Drift is a real risk — flagged whenever either changes. The carry-forward design ([monthly-distribution.md](../architecture/monthly-distribution.md)) deliberately *simplified* the SQL side to reduce this surface area.
- **No "snapshot of what we paid you on date X"** in the database. If we ever need to produce audited financial statements, we'd need either an event log (transactions already serve this) or a `paid_to_date_snapshot` table.

**Neutral**

- The SQL `get_distributions_with_facets` function is large and hand-tuned. It's part of the deploy story (see [`runbooks/sql-functions.md`](../runbooks/sql-functions.md)).
- The engine assumes simple interest and UTC date boundaries. Different products (compounding, business-day calendars) would need a new code path, not a config flag.

## Alternatives considered

- **Persisted columns + triggers.** Database triggers maintain `paid_to_date` etc. on every transaction insert. Rejected — adds DB complexity, harder to test, and changing the math requires schema migration + backfill.
- **Persisted columns + app-code maintenance.** Same persistence, app code does the updates. Same problems as triggers, plus race conditions across concurrent writes.
- **Materialized views refreshed on a schedule.** Cleaner than triggers; still requires backfill on math changes and adds operational toil (refresh failures).
- **Compute on the client.** Rejected — would need to ship the engine to the browser, and reports / dashboards that aggregate across many allocations can't reasonably do client-side compute.

## Links

- [Allocations architecture](../architecture/allocations.md)
- [Monthly distribution: carry-forward](../architecture/monthly-distribution.md)
- Affects: `lib/monthly-distributions.ts`, `lib/calculations.ts`, `app/api/allocations/**`, `prisma/functions/get-distributions-with-facets.sql`
