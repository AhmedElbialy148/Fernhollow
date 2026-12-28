# Allocations & the distribution engine

How investor positions flow from the database through the API to the UI, and where every number on screen comes from. This is the **single source of truth** for the financial math.

> **Sibling docs:** [`authorization.md`](authorization.md) for who can see what; [`monthly-distribution.md`](monthly-distribution.md) for the carry-forward math. ADR: [0003-monthly-distribution-via-runtime-computation](../decisions/0003-monthly-distribution-via-runtime-computation.md).

## What an allocation is

An **allocation** (`prisma/schema.prisma → model Allocation`) is one investor's position in one project. Persisted fields:

- `allocation_amount` — principal (the dollars committed)
- `interest_rate_percentage` — interest rate, in the period set by `investment_type` (see `lib/interest-basis.ts`)
- `investment_method` — e.g. compounded vs. straight-monthly interest
- `payment_term` — `monthly` | `annually` | `at maturity` (drives different math branches)
- `profit_split_percentage` — share of project upside, when applicable
- `investment_date` — when the position starts accruing
- `note_maturity_date` — optional end date
- `inactive_date`, `status` — inactivation
- FKs: `project_id`, `investor_org_id`, `created_by_user_id`, optional `company_id`
- Related: `transactions[]` — money movements tied to this allocation

What is **not** stored: `distributed_to_date`, `accrued_interest`, `amount_due`, `current_investment`. These are **computed at query time** from the persisted fields + transactions. See [ADR-0003](../decisions/0003-monthly-distribution-via-runtime-computation.md).

## End-to-end flow

```
┌────────────────────────────────────────────────────────────────┐
│  features/portfolio-investors/index.tsx                        │
│  ─────────────────────────────────────                          │
│  • loads investor orgs:   useOrgs().getAll({ org_type: 'investor' }) │
│  • on row click:          useAllocations().getAll({ investorOrgIds }) │
│  • passes `allocations` to:                                    │
│    – InvestorSliderDetailsContainer (summary)                  │
│    – InvestorAllocationsExtended (per-allocation panel)        │
│    – buildInvestorJourney (timeline)                           │
└──────────────────────────┬─────────────────────────────────────┘
                           │
                           ▼
┌────────────────────────────────────────────────────────────────┐
│  hooks/useAllocations.ts                                        │
│  ───────────────────────                                         │
│  GET /api/allocations?investorOrgIds=…&limit=…                 │
└──────────────────────────┬─────────────────────────────────────┘
                           │
                           ▼
┌────────────────────────────────────────────────────────────────┐
│  app/api/allocations/route.ts                                   │
│  ───────────────────────────                                     │
│  • requireAuth → 401 if unauthenticated                        │
│  • internal user: list all (optional investorOrgIds filter)    │
│  • non-internal:   restrict investor_org_id IN user.orgs        │
│  • SELECT allocations + investor_org + project (+ company)     │
│      + created_by + transactions                                │
│  • shape every row through mapAllocationsVariables             │
└──────────────────────────┬─────────────────────────────────────┘
                           │
                           ▼
┌────────────────────────────────────────────────────────────────┐
│  mapAllocationsVariables (in route.ts)                          │
│  ────────────────────────                                        │
│  for each row:                                                  │
│    1. allocationRowToDistributionInput(row)                    │
│         → AllocationForDistribution (amounts, dates,           │
│           payment_term, transactions with type/amount/dates)   │
│    2. computeAllocationDistribution(input, asOf=todayUTC())    │
│         → { paidToDate, amountDue, accruedInterest,            │
│             toBeCovered, months[] }                             │
│    3. merge derived fields onto row:                            │
│         distributed_to_date   = paidToDate                      │
│         accrued_interest_gross= accruedInterest                 │
│         accrued_interest      = max(0, accrued - paidToDate)    │
│         amount_due            = amountDue                       │
│         current_investment    = allocation_amount + accrued_interest │
│         months                = monthly breakdown               │
│         days_left             = days(today → note_maturity)    │
└──────────────────────────┬─────────────────────────────────────┘
                           │
                           ▼
                       JSON to client
```

## API surface

**Files:** `app/api/allocations/route.ts`, `app/api/allocations/[id]/route.ts`, plus `bulk`, `facets`, `distributions`.

| Route | Method | Purpose |
|-------|--------|---------|
| `/api/allocations` | GET | List, paginated, filterable by `investorOrgIds` / `projectIds`. |
| `/api/allocations` | POST | Create one or many (`body` may be an object or an array). |
| `/api/allocations/[id]` | GET | Single allocation with all derived fields. |
| `/api/allocations/[id]` | PUT | Update. |
| `/api/allocations/bulk` | POST | Bulk create. |
| `/api/allocations/distributions` | GET | Distribution-shaped output for the Monthly Distributions report (uses `get_distributions_with_facets` RPC). |

**Auth & visibility** (see [authorization.md](authorization.md)):
- Internal users: full list, optional filter.
- Non-internal: query restricted to `investor_org_id IN <user's org IDs>`.

**Response shape:** every list/get/create response runs through `mapAllocationsVariables` so the derived fields are always present. The TypeScript `Allocation` type (`lib/types.ts`) reflects this — `distributed_to_date`, `accrued_interest`, `amount_due`, `current_investment`, `months`, `days_left` are typed but documented as computed.

## The engine: `lib/monthly-distributions.ts`

**Purpose.** Compute simple interest on the allocation principal for the life of the note, with UTC date boundaries. Reconcile **manual** payments (advances) against modeled **automatic** monthly settlements.

### Transaction event date

For each transaction: `transfer_date ?? from_date ?? created_at`, parsed with `parseUTCDate` (`lib/utils.ts`). Transactions with `type === 'automatic'` are **ignored** by the manual/advance logic — they only appear in the per-month breakdown.

### Validation & effective end

`validateAllocationCore` returns an empty distribution if `investment_date` is missing, `allocation_amount <= 0`, or the rate is invalid.

Otherwise:

- `effEnd = getEffectiveEndDateUTC(note_maturity_date, inactive_date, status, asOf)` — earliest of `asOf` (today UTC), `note_maturity_date`, or `inactive_date` when status is inactive.
- `accruedInterest = (rate/100) × principal × (days / 365)` using `getDaysBetweenUTC(invDate, effEnd)`.

### Branching on `payment_term`

| `payment_term` | Behavior |
|----------------|----------|
| **`at maturity`** | If `asOf ≥ maturity`: `paidToDate = accruedInterest`, `amountDue = 0`. Otherwise: `paidToDate = sum(manuals)`, `amountDue = max(0, accrued - manuals)`. `months` is empty. |
| **`annually`** | Accrual paid through the last calendar year-end (clamped to `effEnd`), plus all manuals; remainder is `amountDue`. `months` is empty. |
| **`monthly`** | Full month walk — see below. |
| anything else | Fallback: `months` empty, `paidToDate = sum(manuals)`, `amountDue = max(0, accrued - manuals)`. |

### Monthly walk (`runMonthlyWalk`)

For each UTC calendar month from `investment_date` forward, until past `asOf`:

1. **Accrual period:** clamp to `[max(month start, invDate), min(month end or asOf, effEnd)]`. Closed months extend to the first day of the next month (or `effEnd`) so adjacent months don't drop a day at boundaries.
2. **`manualInMonth`** = sum of manual transactions whose event date falls in that month.
3. **Advance pool:** `toBeCoveredAfterManuals = toBeCovered + manualInMonth`.
4. **Absorb:** `absorbed = min(toBeCoveredAfterManuals, monthAccrual)`. Carry forward `toBeCovered = toBeCoveredAfterManuals - absorbed`.
5. **`virtualAutoPayment = monthAccrual - absorbed`** — credited as if the system paid the investor on the first of the next month.
6. **`paidToDate = sum(manuals all-time) + virtualAutoTotal`**.

**Open (current) month:**
- `virtualAutoPayment = 0` — automatic payment for the *incomplete* month is **not** booked until the month closes (it gets booked on the first day of the next month — see [monthly-distribution.md](monthly-distribution.md)).
- `amountDue = max(0, monthAccrual - toBeCoveredAfterManuals)`.

The returned `months` array carries a `MonthBreakdown` per month: `label` (`YYYY-MM`), period bounds, days, accrual, manual totals, advance columns, `virtualAutoPayment`, `cumulativePaid`, `isCurrent`, and `amountDue` for the open row.

## How the UI uses `months`

**`buildInvestorJourney`** in `features/portfolio-investors/index.tsx` walks `allocation.months` and emits timeline events:

- **Interest Accrued** when `m.accrual > 0`. Display date: `m.periodEnd`.
- **Automatic Distribution** when `!m.isCurrent && m.virtualAutoPayment > 0`. Display date: first day of the *following* calendar month (matches "auto posts next month").
- **Manual Distribution** entries come from `allocation.transactions` where `type !== 'automatic'`.

## Common gotchas

1. **There is one entry point.** Always call `computeAllocationDistribution` / `allocationRowToDistributionInput`. Don't reinvent the math in API routes or UI components — even if it "looks simple".
2. **Manual vs automatic transactions.** Only non-`automatic` types with positive amounts and resolvable event dates feed the advance pool. Automatic transactions are markers for the UI, not inputs to the math.
3. **The current month is special.** `virtualAutoPayment` is **zero** for the current month — it's only booked on the first of the next month. `amountDue` is the open-month accrual minus the advance pool.
4. **Effective end date.** Always use `getEffectiveEndDateUTC`. It encapsulates the (maturity, inactive, asOf) min logic that's easy to get wrong piecemeal.
5. **API contract.** Anything the client calls (`/api/allocations`, list / get / create) must run through `mapAllocationsVariables` before serializing. The client's `Allocation` TS type assumes the derived fields are present.

## Files

| File | Role |
|------|------|
| `lib/monthly-distributions.ts` | The engine — `computeAllocationDistribution`, `runMonthlyWalk`, validation, advance-pool logic |
| `lib/calculations.ts` | Lower-level helpers: `accrualForPeriodUTC`, `computeNetEquity`, etc. |
| `lib/utils.ts` | `parseUTCDate`, `todayUTC`, `getDaysBetweenUTC`, `getEffectiveEndDateUTC` |
| `app/api/allocations/route.ts` | API + `mapAllocationsVariables` |
| `app/api/allocations/[id]/route.ts` | Single-allocation handlers; imports `mapAllocationsVariables` from `route.ts` |
| `app/api/allocations/distributions/route.ts` | Distributions report; uses `get_distributions_with_facets` RPC |
| `prisma/functions/get-distributions-with-facets.sql` | SQL function that produces distribution rows for the report |
| `lib/types.ts` | `Allocation`, `Transaction`, derived-field documentation |
| `features/portfolio-investors/index.tsx` | `buildInvestorJourney` — timeline from `months[]` |

## See also

- [ADR-0003: Distribution numbers via runtime computation](../decisions/0003-monthly-distribution-via-runtime-computation.md)
- [Monthly distribution: carry-forward design](monthly-distribution.md) — the `covered_amount` approach for advance absorption
