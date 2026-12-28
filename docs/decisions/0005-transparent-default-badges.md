# ADR-0005: Transparent default for entity badge backgrounds

- **Status:** accepted
- **Date:** 2026-06-22
- **Supersedes:** —
- **Superseded by:** —

## Context

Several tables in Fernhollow render values (company name, lender, title company, project status) as **coloured pills** — the colour comes from `color_bg` and `color_text` on the corresponding entity row.

Default behaviour before this ADR: rows with no explicit colour rendered with a hardcoded blue (`#96a6cf`). Feedback was that the colour carried no information: most rows should be plain text, with colour chosen only where it matters.

We needed to:

1. Default rows with no `color_bg` to plain text (no pill).
2. Still let admins pick any colour from the existing colour picker.
3. Keep this behaviour consistent across **every** table (project board, investors, monthly distributions, note expirations, newsletter tracker, admin configuration).

## Decision

Treat **`color_bg = 'transparent'`** as a sentinel meaning "no pill — render as plain text". The renderers detect the sentinel and skip the pill chrome (background, border, padding).

Specifically:

- **Hex colour** (`#0066ff`) → render coloured pill.
- **`'transparent'` sentinel** → render text only.
- **`NULL` / empty** → fall back to the renderer's `defaultBg`. In every renderer, the default is **also** `'transparent'` (changed from `'#96a6cf'`).

Concrete changes:

1. **Shared helper** — `components/design/colored-badge.ts` exports `renderColoredBadge(label, bg, fg, title?)` and `renderValueAsBadge(value, fallbackLabel?)`. Every `cellRenderer` across the five tables uses these (replacing ~15 copy-pasted ~20-line blocks).
2. **`SimpleTable`** (admin Configuration page) — hardcoded fallback flipped to `'transparent'`.
3. **`GlassColorInput`** — added a "**None**" checkbox on Background-color inputs that persists `'transparent'` and disables the picker.
4. **Add-* forms** — initial state of `colorBg` is `'transparent'`, so the "None" checkbox starts checked. New entries default to text-only.
5. **Reset script** — `scripts/reset-badge-colors-to-transparent.mjs` bulk-sets `color_bg = 'transparent'` on every existing row across companies, orgs, title_companies, project_statuses, projects.

`color_bg` stays a `String?` in `prisma/schema.prisma` — no migration. The sentinel travels through as a regular string value.

## Consequences

**Positive**

- **Plain-text default** reduces visual noise.
- **Single helper** (`renderValueAsBadge`) is the only place to fix or extend pill behaviour across the app.
- **No DB migration.** The `String?` column accepts the literal `'transparent'` as one valid value among hexes.
- **Existing colour-picker UX preserved.** Admins can still pick any hex.

**Negative**

- **Sentinel-in-a-string** is a bit ugly. A real `show_badge: Boolean` column would be cleaner semantically, but requires a migration and adds another field to every form. Deferred until a stronger reason emerges.
- **Two states are visually identical** — `'transparent'` and `NULL` both render as plain text. A user clearing a colour might end up with either, and they're indistinguishable on screen. Minor.

**Neutral**

- `'transparent'` is a real CSS keyword, so the value also happens to be a valid `backgroundColor` — the renderers handle it explicitly rather than letting CSS do it, mainly to also drop the border / padding / pill shape.
- The `StatusBadge` component (used in the Project Board's Status column and a few other places) still uses Tailwind classes from `getStatusBadgeStyle` rather than the inline `color_bg` path. It is **not** affected by this ADR. If we ever want status pills to also be transparent-by-default, that's a separate change.

## Alternatives considered

- **Boolean `show_badge` column.** Cleanest semantically. Rejected because the sentinel-in-string covers the user-stated need without a migration. Revisit if we ever want "hide the value entirely" (not just "hide the pill").
- **`color_bg = NULL` means transparent.** Would have worked, but the explicit sentinel makes intent unambiguous in the DB (you can `SELECT * WHERE color_bg = 'transparent'`) and avoids the "is `NULL` opt-in or opt-out?" ambiguity for future contributors.
- **Per-table opt-out.** Each table renderer decides its default. Rejected — consistency across the app matters more.
- **Pick "no pill" via a special hex like `#00000000`.** Possible (the existing picker is `HexAlphaColorPicker`), but harder to communicate to admins than a "None" checkbox.

## Links

- [`components/design/colored-badge.ts`](../../components/design/colored-badge.ts)
- [`scripts/reset-badge-colors-to-transparent.mjs`](../../scripts/reset-badge-colors-to-transparent.mjs)
- [`guides/reset-badge-colors.md`](../guides/reset-badge-colors.md)
- Affects: `components/design/{simple-table,colored-badge,color/glass-color-input}.tsx`, `features/{admin-configuration,portfolio-project-board,portfolio-investors,reports-*}/config/table-config.ts`, all `configuration-add-*.tsx`, `project-slider-add-container.tsx`
