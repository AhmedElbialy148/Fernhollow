# Portfolio metrics

What the headline figures on the project board and dashboard actually compute, including what
"leverage" means here: it is not just the loan.

Source of truth: `lib/calculations.ts`.

## Definitions

Let, for one project:

- `ARV` = `projects.after_repair_value`
- `mortgage` = `projects.mortgage_amount` (labelled **Loan Amount** in the UI)
- `investorCurrent` = Σ over its allocations of `principal + max(0, accrued − paidToDate)`

Then:

| Metric | Formula | Where |
|---|---|---|
| **Investor capital** | Σ `allocation_amount` | board card, project row |
| **Investor current value** | `investorCurrent` (adds unpaid accrued interest) | project row |
| **Equity** | `ARV − mortgage − investorCurrent` | board card, project row, dashboard |
| **Leverage %** | `(mortgage + investorCurrent) / ARV` | board column, kanban card |

## Two things that surprise people

**Equity subtracts investor capital, not just the mortgage.** With ARV of
$10M, mortgages of $4M and investor capital of $1M, equity is $5M rather than the $6M people
expect, because investor capital is also debt from Fernhollow's side.

**Leverage is total loan-to-ARV, including private notes.** The word suggests the bank
loan alone. It is the bank loan *plus* investor principal *plus* unpaid accrued interest,
over ARV. A project financed entirely by investors with no mortgage still shows meaningful
leverage. The board column carries this definition as a hover tooltip.

## One word, two meanings — now fixed

`buildLeverageEquityChartRows` produces `leverage` as a **dollar amount**
(`mortgage + investorCurrent`), while the board's `leverage_percentage` is a **ratio**. The
dashboard chart series has been renamed **"Debt & investor capital"** so only the board
uses the word "leverage", and only for the ratio.

That chart is now sorted by **equity descending**. It answers "an investor
has new money, which project should it go into", so the highest-equity projects
belong at the top; it previously sorted by leverage, which is close to the opposite. The
top-N control slices whatever order the sort produces, so "top 10" now means the ten
highest-equity projects.

## Which projects count

Totals cover projects whose status has `include_in_arv = true`, set per status in
Configuration → Project Statuses.

## Known gap: missing loan data

`mortgage_amount` is nullable and coalesced to `0`, so a project with **no loan recorded**
is indistinguishable from one that is genuinely debt-free, and its equity is overstated by
the whole unrecorded balance. Imported projects always arrive without one,
because the CSV has no mortgage column. A distinct "unknown" state would fix this.
