/**
 * get_projects_with_facets
 *
 * Filters projects by search terms, IDs, statuses, and computed numeric ranges.
 * Investor current value / equity / leverage in SQL are placeholders (0); the API
 * recomputes them with computeAllocationDistribution. Equity/leverage range filters
 * are applied in the API after enrichment (f_equity / f_leverage are always true).
 *
 * Returns filtered_project_ids for correct summary totals in the API.
 */

DROP FUNCTION IF EXISTS get_projects_with_facets;

CREATE OR REPLACE FUNCTION get_projects_with_facets(
  p_search TEXT DEFAULT NULL,
  p_address_search TEXT DEFAULT NULL,
  p_company_ids UUID[] DEFAULT NULL,
  p_lender_ids UUID[] DEFAULT NULL,
  p_statuses TEXT[] DEFAULT NULL,
  p_user_org_ids UUID[] DEFAULT NULL,
  p_is_internal BOOLEAN DEFAULT FALSE,
  p_facet_columns TEXT[] DEFAULT NULL,
  p_investor_capital_min NUMERIC DEFAULT NULL,
  p_investor_capital_max NUMERIC DEFAULT NULL,
  p_equity_min NUMERIC DEFAULT NULL,
  p_equity_max NUMERIC DEFAULT NULL,
  p_leverage_min NUMERIC DEFAULT NULL,
  p_leverage_max NUMERIC DEFAULT NULL,
  p_arv_min NUMERIC DEFAULT NULL,
  p_arv_max NUMERIC DEFAULT NULL,
  p_mortgage_min NUMERIC DEFAULT NULL,
  p_mortgage_max NUMERIC DEFAULT NULL,
  p_monthly_mortgage_payment_min NUMERIC DEFAULT NULL,
  p_monthly_mortgage_payment_max NUMERIC DEFAULT NULL,
  p_purchase_price_min NUMERIC DEFAULT NULL,
  p_purchase_price_max NUMERIC DEFAULT NULL,
  p_rehab_budget_min NUMERIC DEFAULT NULL,
  p_rehab_budget_max NUMERIC DEFAULT NULL,
  p_purchase_closing_date_start DATE DEFAULT NULL,
  p_purchase_closing_date_end DATE DEFAULT NULL,
  p_limit INT DEFAULT 10,
  p_offset INT DEFAULT 0,
  p_sort_specs JSONB DEFAULT '[{"column":"created_at","direction":"desc"}]'::jsonb
) RETURNS JSONB AS $$
DECLARE
  v_results JSONB;
  v_total INT;
  v_facets JSONB := '{}'::jsonb;
  v_summary JSONB;
  v_sort_specs JSONB := COALESCE(NULLIF(p_sort_specs::text, 'null'), '[{"column":"created_at","direction":"desc"}]')::jsonb;
  v_order_parts TEXT[] := ARRAY[]::TEXT[];
  v_order_clause TEXT := 'created_at DESC NULLS LAST';
  v_spec JSONB;
  v_col TEXT;
  v_dir TEXT;
  v_expr TEXT;
  v_idx INT;
BEGIN
  IF jsonb_array_length(v_sort_specs) > 0 THEN
    v_order_parts := ARRAY[]::TEXT[];
    FOR v_idx IN 0 .. (jsonb_array_length(v_sort_specs) - 1) LOOP
      v_spec := v_sort_specs->v_idx;
      v_col := LOWER(TRIM(COALESCE(v_spec->>'column', '')));
      v_dir := LOWER(TRIM(COALESCE(v_spec->>'direction', 'asc')));
      IF v_dir NOT IN ('asc', 'desc') THEN
        v_dir := 'asc';
      END IF;
      v_expr := CASE v_col
        WHEN 'address' THEN 'address'
        WHEN 'owner' THEN '(company_json->>''name'')'
        WHEN 'company' THEN '(company_json->>''name'')'
        WHEN 'lender' THEN '(lender_org_json->>''name'')'
        WHEN 'realtor' THEN '(realtor_org_json->>''name'')'
        WHEN 'contractor' THEN '(contractor_org_json->>''name'')'
        WHEN 'titlecompany' THEN '(title_company_json->>''name'')'
        WHEN 'title_company' THEN '(title_company_json->>''name'')'
        WHEN 'purchase_closing_date' THEN 'purchase_closing_date'
        WHEN 'closingdate' THEN 'purchase_closing_date'
        WHEN 'sale_date' THEN 'sale_date'
        WHEN 'saledate' THEN 'sale_date'
        WHEN 'arv' THEN 'after_repair_value'
        WHEN 'after_repair_value' THEN 'after_repair_value'
        WHEN 'mortgage' THEN 'mortgage_amount'
        WHEN 'mortgage_amount' THEN 'mortgage_amount'
        WHEN 'monthly_mortgage_payment' THEN 'monthly_mortgage_payment'
        WHEN 'monthly_mortgage' THEN 'monthly_mortgage_payment'
        WHEN 'equity' THEN 'equity'
        WHEN 'investor_capital' THEN 'investor_capital'
        WHEN 'investortotalequity' THEN 'investor_capital'
        WHEN 'leverage_percentage' THEN 'leverage_percentage'
        WHEN 'leveragepercentage' THEN 'leverage_percentage'
        WHEN 'status' THEN '(COALESCE((project_status_json->>''sort_order'')::int, 2147483647))'
        WHEN 'created_at' THEN 'created_at'
        WHEN 'purchase_price' THEN 'purchase_price'
        WHEN 'rehab_budget' THEN 'rehab_budget'
        WHEN 'total_cost' THEN 'total_cost'
        ELSE NULL
      END;
      IF v_expr IS NOT NULL THEN
        v_order_parts := v_order_parts || (v_expr || ' ' || v_dir || ' NULLS LAST');
      END IF;
    END LOOP;
    IF array_length(v_order_parts, 1) > 0 THEN
      v_order_clause := array_to_string(v_order_parts, ', ');
    END IF;
  END IF;

  CREATE TEMP TABLE base_projects_with_metrics ON COMMIT DROP AS
  WITH metrics AS (
    SELECT 
      p.*,
      COALESCE(p.purchase_price, 0) + COALESCE(p.rehab_budget, 0) as total_cost,
      COALESCE(agg.investor_capital, 0) as investor_capital,
      0::numeric as investor_current_value,
      0::numeric as equity,
      0::numeric as leverage_percentage,
      jsonb_build_object('id', c.id, 'name', c.name, 'color_bg', c.color_bg, 'color_text', c.color_text) as company_json,
      CASE WHEN l.id IS NOT NULL THEN jsonb_build_object('id', l.id, 'name', l.name, 'color_bg', l.color_bg, 'color_text', l.color_text) ELSE NULL END as lender_org_json,
      CASE WHEN rel.id IS NOT NULL THEN jsonb_build_object('id', rel.id, 'name', rel.name, 'color_bg', rel.color_bg, 'color_text', rel.color_text) ELSE NULL END as realtor_org_json,
      CASE WHEN ctr.id IS NOT NULL THEN jsonb_build_object('id', ctr.id, 'name', ctr.name, 'color_bg', ctr.color_bg, 'color_text', ctr.color_text) ELSE NULL END as contractor_org_json,
      CASE WHEN tc.id IS NOT NULL THEN jsonb_build_object('id', tc.id, 'name', tc.name, 'color_bg', tc.color_bg, 'color_text', tc.color_text) ELSE NULL END as title_company_json,
      CASE WHEN ps.id IS NOT NULL THEN jsonb_build_object('id', ps.id, 'name', ps.name, 'color_bg', ps.color_bg, 'color_text', ps.color_text, 'sort_order', ps.sort_order) ELSE NULL END as project_status_json
    FROM projects p
    LEFT JOIN companies c ON p.company_id = c.id
    LEFT JOIN orgs l ON p.lender_org_id = l.id
    LEFT JOIN orgs rel ON p.realtor_org_id = rel.id
    LEFT JOIN orgs ctr ON p.contractor_org_id = ctr.id
    LEFT JOIN title_companies tc ON p.title_company_id = tc.id
    LEFT JOIN project_statuses ps ON p.project_status_id = ps.id
    LEFT JOIN LATERAL (
      SELECT SUM(a.allocation_amount) as investor_capital
      FROM allocations a
      WHERE a.project_id = p.id
    ) agg ON TRUE
  )
  SELECT * FROM metrics
  WHERE 
    (p_is_internal OR p_user_org_ids IS NULL OR (
      lender_org_id = ANY(p_user_org_ids) OR
      realtor_org_id = ANY(p_user_org_ids) OR
      contractor_org_id = ANY(p_user_org_ids) OR
      EXISTS (SELECT 1 FROM allocations a WHERE a.project_id = metrics.id AND a.investor_org_id = ANY(p_user_org_ids))
    ));

  CREATE TEMP TABLE row_filter_flags ON COMMIT DROP AS
  SELECT 
    *,
    (p_search IS NULL OR (address ILIKE '%' || p_search || '%' OR (company_json->>'name') ILIKE '%' || p_search || '%' OR (lender_org_json->>'name') ILIKE '%' || p_search || '%' OR (realtor_org_json->>'name') ILIKE '%' || p_search || '%' OR (contractor_org_json->>'name') ILIKE '%' || p_search || '%' OR (project_status_json->>'name') ILIKE '%' || p_search || '%')) as f_global_search,
    (p_address_search IS NULL OR address ILIKE '%' || p_address_search || '%') as f_address_search,
    (p_company_ids IS NULL OR company_id = ANY(p_company_ids)) as f_company,
    (p_lender_ids IS NULL OR lender_org_id = ANY(p_lender_ids)) as f_lender,
    (p_statuses IS NULL OR cardinality(p_statuses) = 0 OR LOWER(TRIM(COALESCE(project_status_json->>'name', ''))) IN (SELECT LOWER(TRIM(s)) FROM unnest(p_statuses) AS s)) as f_status,
    (p_investor_capital_min IS NULL OR investor_capital >= p_investor_capital_min) AND (p_investor_capital_max IS NULL OR investor_capital <= p_investor_capital_max) as f_investor_capital,
    TRUE as f_equity,
    TRUE as f_leverage,
    (p_arv_min IS NULL OR after_repair_value >= p_arv_min) AND (p_arv_max IS NULL OR after_repair_value <= p_arv_max) as f_arv,
    (p_mortgage_min IS NULL OR mortgage_amount >= p_mortgage_min) AND (p_mortgage_max IS NULL OR mortgage_amount <= p_mortgage_max) as f_mortgage,
    (p_monthly_mortgage_payment_min IS NULL OR monthly_mortgage_payment >= p_monthly_mortgage_payment_min) AND (p_monthly_mortgage_payment_max IS NULL OR monthly_mortgage_payment <= p_monthly_mortgage_payment_max) as f_monthly_mortgage,
    (p_purchase_price_min IS NULL OR purchase_price >= p_purchase_price_min) AND (p_purchase_price_max IS NULL OR purchase_price <= p_purchase_price_max) as f_purchase_price,
    (p_rehab_budget_min IS NULL OR rehab_budget >= p_rehab_budget_min) AND (p_rehab_budget_max IS NULL OR rehab_budget <= p_rehab_budget_max) as f_rehab_budget,
    (p_purchase_closing_date_start IS NULL OR purchase_closing_date >= p_purchase_closing_date_start) AND (p_purchase_closing_date_end IS NULL OR purchase_closing_date <= p_purchase_closing_date_end) as f_purchase_closing_date
  FROM base_projects_with_metrics;

  CREATE TEMP TABLE temp_filtered_projects ON COMMIT DROP AS
  SELECT * FROM row_filter_flags
  WHERE 
    f_global_search AND f_address_search AND f_company AND f_lender AND f_status AND 
    f_investor_capital AND f_equity AND f_leverage AND f_arv AND f_mortgage AND f_monthly_mortgage AND
    f_purchase_price AND f_rehab_budget AND f_purchase_closing_date;

  SELECT jsonb_build_object(
    'total_arv', COALESCE(SUM(after_repair_value), 0),
    'total_equity', COALESCE(SUM(equity), 0),
    'total_investor_capital', COALESCE(SUM(investor_capital), 0)
  ) INTO v_summary FROM temp_filtered_projects;

  SELECT COUNT(*) FROM temp_filtered_projects INTO v_total;
  EXECUTE format(
    'SELECT jsonb_agg(sub) FROM (SELECT *, company_json as company, lender_org_json as lender_org, realtor_org_json as realtor_org, contractor_org_json as contractor, title_company_json as title_company, project_status_json as project_status FROM temp_filtered_projects ORDER BY %s LIMIT $1 OFFSET $2) sub',
    v_order_clause
  ) INTO v_results USING p_limit, p_offset;

  DECLARE
    f_others_expr TEXT := 'f_global_search AND f_address_search AND f_investor_capital AND f_equity AND f_leverage AND f_arv AND f_mortgage AND f_monthly_mortgage AND f_purchase_price AND f_rehab_budget AND f_purchase_closing_date';
  BEGIN
    IF 'company' = ANY(p_facet_columns) THEN
      v_facets := v_facets || jsonb_build_object('company_unique_values', (
        SELECT jsonb_agg(jsonb_build_object('id', id, 'title', name, 'available', c_available, 'total', c_total)) FROM (
          SELECT 
            (company_json->>'id')::uuid as id, 
            company_json->>'name' as name, 
            COUNT(*) FILTER (WHERE f_lender AND f_status AND f_global_search AND f_address_search AND f_investor_capital AND f_equity AND f_leverage AND f_arv AND f_mortgage AND f_monthly_mortgage AND f_purchase_price AND f_rehab_budget AND f_purchase_closing_date) as c_available,
            COUNT(*) as c_total
          FROM row_filter_flags 
          GROUP BY 1, 2 ORDER BY 3 DESC
        ) sub
      ));
    END IF;

    IF 'lender' = ANY(p_facet_columns) THEN
      v_facets := v_facets || jsonb_build_object('lender_unique_values', (
        SELECT jsonb_agg(jsonb_build_object('id', id, 'title', name, 'available', l_available, 'total', l_total)) FROM (
          SELECT 
            (lender_org_json->>'id')::uuid as id, 
            lender_org_json->>'name' as name, 
            COUNT(*) FILTER (WHERE f_company AND f_status AND f_global_search AND f_address_search AND f_investor_capital AND f_equity AND f_leverage AND f_arv AND f_mortgage AND f_monthly_mortgage AND f_purchase_price AND f_rehab_budget AND f_purchase_closing_date) as l_available,
            COUNT(*) as l_total
          FROM row_filter_flags 
          WHERE lender_org_json IS NOT NULL
          GROUP BY 1, 2 ORDER BY 3 DESC
        ) sub
      ));
    END IF;

    IF 'status' = ANY(p_facet_columns) THEN
      v_facets := v_facets || jsonb_build_object('status_unique_values', (
        SELECT jsonb_agg(jsonb_build_object('id', sid, 'title', stitle, 'available', s_available, 'total', s_total)) FROM (
          SELECT 
            (project_status_json->>'id') as sid,
            (project_status_json->>'name') as stitle,
            COUNT(*) FILTER (WHERE f_company AND f_lender AND f_global_search AND f_address_search AND f_investor_capital AND f_equity AND f_leverage AND f_arv AND f_mortgage AND f_monthly_mortgage AND f_purchase_price AND f_rehab_budget AND f_purchase_closing_date) as s_available,
            COUNT(*) as s_total
          FROM row_filter_flags 
          WHERE project_status_json IS NOT NULL
          GROUP BY 1, 2 ORDER BY MIN(COALESCE((project_status_json->>'sort_order')::int, 9999)), 2
        ) sub
      ));
    END IF;
  END;

  RETURN jsonb_build_object(
    'data', COALESCE(v_results, '[]'::jsonb),
    'total', COALESCE(v_total, 0),
    'uniqueValues', v_facets,
    'summary', COALESCE(v_summary, '{"total_arv":0,"total_equity":0,"total_investor_capital":0}'::jsonb),
    'filtered_project_ids', COALESCE((SELECT jsonb_agg(id) FROM temp_filtered_projects), '[]'::jsonb)
  );
END;
$$ LANGUAGE plpgsql;
