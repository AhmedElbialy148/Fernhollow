/**
 * Colored Badge helper — shared across every table that renders a pill for a value
 * (project board, investors, distributions, newsletter tracker, note expirations, etc.).
 *
 * Default background is `'transparent'` (text-only, no pill). A pill is only drawn when
 * the source provides an explicit, non-empty color. The board
 * starts with no colored backgrounds; admins opt into colors per row from
 * /admin-settings/configuration.
 */

import React from 'react'

/**
 * Fallback text colour when no explicit colour is configured.
 *
 * Was `'#000000'`, which is invisible-adjacent on a dark background. Because the default
 * background is `'transparent'` — plain text on the page, no pill — the value was painting
 * near-black text directly onto the dark page. The theme token flips with the theme.
 *
 * Only used when the source supplies no colour. An explicitly configured colour is still
 * honoured verbatim: an admin who picks a colour gets that colour in both themes.
 */
export const DEFAULT_BADGE_TEXT = 'hsl(var(--foreground))'

/** Colours stored as "default black", as opposed to ones an admin picked. */
const DEFAULT_BLACKS = new Set(['#000000', '#111827'])

/**
 * Text colour for a badge drawn with inline styles. Black is the right default on a coloured
 * pill, but with no background the text sits on the page and must follow the theme.
 */
export function badgeTextColor(bg?: string | null, fg?: string | null): string {
  const text = fg?.trim() || '#000000'
  return bg?.trim() === 'transparent' && DEFAULT_BLACKS.has(text) ? DEFAULT_BADGE_TEXT : text
}

/** Render plain text (no pill) when bg === 'transparent'; otherwise a colored pill. */
export function renderColoredBadge(
  label: string,
  bg: string,
  fg: string,
  title?: string,
): React.ReactElement {
  const t = title ?? label
  if (bg === 'transparent') {
    // No pill: the text sits on the page background, so it must follow the theme unless a
    // colour was explicitly configured.
    const isDefault = fg === DEFAULT_BADGE_TEXT || DEFAULT_BLACKS.has(fg)
    return React.createElement(
      'span',
      {
        className: `inline-flex items-center text-xs font-medium max-w-[80%] overflow-hidden${
          isDefault ? ' text-foreground' : ''
        }`,
        style: isDefault ? undefined : { color: fg },
        title: t,
      },
      React.createElement('span', { className: 'truncate' }, label),
    )
  }
  return React.createElement(
    'span',
    {
      className:
        'inline-flex items-center px-3 py-1 rounded-full text-xs font-medium border border-foreground/10 max-w-[80%] overflow-hidden',
      style: { backgroundColor: bg, color: fg },
      title: t,
    },
    React.createElement('span', { className: 'truncate' }, label),
  )
}

export type BadgeValue =
  | string
  | null
  | undefined
  | { label?: string | null; bg?: string | null; fg?: string | null }

/**
 * Convenience: convert a raw cell value (string | object | null) into a badge.
 *
 * Defaults to transparent (no pill) unless `value` is an object with a non-empty `bg`.
 * Pass `fallbackLabel` for the empty/null case ('N/A', 'No address', etc.).
 */
export function renderValueAsBadge(
  value: BadgeValue,
  fallbackLabel: string = 'N/A',
): React.ReactElement {
  if (value === null || value === undefined || value === '') {
    return renderColoredBadge(fallbackLabel, 'transparent', DEFAULT_BADGE_TEXT)
  }
  if (typeof value === 'string') {
    return renderColoredBadge(value, 'transparent', DEFAULT_BADGE_TEXT)
  }
  const bg = (value.bg && value.bg.trim?.()) || 'transparent'
  const fg = (value.fg && value.fg.trim?.()) || DEFAULT_BADGE_TEXT
  const label = value.label || fallbackLabel
  return renderColoredBadge(label, bg, fg)
}
