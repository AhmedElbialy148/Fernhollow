# Reset all badge backgrounds to transparent

Bulk-set `color_bg = 'transparent'` on every Company, Org (contractor/lender/realtor), Title Company, Project Status, and Project. Useful after a CSV import or whenever the DB has drifted to explicit colours and you want the default "plain text" state back.

> See [ADR-0005](../decisions/0005-transparent-default-badges.md) for why transparent is the default.

## When to run

- After [`csv:import`](csv-import.md), to make the new rows explicitly transparent (vs. leaving them at `NULL`, which renders the same but reads less clearly in the DB).
- After importing legacy data that came in with explicit hex colours nobody wants.
- When the board has collected too many colours to be readable.

## How

```bash
npm run badges:reset-to-transparent
```

Output:

```
Connecting to https://<project>.supabase.co
companies: set color_bg='transparent' on 11 row(s)
orgs: set color_bg='transparent' on 95 row(s)
title_companies: set color_bg='transparent' on 64 row(s)
project_statuses: set color_bg='transparent' on 10 row(s)
projects: set color_bg='transparent' on 127 row(s)
Done.
```

## Dry run

To preview the row counts without writing:

```bash
npm run badges:reset-to-transparent -- --dry-run
```

## What it doesn't do

- **Does not touch `color_text`.** Text colour is independent — the renderer falls back to a sensible default when `color_bg` is `'transparent'`.
- **Does not migrate the schema.** `color_bg` is still a `String?` column. The script just writes the literal value `'transparent'` to every row.
- **Does not affect the `StatusBadge` component.** That one uses Tailwind classes from `getStatusBadgeStyle`, not `color_bg`. If you ever want status pills also flat, that's a separate change.

## Files

- `scripts/reset-badge-colors-to-transparent.mjs` — the script (pure ESM, no `tsx` required).
- `components/design/colored-badge.ts` — the shared renderer that interprets the sentinel.

## See also

- [ADR-0005: Transparent default for entity badge backgrounds](../decisions/0005-transparent-default-badges.md)
