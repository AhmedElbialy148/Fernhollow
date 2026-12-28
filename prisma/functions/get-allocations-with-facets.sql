/**
 * get_allocations_with_facets
 *
 * Single code path: always returns allocation-level rows with full columns
 * (id, company_id, investor_org_id, company, investor, property, inv_amount, rate,
 *  expiration_date, days_until_expiration, contact_info, email).
 * When p_dedupe_by_investor_project is TRUE (e.g. for Newsletter), one row per
 * (investor_org_id, project_id) is returned; otherwise one row per allocation.
 * The Newsletter page displays only the columns it needs (company, investor, property, email).
 *
 * Filtering (search, per-column search, optional expiration date range) and pagination in the query.
 * Returns: { data, total, uniqueValues } (no summary).
 */

DROP FUNCTION IF EXISTS get_allocations_with_facets;

CREATE OR REPLACE FUNCTION get_allocations_with_facets(
  p_search TEXT DEFAULT NULL,
  p_company_search TEXT DEFAULT NULL,
  p_investor_search TEXT DEFAULT NULL,
  p_property_search TEXT DEFAULT NULL,
  p_email_search TEXT DEFAULT NULL,
  p_company_ids UUID[] DEFAULT NULL,
  p_investor_ids UUID[] DEFAULT NULL,
  p_user_org_ids UUID[] DEFAULT NULL,
  p_expiration_date_start DATE DEFAULT NULL,
  p_expiration_date_end DATE DEFAULT NULL,
  p_dedupe_by_investor_project BOOLEAN DEFAULT FALSE,
  p_sort_column TEXT DEFAULT 'investor',
  p_sort_direction TEXT DEFAULT 'asc',
  p_limit INT DEFAULT 10,
  p_offset INT DEFAULT 0
) RETURNS JSONB AS $$
DECLARE
  v_total INT;
  v_data JSONB;
  v_facets JSONB := '{}'::jsonb;
  v_order_col TEXT;
  v_order_dir TEXT := 'asc';
  v_safe_sort TEXT;
BEGIN
  v_order_dir := CASE WHEN LOWER(TRIM(p_sort_direction)) = 'desc' THEN 'desc' ELSE 'asc' END;
  v_order_col := LOWER(TRIM(COALESCE(p_sort_column, 'investor')));

  v_safe_sort := CASE v_order_col
    WHEN 'company' THEN 'company'
    WHEN 'investor' THEN 'investor'
    WHEN 'property' THEN 'property'
    WHEN 'email' THEN 'email'
    WHEN 'contactinfo' THEN 'contact_info'
    WHEN 'invamount' THEN 'inv_amount'
    WHEN 'rate' THEN 'rate'
    WHEN 'expirationdate' THEN 'expiration_date'
    WHEN 'daysuntilexpiration' THEN 'days_until_expiration'
    ELSE 'investor'
  END;

  -- Single result set: full allocation-level rows; optionally deduped by (investor_org_id, project_id)
  CREATE TEMP TABLE alloc_result ON COMMIT DROP AS
  WITH base AS (
    SELECT
      a.id,
      p.company_id AS company_id,
      a.investor_org_id,
      a.project_id,
      a.created_at,
      COALESCE(c.name, 'N/A') AS company,
      COALESCE(o.name, 'N/A') AS investor,
      COALESCE(p.address, 'N/A') AS property,
      (a.allocation_amount::numeric) AS inv_amount,
      (a.interest_rate_percentage::numeric) AS rate,
      a.note_maturity_date::date AS expiration_date,
      CASE
        WHEN a.note_maturity_date IS NULL THEN NULL
        ELSE (a.note_maturity_date::date - CURRENT_DATE)::int
      END AS days_until_expiration,
      COALESCE(u.email, o.name, 'N/A') AS contact_info,
      COALESCE(u.email, o.name, 'N/A') AS email
    FROM allocations a
    JOIN orgs o ON o.id = a.investor_org_id
    LEFT JOIN users u ON u.id = a.created_by_user_id
    JOIN projects p ON p.id = a.project_id
    LEFT JOIN companies c ON c.id = p.company_id
    WHERE
      (p_user_org_ids IS NULL OR (cardinality(p_user_org_ids) > 0 AND a.investor_org_id = ANY(p_user_org_ids)))
      AND (p_search IS NULL OR p_search = '' OR
           c.name ILIKE '%' || p_search || '%' OR
           o.name ILIKE '%' || p_search || '%' OR
           p.address ILIKE '%' || p_search || '%' OR
           u.email ILIKE '%' || p_search || '%')
      AND (p_company_search IS NULL OR p_company_search = '' OR c.name ILIKE '%' || p_company_search || '%')
      AND (p_investor_search IS NULL OR p_investor_search = '' OR o.name ILIKE '%' || p_investor_search || '%')
      AND (p_company_ids IS NULL OR cardinality(p_company_ids) = 0 OR p.company_id = ANY(p_company_ids))
      AND (p_investor_ids IS NULL OR cardinality(p_investor_ids) = 0 OR a.investor_org_id = ANY(p_investor_ids))
      AND (p_property_search IS NULL OR p_property_search = '' OR p.address ILIKE '%' || p_property_search || '%')
      AND (p_email_search IS NULL OR p_email_search = '' OR u.email ILIKE '%' || p_email_search || '%')
      AND (p_expiration_date_start IS NULL OR a.note_maturity_date::date >= p_expiration_date_start)
      AND (p_expiration_date_end IS NULL OR a.note_maturity_date::date <= p_expiration_date_end)
  ),
  ranked AS (
    SELECT *,
      ROW_NUMBER() OVER (PARTITION BY investor_org_id, project_id ORDER BY created_at DESC) AS rn
    FROM base
  )
  SELECT
    id, company_id, investor_org_id, company, investor, property,
    inv_amount, rate, expiration_date, days_until_expiration, contact_info, email
  FROM ranked
  WHERE (NOT p_dedupe_by_investor_project) OR (p_dedupe_by_investor_project AND rn = 1);

  SELECT COUNT(*) INTO v_total FROM alloc_result;

  EXECUTE format(
    'SELECT COALESCE(jsonb_agg(sub), ''[]''::jsonb) FROM (
      SELECT id, company_id, investor_org_id, company, investor, property,
             inv_amount, rate, expiration_date, days_until_expiration, contact_info, email
      FROM alloc_result
      ORDER BY %I %s NULLS LAST
      LIMIT $1 OFFSET $2
    ) sub',
    v_safe_sort,
    v_order_dir
  ) INTO v_data USING p_limit, p_offset;

  v_facets := jsonb_build_object(
    'company_unique_values', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', company_id, 'title', company, 'available', cnt, 'total', cnt)), '[]'::jsonb)
      FROM (SELECT company_id, company, COUNT(*) AS cnt FROM alloc_result GROUP BY company_id, company ORDER BY cnt DESC) t
    ),
    'investor_unique_values', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', investor_org_id, 'title', investor, 'available', cnt, 'total', cnt)), '[]'::jsonb)
      FROM (SELECT investor_org_id, investor, COUNT(*) AS cnt FROM alloc_result GROUP BY investor_org_id, investor ORDER BY cnt DESC) t
    )
  );

  RETURN jsonb_build_object(
    'data', COALESCE(v_data, '[]'::jsonb),
    'total', COALESCE(v_total, 0),
    'uniqueValues', v_facets
  );
END;
$$ LANGUAGE plpgsql;
