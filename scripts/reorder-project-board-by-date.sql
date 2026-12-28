-- Reorder the project board so the newest property sits at the top of every column.
--
-- Why: the Kanban board orders cards by `projects.manual_sorting` (the drag-and-drop
-- position). The CSV importer never set it, so every imported project landed on the
-- column default of 0 — all tied, leaving Postgres free to return them in any order.
-- Expected order: newest always at the top.
--
-- Ordering key: sale date if the property sold, else its closing/purchase date, else when
-- the row was created. Ranked per status column, newest first (0 = top).
--
-- Safe to re-run. It overwrites manual drag positions, so only run it after an import or
-- when the board order is known to be meaningless — not on a board someone has arranged.
--
-- Usage: psql "$DIRECT_URL" -f scripts/reorder-project-board-by-date.sql

BEGIN;

WITH ordered AS (
  SELECT
    p.id,
    ROW_NUMBER() OVER (
      PARTITION BY p.project_status_id
      ORDER BY
        COALESCE(p.sale_date, p.closing_date, p.purchase_closing_date) DESC NULLS LAST,
        p.created_at DESC
    ) - 1 AS rn
  FROM projects p
)
UPDATE projects p
SET manual_sorting = o.rn
FROM ordered o
WHERE o.id = p.id;

COMMIT;
