/**
 * get_distributions_with_facets
 *
 * Computes distribution rows (from allocations with accrual math), transaction rows,
 * and mortgage payment rows, combines them into a single result set, then applies
 * column filters, sorting, pagination, and independent facet counts — all in SQL.
 *
 * Accrual formula: (annual rate / 100) * accrual principal * ACT/ACT year fraction — always
 * SIMPLE interest. Accrual principal = accrual_basis_amount when > 0, else allocation_amount. See _dist_year_fraction for the day-count basis.
 * Effective end = LEAST(today, maturity, inactive_date when status='inactive')
 *
 * Investment type sets the RATE PERIOD, not the payout schedule (see _dist_annual_rate).
 * This mirrors resolveInterestBasis in lib/interest-basis.ts — change both together.
 *
 * Payment term logic — payout schedule only; it must never change how much accrues:
 *   monthly  — paid period ends at last complete month boundary
 *   annually — paid period ends at last complete year boundary
 *   at maturity — lump sum at maturity date
 *
 * Mortgage rows: one per project with monthly_mortgage_payment > 0, using
 *   sale_date as start, closing_date as end.
 *
 * Returns: { data, total, uniqueValues }
 */

-- Helper: effective ANNUAL rate implied by investment_type.
-- Mirrors resolveInterestBasis in lib/interest-basis.ts.
--   annual interest      -> stored rate is already annual
--   compounded interest  -> annual rate; capitalization happens by RE-BASING the position
--                           (a new allocation at the grown principal), never in this formula
--   monthly interest     -> stored rate is PER MONTH, so annualize x12
--   profit split         -> no interest; the rate column is an ownership share
-- Unknown/NULL degrades to "treat as annual", which is how every rate behaved before
-- investment_type was wired into the math.
DROP FUNCTION IF EXISTS _dist_annual_rate;
CREATE OR REPLACE FUNCTION _dist_annual_rate(p_investment_type TEXT, p_rate NUMERIC)
RETURNS NUMERIC LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE LOWER(TRIM(COALESCE(p_investment_type, '')))
    WHEN 'monthly interest' THEN COALESCE(p_rate, 0) * 12.0
    WHEN 'profit split'     THEN 0::numeric
    ELSE COALESCE(p_rate, 0)
  END;
$$;

-- Helper: length in days of the calendar year containing p_date (365 or 366).
DROP FUNCTION IF EXISTS _dist_days_in_year;
CREATE OR REPLACE FUNCTION _dist_days_in_year(p_date DATE)
RETURNS NUMERIC LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT (MAKE_DATE(EXTRACT(YEAR FROM p_date)::int + 1, 1, 1)
        - MAKE_DATE(EXTRACT(YEAR FROM p_date)::int, 1, 1))::numeric;
$$;

-- Helper: elapsed time in years under ACT/ACT (ISDA) — the span is split at each calendar
-- year boundary and each part divided by the length of its OWN year (366 in a leap year).
-- Mirrors yearFraction in lib/interest-basis.ts; kept as a single closed-form expression so
-- the optimizer can still inline it.
--
-- This replaced a flat /365. AppFolio's own Accrued Balance column settles it: across the 17
-- legacy positions whose term crosses the 2024 leap year, ACT/ACT is within $0.11 on every
-- one while /365 runs $3.81-$50.07 high. Single-year spans are identical under both.
DROP FUNCTION IF EXISTS _dist_year_fraction;
CREATE OR REPLACE FUNCTION _dist_year_fraction(p_start DATE, p_end DATE)
RETURNS NUMERIC LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE
    WHEN p_start IS NULL OR p_end IS NULL OR p_end <= p_start THEN 0::numeric
    WHEN EXTRACT(YEAR FROM p_start) = EXTRACT(YEAR FROM p_end)
      THEN (p_end - p_start)::numeric / _dist_days_in_year(p_start)
    ELSE
      (MAKE_DATE(EXTRACT(YEAR FROM p_start)::int + 1, 1, 1) - p_start)::numeric
        / _dist_days_in_year(p_start)
      + (EXTRACT(YEAR FROM p_end)::int - EXTRACT(YEAR FROM p_start)::int - 1)::numeric
      + (p_end - MAKE_DATE(EXTRACT(YEAR FROM p_end)::int, 1, 1))::numeric
        / _dist_days_in_year(p_end)
  END;
$$;

-- Helper: accrual for a period (inlined by optimizer since LANGUAGE sql + IMMUTABLE)
-- p_rate must already be ANNUALIZED — pass it through _dist_annual_rate first.
DROP FUNCTION IF EXISTS _dist_accrual;
CREATE OR REPLACE FUNCTION _dist_accrual(p_rate NUMERIC, p_amount NUMERIC, p_start DATE, p_end DATE)
RETURNS NUMERIC LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE
    WHEN p_amount <= 0 OR p_rate < 0 OR p_start IS NULL OR p_end IS NULL OR p_end < p_start THEN 0::numeric
    ELSE (p_rate / 100.0) * p_amount * _dist_year_fraction(p_start, p_end)
  END;
$$;

DROP FUNCTION IF EXISTS get_distributions_with_facets;

CREATE OR REPLACE FUNCTION get_distributions_with_facets(
  -- Month filter (1-based month)
  p_filter_month INT DEFAULT NULL,
  p_filter_year INT DEFAULT NULL,
  -- Visibility
  p_user_org_ids UUID[] DEFAULT NULL,
  p_is_internal BOOLEAN DEFAULT FALSE,
  -- Pre-filters on allocation relations
  p_investor_org_ids UUID[] DEFAULT NULL,
  p_project_ids UUID[] DEFAULT NULL,
  -- Column text/multi-select filters
  p_company_names TEXT[] DEFAULT NULL,
  p_investor_search TEXT DEFAULT NULL,
  p_property_items TEXT[] DEFAULT NULL,
  p_type_items TEXT[] DEFAULT NULL,
  p_status_items TEXT[] DEFAULT NULL,
  -- Date range filters
  p_date_start DATE DEFAULT NULL,
  p_date_end DATE DEFAULT NULL,
  p_maturity_date_start DATE DEFAULT NULL,
  p_maturity_date_end DATE DEFAULT NULL,
  -- Numeric range filters (DB-level fields only)
  p_allocation_amount_min NUMERIC DEFAULT NULL,
  p_allocation_amount_max NUMERIC DEFAULT NULL,
  p_interest_rate_min NUMERIC DEFAULT NULL,
  p_interest_rate_max NUMERIC DEFAULT NULL,
  -- Pagination
  p_limit INT DEFAULT 50,
  p_offset INT DEFAULT 0,
  -- Sort
  p_sort_column TEXT DEFAULT 'date',
  p_sort_direction TEXT DEFAULT 'desc'
) RETURNS JSONB AS $$
DECLARE
  v_total INT;
  v_data JSONB;
  v_facets JSONB := '{}'::jsonb;
  /** Money out for the filtered period, split by row type — drives the page's total cards. */
  v_summary JSONB := '{}'::jsonb;
  v_today DATE := CURRENT_DATE;
  v_month_start DATE;
  v_month_end DATE;
  v_has_month BOOLEAN := (p_filter_month IS NOT NULL AND p_filter_year IS NOT NULL);
  v_monthly_paid_end DATE;
  v_annual_paid_end DATE;
  v_sort_col TEXT;
  v_sort_dir TEXT;
BEGIN
  IF v_has_month THEN
    v_month_start := make_date(p_filter_year, p_filter_month, 1);
    v_month_end := (v_month_start + interval '1 month' - interval '1 day')::date;
  END IF;

  v_monthly_paid_end := (date_trunc('month', v_today::timestamp) - interval '1 day')::date;
  v_annual_paid_end := make_date(EXTRACT(YEAR FROM v_today)::int - 1, 12, 31);

  -- Sort clause (whitelist)
  v_sort_dir := CASE WHEN LOWER(TRIM(COALESCE(p_sort_direction, 'desc'))) = 'asc' THEN 'asc' ELSE 'desc' END;
  v_sort_col := CASE LOWER(TRIM(COALESCE(p_sort_column, 'date')))
    WHEN 'company' THEN 'company'
    WHEN 'investor' THEN 'investor'
    WHEN 'property' THEN 'property'
    WHEN 'type' THEN 'type'
    WHEN 'allocation_amount' THEN 'allocation_amount'
    WHEN 'interestrate' THEN 'interest_rate'
    WHEN 'paidtodate' THEN 'paid_to_date'
    WHEN 'amount' THEN 'amount_due'
    WHEN 'accruedinterest' THEN 'accrued_interest'
    WHEN 'notematuritydate' THEN 'note_maturity_date'
    WHEN 'status' THEN 'status'
    WHEN 'date' THEN 'row_date'
    ELSE 'row_date'
  END;

  ---------------------------------------------------------------------------
  -- Step 1: Build combined distribution + transaction + mortgage rows
  ---------------------------------------------------------------------------
  CREATE TEMP TABLE base_combined_rows ON COMMIT DROP AS

  WITH alloc_base AS (
    SELECT
      a.id,
      COALESCE(c.name, 'N/A') as company,
      COALESCE(io.name, 'N/A') as investor,
      COALESCE(p.address, 'N/A') as property,
      a.allocation_amount,
      -- Principal interest accrues on. A reallocated note holds principal + transferred
      -- interest in allocation_amount but earns only on accrual_basis_amount, so transferred
      -- interest never earns interest. NULL / 0 means "same as allocation_amount".
      -- Mirrors the basisAmount rule in validateAllocationCore (lib/monthly-distributions.ts).
      CASE WHEN COALESCE(a.accrual_basis_amount, 0) > 0
           THEN a.accrual_basis_amount ELSE a.allocation_amount END as accrual_principal,
      -- Annualized once here so every _dist_accrual call below is already on an annual
      -- rate; the column keeps its name so downstream references are unchanged.
      _dist_annual_rate(a.investment_type, a.interest_rate_percentage) as interest_rate_percentage,
      a.investment_date::date as inv_date,
      -- The investor's term governs unless the allocation overrides it. Business rule:
      -- an investor invests for a period, not per project, so money moving between
      -- projects must not restart or drop the maturity. Mirrors effectiveMaturityDate()
      -- in lib/monthly-distributions.ts.
      COALESCE(a.note_maturity_date::date, io.note_expiration_date::date) as maturity_date,
      a.status,
      LOWER(TRIM(COALESCE(a.payment_term, ''))) as pt,
      a.payment_term,
      COALESCE(tx_agg.tx_sum, 0) as tx_sum,
      COALESCE(tx_agg.tx_uncovered, 0) as tx_uncovered,
      COALESCE(tx_agg.tx_covered_sum, 0) as tx_covered_sum,
      LEAST(
        v_today,
        COALESCE(a.note_maturity_date::date, io.note_expiration_date::date, v_today),
        CASE WHEN LOWER(a.status) = 'inactive' AND a.inactive_date IS NOT NULL
             THEN a.inactive_date::date ELSE v_today END
      ) as eff_end,
      (a.investment_date IS NOT NULL AND a.allocation_amount > 0) as has_valid_inv
    FROM allocations a
    JOIN projects p ON a.project_id = p.id
    LEFT JOIN companies c ON p.company_id = c.id
    LEFT JOIN orgs io ON a.investor_org_id = io.id
    LEFT JOIN LATERAL (
      SELECT
        COALESCE(SUM(t.amount), 0) as tx_sum,
        COALESCE(SUM(t.amount - COALESCE(t.covered_amount, 0)), 0) as tx_uncovered,
        COALESCE(SUM(t.covered_amount), 0) as tx_covered_sum
      FROM transactions t WHERE t.allocation_id = a.id
    ) tx_agg ON TRUE
    WHERE
      (p_is_internal OR p_user_org_ids IS NULL OR a.investor_org_id = ANY(p_user_org_ids))
      AND (p_investor_org_ids IS NULL OR a.investor_org_id = ANY(p_investor_org_ids))
      AND (p_project_ids IS NULL OR a.project_id = ANY(p_project_ids))
  ),

  -- _dist_accrual does not count its end date, so a period that includes its last day ends
  -- on the day after. Mirrors the month slices in lib/monthly-distributions.ts.
  alloc_computed AS (
    SELECT
      ab.*,
      CASE WHEN ab.has_valid_inv AND ab.eff_end >= ab.inv_date
           THEN _dist_accrual(ab.interest_rate_percentage, ab.accrual_principal, ab.inv_date, ab.eff_end)
           ELSE 0 END as accrued_full,
      CASE WHEN ab.has_valid_inv AND ab.maturity_date IS NOT NULL
           THEN _dist_accrual(ab.interest_rate_percentage, ab.accrual_principal, ab.inv_date, ab.maturity_date)
           ELSE 0 END as accrued_to_maturity,
      CASE WHEN ab.has_valid_inv AND ab.pt = 'monthly' AND ab.inv_date <= v_monthly_paid_end
           THEN _dist_accrual(ab.interest_rate_percentage, ab.accrual_principal, ab.inv_date, LEAST(ab.eff_end, v_monthly_paid_end + 1))
           ELSE 0 END as monthly_paid_accrual,
      CASE WHEN ab.has_valid_inv AND ab.pt = 'annually' AND ab.inv_date <= v_annual_paid_end
           THEN _dist_accrual(ab.interest_rate_percentage, ab.accrual_principal, ab.inv_date, LEAST(ab.eff_end, v_annual_paid_end + 1))
           ELSE 0 END as annual_paid_accrual,
      CASE WHEN v_has_month AND ab.has_valid_inv AND ab.pt = 'monthly'
                AND v_month_end >= ab.inv_date AND v_month_start <= ab.eff_end
           THEN _dist_accrual(ab.interest_rate_percentage, ab.accrual_principal,
                  GREATEST(v_month_start, ab.inv_date), LEAST(v_month_end + 1, ab.eff_end))
           ELSE NULL END as month_accrual_monthly,
      CASE WHEN v_has_month AND ab.has_valid_inv AND ab.pt = 'annually'
                AND make_date(p_filter_year, 12, 31) >= ab.inv_date
                AND make_date(p_filter_year, 1, 1) <= ab.eff_end
           THEN _dist_accrual(ab.interest_rate_percentage, ab.accrual_principal,
                  GREATEST(make_date(p_filter_year, 1, 1), ab.inv_date),
                  LEAST(make_date(p_filter_year + 1, 1, 1), ab.eff_end))
           ELSE NULL END as year_accrual_annually,
      (v_has_month AND ab.pt = 'at maturity' AND ab.maturity_date IS NOT NULL
        AND EXTRACT(YEAR FROM ab.maturity_date)::int = p_filter_year
        AND EXTRACT(MONTH FROM ab.maturity_date)::int = p_filter_month) as maturity_in_month,
      CASE WHEN ab.has_valid_inv AND ab.pt = 'monthly' AND ab.inv_date <= v_today
           THEN _dist_accrual(ab.interest_rate_percentage, ab.accrual_principal,
                  GREATEST(ab.inv_date, (date_trunc('month', v_today::timestamp)::date)),
                  LEAST(ab.eff_end, (v_today + 1)::date))
           ELSE 0 END as current_month_accrual
    FROM alloc_base ab
  ),

  distribution_rows AS (
    SELECT
      ac.id::text,
      ac.company,
      ac.investor,
      ac.property,
      INITCAP(COALESCE(ac.payment_term, 'N/A')) as type,
      ac.allocation_amount,
      ac.interest_rate_percentage as interest_rate,
      ac.maturity_date as note_maturity_date,
      ac.status,
      ac.inv_date as row_date,
      ac.inv_date::text as investment_date,
      'distribution'::text as row_type,

      CASE
        WHEN NOT ac.has_valid_inv THEN 0
        WHEN NOT v_has_month THEN
          CASE WHEN ac.eff_end < ac.inv_date THEN 0 ELSE ac.accrued_full END
        WHEN ac.pt = 'monthly' THEN ac.month_accrual_monthly
        WHEN ac.pt = 'at maturity' AND ac.maturity_in_month THEN ac.accrued_to_maturity
        WHEN ac.pt = 'annually' THEN ac.year_accrual_annually
        ELSE NULL
      END as accrued_interest,

      CASE
        WHEN NOT ac.has_valid_inv THEN ac.tx_sum
        WHEN NOT v_has_month THEN
          CASE
            WHEN ac.eff_end < ac.inv_date THEN ac.tx_sum
            WHEN ac.pt = 'at maturity' AND ac.maturity_date IS NOT NULL AND v_today >= ac.maturity_date
              THEN ac.accrued_to_maturity + ac.tx_sum
            WHEN ac.pt = 'at maturity' THEN ac.tx_sum
            WHEN ac.pt = 'monthly' THEN ac.monthly_paid_accrual + ac.tx_sum - ac.tx_covered_sum
            WHEN ac.pt = 'annually' THEN ac.annual_paid_accrual + ac.tx_sum
            ELSE ac.tx_sum
          END
        WHEN ac.pt = 'monthly' AND ac.month_accrual_monthly IS NOT NULL THEN
          CASE WHEN v_today > v_month_end THEN ac.month_accrual_monthly + ac.tx_sum - ac.tx_covered_sum
               ELSE ac.monthly_paid_accrual + ac.tx_sum - ac.tx_covered_sum END
        WHEN ac.pt = 'at maturity' AND ac.maturity_in_month THEN
          CASE WHEN v_today >= ac.maturity_date THEN ac.accrued_to_maturity + ac.tx_sum ELSE ac.tx_sum END
        WHEN ac.pt = 'annually' AND ac.year_accrual_annually IS NOT NULL THEN
          CASE WHEN v_today > make_date(p_filter_year, 12, 31) THEN ac.year_accrual_annually + ac.tx_sum ELSE ac.tx_sum END
        ELSE NULL
      END as paid_to_date,

      CASE
        WHEN NOT ac.has_valid_inv THEN GREATEST(0, -ac.tx_sum)
        WHEN NOT v_has_month THEN
          CASE
            WHEN ac.eff_end < ac.inv_date THEN GREATEST(0, -ac.tx_sum)
            WHEN ac.pt = 'at maturity' AND ac.maturity_date IS NOT NULL AND v_today >= ac.maturity_date THEN 0
            WHEN ac.pt = 'at maturity' THEN GREATEST(0, ac.accrued_full - ac.tx_sum)
            WHEN ac.pt = 'monthly' THEN GREATEST(0, ac.current_month_accrual - ac.tx_uncovered)
            WHEN ac.pt = 'annually' THEN GREATEST(0, ac.accrued_full - (ac.annual_paid_accrual + ac.tx_sum))
            ELSE GREATEST(0, ac.accrued_full - ac.tx_sum)
          END
        WHEN ac.pt = 'monthly' AND ac.month_accrual_monthly IS NOT NULL THEN
          CASE WHEN v_today > v_month_end THEN 0
               ELSE GREATEST(0, ac.month_accrual_monthly - ac.tx_uncovered) END
        WHEN ac.pt = 'at maturity' AND ac.maturity_in_month THEN
          CASE WHEN v_today >= ac.maturity_date THEN 0 ELSE GREATEST(0, ac.accrued_to_maturity - ac.tx_sum) END
        WHEN ac.pt = 'annually' AND ac.year_accrual_annually IS NOT NULL THEN
          CASE WHEN v_today > make_date(p_filter_year, 12, 31) THEN 0
               ELSE GREATEST(0, ac.year_accrual_annually - ac.tx_sum) END
        ELSE NULL
      END as amount_due

    FROM alloc_computed ac
    WHERE
      CASE
        WHEN NOT v_has_month THEN TRUE
        WHEN NOT ac.has_valid_inv THEN FALSE
        WHEN ac.pt = 'monthly' THEN ac.month_accrual_monthly IS NOT NULL
        WHEN ac.pt = 'at maturity' THEN ac.maturity_in_month
        -- Annual investors are due once a year, in the anniversary month of their
        -- investment date — not in all twelve. This previously tested only whether the
        -- allocation overlapped the year, so every annual payer
        -- appeared in every month and the filter looked like it did nothing.
        -- Annual payers are due only in their anniversary month.
        WHEN ac.pt = 'annually' THEN
          ac.year_accrual_annually IS NOT NULL
          AND EXTRACT(MONTH FROM ac.inv_date)::int = p_filter_month
        ELSE FALSE
      END
  )

  -- Distribution rows (rounded)
  SELECT
    id, company, investor, property, type,
    ROUND(allocation_amount::numeric, 2) as allocation_amount,
    ROUND(interest_rate::numeric, 2) as interest_rate,
    ROUND(accrued_interest::numeric, 2) as accrued_interest,
    note_maturity_date,
    status,
    row_date,
    investment_date,
    row_type,
    ROUND(paid_to_date::numeric, 2) as paid_to_date,
    ROUND(amount_due::numeric, 2) as amount_due
  FROM distribution_rows

  UNION ALL

  -- Transaction rows
  SELECT
    t.id::text,
    COALESCE(c.name, 'N/A') as company,
    COALESCE(io.name, 'N/A') as investor,
    COALESCE(p.address, 'N/A') as property,
    'Manual'::text as type,
    NULL::numeric as allocation_amount,
    NULL::numeric as interest_rate,
    NULL::numeric as accrued_interest,
    NULL::date as note_maturity_date,
    'completed'::text as status,
    COALESCE(t.transfer_date, t.created_at::date) as row_date,
    NULL::text as investment_date,
    'transaction'::text as row_type,
    NULL::numeric as paid_to_date,
    ROUND(t.amount::numeric, 2) as amount_due
  FROM transactions t
  JOIN allocations a ON t.allocation_id = a.id
  JOIN projects p ON a.project_id = p.id
  LEFT JOIN companies c ON p.company_id = c.id
  LEFT JOIN orgs io ON a.investor_org_id = io.id
  WHERE
    (p_is_internal OR p_user_org_ids IS NULL OR a.investor_org_id = ANY(p_user_org_ids))
    AND (p_investor_org_ids IS NULL OR a.investor_org_id = ANY(p_investor_org_ids))
    AND (p_project_ids IS NULL OR a.project_id = ANY(p_project_ids))
    AND (
      NOT v_has_month
      OR (COALESCE(t.transfer_date, t.created_at::date) >= v_month_start
          AND COALESCE(t.transfer_date, t.created_at::date) <= v_month_end)
    )

  UNION ALL

  -- Mortgage payment rows (one per project with monthly_mortgage_payment > 0)
  SELECT
    mp.id::text || '_mortgage' || CASE WHEN v_has_month THEN '_' || to_char(v_month_start, 'YYYY-MM') ELSE '' END as id,
    COALESCE(mc.name, 'N/A') as company,
    COALESCE(lo.name, 'N/A') as investor,
    COALESCE(mp.address, 'N/A') as property,
    'Mortgage'::text as type,
    NULL::numeric as allocation_amount,
    NULL::numeric as interest_rate,
    NULL::numeric as accrued_interest,
    NULL::date as note_maturity_date,
    'active'::text as status,
    CASE WHEN v_has_month THEN v_month_start ELSE mp.sale_date END as row_date,
    NULL::text as investment_date,
    'mortgage'::text as row_type,
    ROUND(
      CASE
        WHEN v_has_month THEN
          CASE WHEN v_month_start < date_trunc('month', v_today::timestamp)::date
               THEN mp.monthly_mortgage_payment
               ELSE 0 END
        ELSE
          mp.monthly_mortgage_payment * GREATEST(0,
            (EXTRACT(YEAR FROM LEAST(COALESCE(mp.closing_date, v_monthly_paid_end), v_monthly_paid_end))::int * 12
             + EXTRACT(MONTH FROM LEAST(COALESCE(mp.closing_date, v_monthly_paid_end), v_monthly_paid_end))::int)
            - (EXTRACT(YEAR FROM mp.sale_date)::int * 12 + EXTRACT(MONTH FROM mp.sale_date)::int)
            + 1
          )
      END::numeric, 2
    ) as paid_to_date,
    ROUND(mp.monthly_mortgage_payment::numeric, 2) as amount_due
  FROM (
    SELECT DISTINCT ON (proj.id) proj.*
    FROM projects proj
    WHERE
      proj.monthly_mortgage_payment IS NOT NULL
      AND proj.monthly_mortgage_payment > 0
      AND proj.sale_date IS NOT NULL
      AND (p_project_ids IS NULL OR proj.id = ANY(p_project_ids))
      AND EXISTS (
        SELECT 1 FROM allocations alloc
        WHERE alloc.project_id = proj.id
          AND (p_is_internal OR p_user_org_ids IS NULL OR alloc.investor_org_id = ANY(p_user_org_ids))
          AND (p_investor_org_ids IS NULL OR alloc.investor_org_id = ANY(p_investor_org_ids))
      )
  ) mp
  LEFT JOIN companies mc ON mp.company_id = mc.id
  LEFT JOIN orgs lo ON mp.lender_org_id = lo.id
  WHERE
    NOT v_has_month
    OR (mp.sale_date <= v_month_end AND COALESCE(mp.closing_date::date, v_today) >= v_month_start);

  ---------------------------------------------------------------------------
  -- Step 2: Row-level filter flags (for independent facet logic)
  ---------------------------------------------------------------------------
  CREATE TEMP TABLE row_filter_flags ON COMMIT DROP AS
  SELECT
    *,
    (p_company_names IS NULL OR cardinality(p_company_names) = 0 OR company = ANY(p_company_names)) as f_company,
    (p_investor_search IS NULL OR p_investor_search = '' OR investor ILIKE '%' || p_investor_search || '%') as f_investor,
    (p_property_items IS NULL OR cardinality(p_property_items) = 0 OR property = ANY(p_property_items)) as f_property,
    (p_type_items IS NULL OR cardinality(p_type_items) = 0 OR type = ANY(p_type_items)) as f_type,
    (p_status_items IS NULL OR cardinality(p_status_items) = 0 OR status = ANY(p_status_items)) as f_status,
    ((p_date_start IS NULL OR row_date >= p_date_start) AND (p_date_end IS NULL OR row_date <= p_date_end)) as f_date,
    ((p_maturity_date_start IS NULL OR note_maturity_date >= p_maturity_date_start)
      AND (p_maturity_date_end IS NULL OR note_maturity_date <= p_maturity_date_end)) as f_maturity_date,
    ((p_allocation_amount_min IS NULL OR COALESCE(allocation_amount, 0) >= p_allocation_amount_min)
      AND (p_allocation_amount_max IS NULL OR COALESCE(allocation_amount, 0) <= p_allocation_amount_max)) as f_allocation_amount,
    ((p_interest_rate_min IS NULL OR COALESCE(interest_rate, 0) >= p_interest_rate_min)
      AND (p_interest_rate_max IS NULL OR COALESCE(interest_rate, 0) <= p_interest_rate_max)) as f_interest_rate
  FROM base_combined_rows;

  ---------------------------------------------------------------------------
  -- Step 3: Filtered set (all flags must be true)
  ---------------------------------------------------------------------------
  CREATE TEMP TABLE filtered_rows ON COMMIT DROP AS
  SELECT * FROM row_filter_flags
  WHERE f_company AND f_investor AND f_property AND f_type AND f_status
    AND f_date AND f_maturity_date AND f_allocation_amount AND f_interest_rate;

  ---------------------------------------------------------------------------
  -- Step 4: Total count + paginated/sorted data
  ---------------------------------------------------------------------------
  SELECT COUNT(*) INTO v_total FROM filtered_rows;

  ---------------------------------------------------------------------------
  -- Step 4b: Money going out, split by what it is
  --   The monthly report needs investor payments and mortgage payments as two
  --   separate totals.
  --   Computed over the whole filtered set, not just the current page, so the cards
  --   describe the selected month rather than the 25 rows on screen.
  ---------------------------------------------------------------------------
  SELECT jsonb_build_object(
    'investor_total', COALESCE(SUM(amount_due) FILTER (WHERE row_type = 'distribution'), 0),
    'mortgage_total', COALESCE(SUM(amount_due) FILTER (WHERE row_type = 'mortgage'), 0),
    'transaction_total', COALESCE(SUM(amount_due) FILTER (WHERE row_type = 'transaction'), 0),
    'grand_total', COALESCE(SUM(amount_due), 0),
    'investor_count', COUNT(*) FILTER (WHERE row_type = 'distribution'),
    'mortgage_count', COUNT(*) FILTER (WHERE row_type = 'mortgage')
  )
  INTO v_summary
  FROM filtered_rows;

  EXECUTE format(
    'SELECT COALESCE(jsonb_agg(sub), ''[]''::jsonb) FROM (
      SELECT id, company, investor, property, type,
             allocation_amount, interest_rate, accrued_interest,
             note_maturity_date, status, row_date, investment_date,
             row_type, paid_to_date, amount_due
      FROM filtered_rows
      ORDER BY %I %s NULLS LAST
      LIMIT $1 OFFSET $2
    ) sub',
    v_sort_col,
    v_sort_dir
  ) INTO v_data USING p_limit, p_offset;

  ---------------------------------------------------------------------------
  -- Step 5: Independent facets
  -- Each facet's "available" = count with all OTHER filters applied (not its own)
  ---------------------------------------------------------------------------
  v_facets := jsonb_build_object(
    'company_unique_values', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', company, 'title', company, 'available', c_avail, 'total', c_total
      )), '[]'::jsonb)
      FROM (
        SELECT company,
          COUNT(*) FILTER (WHERE f_property AND f_type AND f_status AND f_investor
            AND f_date AND f_maturity_date AND f_allocation_amount AND f_interest_rate) as c_avail,
          COUNT(*) as c_total
        FROM row_filter_flags GROUP BY company ORDER BY c_avail DESC
      ) sub
    ),
    'property_unique_values', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', property, 'title', property, 'available', p_avail, 'total', p_total
      )), '[]'::jsonb)
      FROM (
        SELECT property,
          COUNT(*) FILTER (WHERE f_company AND f_type AND f_status AND f_investor
            AND f_date AND f_maturity_date AND f_allocation_amount AND f_interest_rate) as p_avail,
          COUNT(*) as p_total
        FROM row_filter_flags GROUP BY property ORDER BY p_avail DESC
      ) sub
    ),
    'type_unique_values', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', type, 'title', type, 'available', t_avail, 'total', t_total
      )), '[]'::jsonb)
      FROM (
        SELECT type,
          COUNT(*) FILTER (WHERE f_company AND f_property AND f_status AND f_investor
            AND f_date AND f_maturity_date AND f_allocation_amount AND f_interest_rate) as t_avail,
          COUNT(*) as t_total
        FROM row_filter_flags GROUP BY type ORDER BY t_avail DESC
      ) sub
    ),
    'status_unique_values', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', status, 'title', status, 'available', s_avail, 'total', s_total
      )), '[]'::jsonb)
      FROM (
        SELECT status,
          COUNT(*) FILTER (WHERE f_company AND f_property AND f_type AND f_investor
            AND f_date AND f_maturity_date AND f_allocation_amount AND f_interest_rate) as s_avail,
          COUNT(*) as s_total
        FROM row_filter_flags GROUP BY status ORDER BY s_avail DESC
      ) sub
    )
  );

  RETURN jsonb_build_object(
    'data', COALESCE(v_data, '[]'::jsonb),
    'total', COALESCE(v_total, 0),
    'uniqueValues', v_facets,
    'summary', COALESCE(v_summary, '{}'::jsonb)
  );
END;
$$ LANGUAGE plpgsql;
