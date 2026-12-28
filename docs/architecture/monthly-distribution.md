# Monthly Distribution: Transaction Carry-Forward (covered_amount + Cron)

Documentation for the **simplified** approach: store how much of each transaction has been "covered" by accruals in a column, and run a monthly cron to apply last month's accrual. No per-allocation month loop in the distributions query.

> **Status: the cron half of this design was never built.** There is no
> `app/api/crons/` route, no `vercel.json` schedule and no `CRON_SECRET` in the code. The SQL
> half *is* live: `get_distributions_with_facets` computes monthly `amount_due` as
> `GREATEST(0, current_month_accrual - SUM(amount - covered_amount))`. Nothing advances
> `covered_amount` month by month, though. It is written only on insert by
> `POST /api/transactions` (0 for a normal payment, the amount for a closeout) and by
> `POST /api/projects/[id]/close` (set to `amount`). So in the **Monthly Distributions
> report**, a manual advance on an active monthly allocation stays "uncovered" and is
> subtracted from every month's amount due until the project closes.
>
> The TypeScript engine (`computeAllocationDistribution` in `lib/monthly-distributions.ts`)
> does not read `covered_amount`. It walks the months and consumes advances correctly, so
> the investor panel and the report can disagree for allocations with advance payments.
> Sections 2.3, 3.3 and 6 below describe the unbuilt design, and §3.4 is superseded:
> `getRemainingAmountToBePaid` now delegates to the TS engine.

---

## 1. Problem Being Solved

Manual distribution/transaction amounts must not be flat-deducted from the *current period's* accrued interest only, or the next month shows wrong (or negative) amount due. Advance payments should be "consumed" by accruals month by month so that yet-to-be-covered carries forward correctly.

---

## 2. Current Solution: `covered_amount` + Monthly Cron

### 2.1 Data model

- **`transactions.covered_amount`** (Decimal, default 0): how much of that transaction has already been covered by past accruals. Yet-to-be-covered for the allocation = **sum(amount - covered_amount)** across its transactions.

### 2.2 Distribution math (no loop)

- **paid_to_date** (monthly): accrual to end of **last** complete month (`monthly_paid_accrual`).
- **amount_due** (monthly): **current month accrual** − **tx_uncovered**, where `tx_uncovered = sum(amount - COALESCE(covered_amount, 0))` for the allocation's transactions. Result is wrapped in `GREATEST(0, …)`.

So the distributions SQL only needs:

- LATERAL: `tx_sum`, `tx_uncovered = SUM(t.amount - COALESCE(t.covered_amount, 0))`
- For monthly: `current_month_accrual` = accrual from start of current month (or `inv_date`) to `LEAST(eff_end, today)`
- Then `amount_due = GREATEST(0, current_month_accrual - tx_uncovered)`, `paid_to_date = monthly_paid_accrual`

No loop over months in the main query.

### 2.3 Monthly cron: apply last month’s accrual (FIFO)

- **Endpoint:** `GET /api/crons/cover-distribution-transactions`
- **Optional auth:** Set `CRON_SECRET`; caller must send `Authorization: Bearer <CRON_SECRET>` or `?CRON_SECRET=...`.

**Logic:**

1. Fetch all active allocations with `payment_term = 'monthly'` and their transactions (`id`, `amount`, `covered_amount`, `transfer_date`, `created_at`).
2. For each allocation:
   - Compute **last month’s accrual**: from `GREATEST(inv_date, first day of last month)` to `LEAST(eff_end, last day of last month)`.
   - **total_uncovered** = sum of `(amount - covered_amount)` for its transactions.
   - **amount_to_apply** = min(last_month_accrual, total_uncovered).
3. Apply FIFO: sort transactions by `transfer_date` (nulls last), then `created_at`, then `id`. For each transaction, **cover** = min(uncovered, amount_to_apply); update `covered_amount += cover`; **amount_to_apply -= cover**. Stop when amount_to_apply is 0.

So each month the cron "consumes" last month’s accrual by increasing `covered_amount` on transactions until accrual or total uncovered is exhausted. The total to-be-covered can be the sum of multiple transactions.

---

## 3. Files Changed (Current Implementation)

### 3.1 `prisma/schema.prisma`

- **Transaction** model: add `covered_amount  Decimal   @default(0) @map("covered_amount") @db.Decimal(12, 2)`.

**Migration:** Run `npx prisma migrate dev --name add_transaction_covered_amount` (or equivalent) so the column exists. Existing rows get 0 by default.

### 3.2 `prisma/functions/get-distributions-with-facets.sql`

- **Removed:** `_compute_monthly_distribution` (the month-by-month loop).
- **LATERAL (transactions):** Return `tx_sum` and `tx_uncovered = COALESCE(SUM(t.amount - COALESCE(t.covered_amount, 0)), 0)` (no `tx_array`).
- **alloc_base:** Expose `tx_uncovered` instead of `tx_array`.
- **alloc_computed:** For monthly, add `current_month_accrual` (accrual from start of current month to today, respecting inv_date and eff_end). Remove `monthly_dist`.
- **distribution_rows:**  
  - **paid_to_date** (monthly): `monthly_paid_accrual`.  
  - **amount_due** (monthly): `GREATEST(0, current_month_accrual - tx_uncovered)` (and for month-filter view, same idea with `month_accrual_monthly` and `tx_uncovered`).

### 3.3 `app/api/crons/cover-distribution-transactions/route.ts`

- **New** GET handler that:
  - Optionally checks `CRON_SECRET`.
  - Loads active monthly allocations with transactions.
  - For each allocation computes last month accrual, then applies it FIFO by updating `transactions.covered_amount`.

### 3.4 `lib/utils.ts` — `getRemainingAmountToBePaid`

- **Monthly:** No longer uses `computeMonthlyDistribution`. Uses `transactions[].covered_amount`: **uncovered** = sum(amount - (covered_amount ?? 0)); **current month accrual** from start of current month to min(eff_end, today); return **max(0, currentMonthAccrual - uncovered)**.
- **Signature:** `transactions` includes `covered_amount?: number | null`.

### 3.5 `app/api/transactions/route.ts`

- In `resolveTransactionPayload`, allocations select: `transactions(amount, covered_amount, transfer_date, created_at)` so `getRemainingAmountToBePaid` has `covered_amount`.

### 3.6 `lib/calculations.ts`

- **Still present but unused by distributions:** `computeMonthlyDistribution`, `toDistributionTransactions` (and related types). Kept for reference or fallback; primary path is covered_amount + cron.

---

## 4. How to Revert (Current Implementation)

1. **Schema:** Remove `covered_amount` from `Transaction` and create a migration (drop column).
2. **SQL:** Restore `_compute_monthly_distribution` and the previous logic that used `tx_array` and `monthly_dist` (see “Previous approach” below). Remove `tx_uncovered` and `current_month_accrual` usage for monthly.
3. **Cron:** Delete or disable `app/api/crons/cover-distribution-transactions/route.ts`.
4. **utils:** Restore monthly branch in `getRemainingAmountToBePaid` to use `computeMonthlyDistribution` and `toDistributionTransactions` with `transfer_date`/`created_at`.
5. **transactions route:** Change allocations select back to `transactions(amount, transfer_date, created_at)` (or whatever was there before).
6. **DB:** Re-apply the SQL that restores the loop-based helper.

---

## 5. Previous Approach (Month-Walk Loop) — For Reimplementing the Loop

If you need to reimplement the **loop** version (e.g. before `covered_amount` exists):

- **Algorithm:** Walk month-by-month from investment_date to today; each month add that month’s transactions to a running `toBeCovered`; consume that month’s accrual against `toBeCovered` (reduce or carry forward); at current month return **amount_due** = max(0, current_month_accrual − toBeCovered), **paid_to_date** = sum of past months’ accruals.
- **SQL:** Add `_compute_monthly_distribution(p_rate, p_amount, p_inv_date, p_eff_end, p_tx_json, p_today)` returning `{ paid_to_date, amount_due, to_be_covered }`; in the main query use `tx_array` (JSONB of `{ amount, transfer_date }`) and call this helper for monthly; use its result for `paid_to_date` and `amount_due`.
- **TS:** Use `computeMonthlyDistribution` and `toDistributionTransactions` in `getRemainingAmountToBePaid` for monthly; ensure allocations fetch `transactions(amount, transfer_date, created_at)`.

See the doc history or git history for the exact loop pseudocode and file edits.

---

## 6. Cron Schedule

Run the cron **once per month**, e.g. on the 1st (to apply the previous month’s accrual). Example (Vercel): in `vercel.json`:

```json
"crons": [
  { "path": "/api/crons/cover-distribution-transactions", "schedule": "0 0 1 * *" }
]
```

Or use any scheduler that can call the URL (with `CRON_SECRET` if set).

---

*Last updated for the covered_amount + cron implementation; month-walk loop removed from the main query.*
