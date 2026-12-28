/**
 * Sort helpers for dashboard leverage vs equity chart rows (GET /api/dashboard → leverageEquity).
 */

export interface LeverageEquityRow {
  address: string
  leverage: number
  equity: number
}

/**
 * Returns a copy of `rows` sorted by **equity descending** (highest first).
 * Non-finite equity values are treated as 0.
 *
 * Staff read this chart to answer "an investor just handed me $100k, which project should
 * it go into", so the projects with the most equity need to be at the top. It previously
 * sorted by leverage descending, which surfaced the most-encumbered projects instead —
 * close to the opposite of the question being asked.
 *
 * The chart's top-N control slices whatever order arrives here, so sorting correctly is
 * also what makes "top 10" mean the ten highest-equity projects.
 */
export function sortLeverageEquityByHighestEquity(rows: LeverageEquityRow[]): LeverageEquityRow[] {
  const score = (n: number) => (Number.isFinite(n) ? n : 0)
  return [...rows].sort((a, b) => score(b.equity) - score(a.equity))
}
