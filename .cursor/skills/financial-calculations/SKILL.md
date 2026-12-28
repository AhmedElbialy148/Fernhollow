---
name: financial-calculations
description: >-
  Documents the financial calculation model: accrued interest, current investment,
  equity, leverage, distributions, and the month-to-month distribution engine.
  Explains why transactions only store manual payments, how automatic monthly
  payouts work, and how advance payments are absorbed. Use when working on
  calculations, distributions, allocations, investor metrics, project equity,
  leverage, dashboard summary, or the distributions report.
---

# Financial Calculations

## Core Concepts

### Allocation

An investor note with: `allocation_amount` (principal), `interest_rate_percentage`, `investment_date`, `payment_term` ("monthly" | "annually" | "at maturity"), `note_maturity_date`, `status` ("active" | "inactive"), `inactive_date`.

### Transactions Table

**Only stores manual / advance payments** — money paid to the investor outside the automatic cycle (e.g. early distributions, advance payments). Automatic monthly payouts are **not** rows in `transactions`.

### Why the Month-to-Month Engine Exists

For **monthly-term** allocations, the investor automatically receives each month's accrued interest at the start of the following month (handled by the client's external system). These automatic payouts are **not** recorded in `transactions`. A simple `gross_accrued − SUM(transactions)` would under-count distributions, inflating investor current value and deflating equity.

The `computeAllocationDistribution` engine in `lib/monthly-distributions.ts` walks month by month from `investment_date` to today, computing each period's accrual, marking completed months as paid (implicit automatic payouts), and absorbing any manual advance payments (from `transactions`) against future accruals.

## Formulas

### Accrued Interest (gross, from investment start)

```
gross_accrued = (rate / 100) × principal × (days_since_investment / 365)
```

Implemented in `lib/calculations.ts` → `getAccruedInterest`, `accrualForPeriod`.

### Distributed To Date (paid to investor)

```
paid_to_date = automatic_monthly_payouts + manual_transactions
```

Computed by `computeAllocationDistribution` → `dist.paidToDate`. Cannot be derived from `SUM(transactions)` alone because automatic payouts are not stored.

### Net Accrued (unpaid interest remaining)

```
net_accrued = max(0, gross_accrued − paid_to_date)
```

This is the `accrued_interest` (or `accruedRemaining`) field returned by the allocations API.

### Current Investment (per allocation)

```
current_investment = principal + net_accrued
```

Represents the investor's total outstanding position. Used in `dashboardInvestorPositionFromAllocations` and the allocations API.

**Note:** The allocations API (`app/api/allocations/route.ts`) also exposes a legacy `current_investment` field that uses **gross** accrued (`principal + gross_accrued`). The dashboard and project board use the **net** version.

### Investor Current Value (per project)

```
investor_current_value = Σ current_investment across all allocations for this project
```

### Equity (per project)

```
equity = ARV − mortgage − investor_current_value
```

### Leverage % (per project)

```
leverage_pct = (mortgage + investor_current_value) / ARV   (when ARV > 0)
```

### Portfolio Net Equity (dashboard)

```
net_equity = Σ ARV − Σ mortgages − Σ investor_current_value
```

Where sums are across all projects. Implemented in `computeNetEquity`.

### Weighted Leverage % (dashboard)

```
weighted_leverage = ((Σ mortgages + Σ investor_current_value) / Σ ARV) × 100
```

Implemented in `computeWeightedLeveragePercent`.

## Month-to-Month Distribution Engine

### Location

`lib/monthly-distributions.ts` → `computeAllocationDistribution`

### How It Works

1. **Input**: allocation fields + manual transactions from `transactions` table.
2. **Walks each calendar month** from `investment_date` to today (or `inactive_date` / `note_maturity_date`).
3. **Per completed month** (monthly payment term):
   - Computes simple interest accrual for that period.
   - Marks the month as **paid** (automatic payout, not stored in DB).
   - If a manual transaction (advance) exists in or before this month, its amount **absorbs** future accruals — reducing what the next automatic payout covers.
4. **Current (incomplete) month**: automatic payment is zero (booked on the first of the following month). Only manual transactions count as paid in-month.
5. **At maturity / annually**: no automatic monthly payouts; only manual transactions reduce the outstanding balance.

### Outputs

- `paidToDate`: total distributed (automatic + manual).
- `accruedInterest`: gross accrued from investment start.
- `amountDue`: remaining obligation for the current open month.
- `toBeCovered`: advance dollars not yet offset.
- `months[]`: per-month breakdown for the distributions report.

### Manual Transactions (Advances)

When an investor receives money in advance (recorded in `transactions`), the engine treats it as a credit against **future** month accruals. Each subsequent month's accrual first absorbs outstanding advance dollars before counting as an additional automatic payment. This prevents negative `amountDue` after period resets.

## Key Files

| File | Purpose |
|------|---------|
| `lib/calculations.ts` | Reusable formulas: accrual, net equity, leverage, project board metrics |
| `lib/monthly-distributions.ts` | Month-by-month distribution engine (`computeAllocationDistribution`) |
| `lib/project-board-enrichment.ts` | Loads allocations + transactions, enriches project rows with correct metrics |
| `app/api/dashboard/route.ts` | Dashboard summary: uses `calculations.ts` helpers |
| `app/api/projects/with-facets/route.ts` | Project board: SQL does filtering/pagination, API enriches with TS engine |
| `app/api/allocations/route.ts` | Allocation list: `mapAllocationsVariables` computes per-allocation metrics |
| `lib/distributions-report.ts` | Investor distributions report (monthly breakdown) |

## Where Each Surface Gets Its Numbers

| Surface | Investor-side engine | Scope |
|---------|---------------------|-------|
| Dashboard | `computeAllocationDistribution` via `calculations.ts` | All projects (ARV/mortgage); all projects for investor position |
| Project board | `computeAllocationDistribution` via `project-board-enrichment.ts` | Filtered projects; enriched in API after SQL query |
| Allocations API | `computeAllocationDistribution` directly | Per allocation |
| Distributions report | `computeAllocationDistribution` directly | Per allocation with monthly breakdown |

## Common Pitfalls

1. **Never use `SUM(transactions)` as total distributed** — it only has manual payments.
2. **SQL cannot model the month-to-month logic** — equity/leverage/investor_current_value must be computed in TypeScript.
3. **The `from_date` and `type` columns do not exist on the `transactions` table** — only `amount`, `transfer_date`, `created_at`, `covered_amount`, `to_org_id`, `allocation_id`.
4. **`accrualForPeriod` vs `accrualForPeriodUTC`** — use the UTC variant when working with the distribution engine or SQL-aligned date math; the non-UTC variant uses local timezone `getDaysBetween`.
