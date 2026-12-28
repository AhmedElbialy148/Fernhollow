/**
 * get_investor_orgs_with_facets
 *
 * Investor orgs (org_types contains investor) with first admin member, allocation totals,
 * distinct project counts, and project address lists. Supports global search, per-column
 * name/email/entity-name search, numeric ranges on total invested and project count,
 * multi-select filter on project names (addresses), compound sort, pagination, and
 * project-name facets.
 *
 * Two distinct names per row, do not conflate them:
 *   - `name`         the investing entity / org ("Ellis Holdings LLC")
 *   - `display_name` the org's first admin member, falling back to the org name ("Jordan Ellis")
 * One person is often the contact on several entities, so `display_name` repeats across rows.
 *
 * Returns: { data, total, uniqueValues, summary }
 */

DROP FUNCTION IF EXISTS get_investor_orgs_with_facets;

CREATE OR REPLACE FUNCTION get_investor_orgs_with_facets(
  p_search TEXT DEFAULT NULL,
  p_name_search TEXT DEFAULT NULL,
  p_email_search TEXT DEFAULT NULL,
  p_entity_name_search TEXT DEFAULT NULL,
  -- Multi-select value pickers (Excel-style) for the three text columns.
  p_names TEXT[] DEFAULT NULL,
  p_entity_names TEXT[] DEFAULT NULL,
  p_emails TEXT[] DEFAULT NULL,
  -- Investor-level note expiration range (the dates staff sort and plan against).
  p_note_expiration_from DATE DEFAULT NULL,
  p_note_expiration_to DATE DEFAULT NULL,
  p_org_ids UUID[] DEFAULT NULL,
  p_total_invested_min NUMERIC DEFAULT NULL,
  p_total_invested_max NUMERIC DEFAULT NULL,
  p_projects_count_min BIGINT DEFAULT NULL,
  p_projects_count_max BIGINT DEFAULT NULL,
  p_project_addresses TEXT[] DEFAULT NULL,
  p_limit INT DEFAULT 10,
  p_offset INT DEFAULT 0,
  p_sort_specs JSONB DEFAULT '[{"column":"name","direction":"asc"}]'::jsonb,
  p_facet_columns TEXT[] DEFAULT ARRAY[]::TEXT[]
) RETURNS JSONB AS $$
DECLARE
  v_results JSONB;
  v_total INT;
  v_facets JSONB := '{}'::jsonb;
  v_facet_project JSONB;
  v_facet_name JSONB;
  v_facet_entity JSONB;
  v_facet_email JSONB;
  v_summary JSONB;
  v_sort_specs JSONB := COALESCE(NULLIF(p_sort_specs::text, 'null'), '[{"column":"name","direction":"asc"}]')::jsonb;
  v_order_parts TEXT[] := ARRAY[]::TEXT[];
  -- Tiebreaker is not cosmetic: one contact can front several entities, so display_name
  -- alone is not a total order and LIMIT/OFFSET could drop or repeat rows across pages.
  v_order_tiebreak TEXT := 'name ASC NULLS LAST, id ASC';
  v_order_clause TEXT := 'display_name ASC NULLS LAST, name ASC NULLS LAST, id ASC';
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
        WHEN 'name' THEN 'display_name'
        WHEN 'entityname' THEN 'name'
        WHEN 'entity_name' THEN 'name'
        WHEN 'noteexpirationdate' THEN 'note_expiration_date'
        WHEN 'note_expiration_date' THEN 'note_expiration_date'
        WHEN 'email' THEN 'display_email'
        WHEN 'totalinvested' THEN 'total_invested'
        WHEN 'total_invested' THEN 'total_invested'
        WHEN 'projectscount' THEN 'projects_count'
        WHEN 'projects_count' THEN 'projects_count'
        WHEN 'projectnames' THEN 'first_project_address'
        WHEN 'project_names' THEN 'first_project_address'
        WHEN 'created_at' THEN 'created_at'
        WHEN 'updated_at' THEN 'updated_at'
        ELSE NULL
      END;
      IF v_expr IS NOT NULL THEN
        v_order_parts := v_order_parts || (v_expr || ' ' || v_dir || ' NULLS LAST');
      END IF;
    END LOOP;
    IF array_length(v_order_parts, 1) > 0 THEN
      v_order_clause := array_to_string(v_order_parts, ', ') || ', ' || v_order_tiebreak;
    END IF;
  END IF;

  CREATE TEMP TABLE base_investor_orgs ON COMMIT DROP AS
  WITH org_admin AS (
    SELECT DISTINCT ON (om.org_id)
      om.org_id,
      jsonb_build_object(
        'id', u.id,
        'name', u.name,
        'email', u.email,
        'phone', u.phone,
        'address', u.address,
        'created_at', u.created_at,
        'updated_at', u.updated_at
      ) AS user_json
    FROM org_members om
    INNER JOIN roles r ON r.id = om.role_id AND r.key = 'admin'
    INNER JOIN users u ON u.id = om.user_id
    ORDER BY om.org_id, om.created_at ASC
  ),
  alloc_stats AS (
    -- `total_invested` is the investor's lifetime commitment across every deal.
    -- `total_invested_active` counts only projects whose status is included in ARV, so it
    -- matches the board's Total Investor Capital. The join to projects/statuses exists
    -- solely for that filter; the lifetime figure ignores it.
    SELECT
      a.investor_org_id,
      COALESCE(SUM(a.allocation_amount), 0)::numeric AS total_invested,
      COALESCE(SUM(a.allocation_amount) FILTER (WHERE COALESCE(ps.include_in_arv, true)), 0)::numeric
        AS total_invested_active,
      COUNT(DISTINCT a.project_id)::bigint AS projects_count
    FROM allocations a
    LEFT JOIN projects pr ON pr.id = a.project_id
    LEFT JOIN project_statuses ps ON ps.id = pr.project_status_id
    GROUP BY a.investor_org_id
  ),
  org_project_addresses AS (
    SELECT
      a.investor_org_id AS org_id,
      COALESCE(
        array_agg(DISTINCT p.address ORDER BY p.address) FILTER (WHERE p.address IS NOT NULL AND trim(p.address) <> ''),
        ARRAY[]::text[]
      ) AS project_addresses
    FROM allocations a
    INNER JOIN projects p ON p.id = a.project_id
    GROUP BY a.investor_org_id
  )
  SELECT
    o.id,
    o.name,
    o.created_at,
    o.updated_at,
    o.org_types,
    o.color_bg,
    o.color_text,
    o.note_expiration_date,
    oa.user_json AS admin_user,
    COALESCE(oa.user_json->>'name', o.name) AS display_name,
    COALESCE(oa.user_json->>'email', '') AS display_email,
    COALESCE(ast.total_invested, 0) AS total_invested,
    COALESCE(ast.total_invested_active, 0) AS total_invested_active,
    COALESCE(ast.projects_count, 0)::bigint AS projects_count,
    COALESCE(opa.project_addresses, ARRAY[]::text[]) AS project_addresses,
    (
      SELECT MIN(sub.address)
      FROM unnest(COALESCE(opa.project_addresses, ARRAY[]::text[])) AS sub(address)
    ) AS first_project_address
  FROM orgs o
  LEFT JOIN org_admin oa ON oa.org_id = o.id
  LEFT JOIN alloc_stats ast ON ast.investor_org_id = o.id
  LEFT JOIN org_project_addresses opa ON opa.org_id = o.id
  WHERE EXISTS (SELECT 1 FROM unnest(o.org_types) AS ot WHERE ot::text = 'investor')
    AND (
      p_org_ids IS NULL
      OR cardinality(p_org_ids) = 0
      OR o.id = ANY(p_org_ids)
    );

  CREATE TEMP TABLE row_filter_flags ON COMMIT DROP AS
  SELECT
    b.*,
    (p_search IS NULL OR TRIM(p_search) = '' OR
      b.name ILIKE '%' || p_search || '%' OR
      b.display_name ILIKE '%' || p_search || '%' OR
      (b.display_email <> '' AND b.display_email ILIKE '%' || p_search || '%')
    ) AS f_global_search,
    (p_name_search IS NULL OR TRIM(p_name_search) = '' OR b.display_name ILIKE '%' || p_name_search || '%') AS f_name_search,
    (p_email_search IS NULL OR TRIM(p_email_search) = '' OR b.display_email ILIKE '%' || p_email_search || '%') AS f_email_search,
    (p_entity_name_search IS NULL OR TRIM(p_entity_name_search) = '' OR b.name ILIKE '%' || p_entity_name_search || '%') AS f_entity_name_search,
    (p_names IS NULL OR cardinality(p_names) = 0 OR b.display_name = ANY(p_names)) AS f_names,
    (p_entity_names IS NULL OR cardinality(p_entity_names) = 0 OR b.name = ANY(p_entity_names)) AS f_entity_names,
    (p_emails IS NULL OR cardinality(p_emails) = 0 OR b.display_email = ANY(p_emails)) AS f_emails,
    (p_note_expiration_from IS NULL OR b.note_expiration_date >= p_note_expiration_from) AND
    (p_note_expiration_to IS NULL OR b.note_expiration_date <= p_note_expiration_to) AS f_note_expiration,
    (p_total_invested_min IS NULL OR b.total_invested >= p_total_invested_min) AND
    (p_total_invested_max IS NULL OR b.total_invested <= p_total_invested_max) AS f_total_invested,
    (p_projects_count_min IS NULL OR b.projects_count >= p_projects_count_min) AND
    (p_projects_count_max IS NULL OR b.projects_count <= p_projects_count_max) AS f_projects_count,
    (
      p_project_addresses IS NULL
      OR cardinality(p_project_addresses) = 0
      OR b.project_addresses && p_project_addresses
    ) AS f_project_addresses
  FROM base_investor_orgs b;

  CREATE TEMP TABLE temp_filtered_investor_orgs ON COMMIT DROP AS
  SELECT * FROM row_filter_flags
  WHERE f_global_search AND f_name_search AND f_email_search AND f_entity_name_search
    AND f_names AND f_entity_names AND f_emails AND f_note_expiration
    AND f_total_invested AND f_projects_count AND f_project_addresses;

  SELECT jsonb_build_object(
    'investor_count', COUNT(*)::bigint,
    'total_invested_sum', COALESCE(SUM(total_invested), 0),
    'total_invested_active_sum', COALESCE(SUM(total_invested_active), 0),
    'total_projects_count_sum', COALESCE(SUM(projects_count), 0)
  ) INTO v_summary FROM temp_filtered_investor_orgs;

  SELECT COUNT(*)::int FROM temp_filtered_investor_orgs INTO v_total;

  EXECUTE format($q$
    SELECT COALESCE(jsonb_agg(row_json), '[]'::jsonb)
    FROM (
      SELECT jsonb_build_object(
        'id', id,
        'name', name,
        'created_at', created_at,
        'updated_at', updated_at,
        'org_types', COALESCE((SELECT jsonb_agg(u::text) FROM unnest(org_types) AS u), '[]'::jsonb),
        'color_bg', color_bg,
        'color_text', color_text,
        'note_expiration_date', note_expiration_date,
        'totalInvested', total_invested,
        'totalInvestedActive', total_invested_active,
        'projectsCount', projects_count,
        'projectNames', COALESCE(to_jsonb(project_addresses), '[]'::jsonb),
        'members', CASE WHEN admin_user IS NULL THEN '[]'::jsonb
          ELSE jsonb_build_array(jsonb_build_object(
            'user', admin_user,
            'role', jsonb_build_object('key', 'admin')
          ))
        END
      ) AS row_json
      FROM temp_filtered_investor_orgs
      ORDER BY %s
      LIMIT $1 OFFSET $2
    ) sub
  $q$, v_order_clause)
  INTO v_results
  USING p_limit, p_offset;

  IF p_facet_columns IS NOT NULL AND 'project_names' = ANY(p_facet_columns) THEN
    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', x.addr,
          'title', x.addr,
          'available', (
            SELECT COUNT(*)::int FROM row_filter_flags rf
            WHERE rf.f_global_search AND rf.f_name_search AND rf.f_email_search AND rf.f_entity_name_search
              AND rf.f_names AND rf.f_entity_names AND rf.f_emails
              AND rf.f_total_invested AND rf.f_projects_count AND rf.f_project_addresses
              AND x.addr = ANY(rf.project_addresses)
          ),
          'total', (
            SELECT COUNT(*)::int FROM row_filter_flags rf
            WHERE rf.f_global_search AND rf.f_name_search AND rf.f_email_search AND rf.f_entity_name_search
              AND rf.f_names AND rf.f_entity_names AND rf.f_emails
              AND rf.f_total_invested AND rf.f_projects_count
              AND x.addr = ANY(rf.project_addresses)
          )
        ) ORDER BY x.addr
      ),
      '[]'::jsonb
    )
    INTO v_facet_project
    FROM (SELECT DISTINCT unnest(project_addresses) AS addr FROM base_investor_orgs) x;

    v_facets := v_facets || jsonb_build_object('project_names_unique_values', COALESCE(v_facet_project, '[]'::jsonb));
  END IF;

  -- Scalar text facets (Name / Entity / Email) — Excel-style value pickers.
  -- One GROUP BY pass each rather than the correlated per-value subqueries the project
  -- facet uses: same shape out, but it does not rescan the flag table once per distinct value.
  -- `available` counts rows surviving every filter; `total` ignores this column's own
  -- selection, so a value you already ticked still shows its full population.
  IF p_facet_columns IS NOT NULL AND 'names' = ANY(p_facet_columns) THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'id', v, 'title', v, 'available', av, 'total', tt
           ) ORDER BY v), '[]'::jsonb)
    INTO v_facet_name
    FROM (
      SELECT
        display_name AS v,
        COUNT(*) FILTER (
          WHERE f_global_search AND f_name_search AND f_email_search AND f_entity_name_search
            AND f_names AND f_entity_names AND f_emails AND f_note_expiration
            AND f_total_invested AND f_projects_count AND f_project_addresses
        )::int AS av,
        COUNT(*) FILTER (
          WHERE f_global_search AND f_name_search AND f_email_search AND f_entity_name_search
            AND f_entity_names AND f_emails AND f_note_expiration
            AND f_total_invested AND f_projects_count AND f_project_addresses
        )::int AS tt
      FROM row_filter_flags
      WHERE display_name IS NOT NULL AND TRIM(display_name) <> ''
      GROUP BY display_name
    ) s;

    v_facets := v_facets || jsonb_build_object('name_unique_values', COALESCE(v_facet_name, '[]'::jsonb));
  END IF;

  IF p_facet_columns IS NOT NULL AND 'entity_names' = ANY(p_facet_columns) THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'id', v, 'title', v, 'available', av, 'total', tt
           ) ORDER BY v), '[]'::jsonb)
    INTO v_facet_entity
    FROM (
      SELECT
        name AS v,
        COUNT(*) FILTER (
          WHERE f_global_search AND f_name_search AND f_email_search AND f_entity_name_search
            AND f_names AND f_entity_names AND f_emails AND f_note_expiration
            AND f_total_invested AND f_projects_count AND f_project_addresses
        )::int AS av,
        COUNT(*) FILTER (
          WHERE f_global_search AND f_name_search AND f_email_search AND f_entity_name_search
            AND f_names AND f_emails AND f_note_expiration
            AND f_total_invested AND f_projects_count AND f_project_addresses
        )::int AS tt
      FROM row_filter_flags
      WHERE name IS NOT NULL AND TRIM(name) <> ''
      GROUP BY name
    ) s;

    v_facets := v_facets || jsonb_build_object('entity_name_unique_values', COALESCE(v_facet_entity, '[]'::jsonb));
  END IF;

  IF p_facet_columns IS NOT NULL AND 'emails' = ANY(p_facet_columns) THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'id', v, 'title', v, 'available', av, 'total', tt
           ) ORDER BY v), '[]'::jsonb)
    INTO v_facet_email
    FROM (
      SELECT
        display_email AS v,
        COUNT(*) FILTER (
          WHERE f_global_search AND f_name_search AND f_email_search AND f_entity_name_search
            AND f_names AND f_entity_names AND f_emails AND f_note_expiration
            AND f_total_invested AND f_projects_count AND f_project_addresses
        )::int AS av,
        COUNT(*) FILTER (
          WHERE f_global_search AND f_name_search AND f_email_search AND f_entity_name_search
            AND f_names AND f_entity_names AND f_note_expiration
            AND f_total_invested AND f_projects_count AND f_project_addresses
        )::int AS tt
      FROM row_filter_flags
      WHERE display_email IS NOT NULL AND TRIM(display_email) <> ''
      GROUP BY display_email
    ) s;

    v_facets := v_facets || jsonb_build_object('email_unique_values', COALESCE(v_facet_email, '[]'::jsonb));
  END IF;

  RETURN jsonb_build_object(
    'data', COALESCE(v_results, '[]'::jsonb),
    'total', COALESCE(v_total, 0),
    'uniqueValues', v_facets,
    'summary', COALESCE(v_summary, '{"investor_count":0,"total_invested_sum":0,"total_invested_active_sum":0,"total_projects_count_sum":0}'::jsonb)
  );
END;
$$ LANGUAGE plpgsql;
