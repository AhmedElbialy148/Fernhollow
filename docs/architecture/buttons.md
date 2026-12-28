# Buttons

`components/design/primary-button.tsx` is the app's single button primitive. Pick a
**variant**; do not hand-roll colours.

```tsx
<PrimaryButton onClick={save} variant="primary">Save</PrimaryButton>
<PrimaryButton onClick={close} variant="secondary" size="sm">Cancel</PrimaryButton>
<PrimaryButton onClick={remove} variant="danger">Delete</PrimaryButton>
```

## Variants

| Variant | Use for | Fill | Contrast (light / dark) |
|---|---|---|---|
| `primary` *(default)* | The main action in a view | `bg-primary` + `text-primary-foreground` | 8.4:1 / 5.7:1 |
| `secondary` | Alternative or dismissive — Cancel, Close, Add row | `bg-muted` + border | 18.2:1 / 14.5:1 |
| `danger` | Destructive and irreversible | `bg-destructive-strong` | 6.4:1 / 7.1:1 |
| `ghost` | Low-emphasis, dense toolbars | transparent, hover fill | inherits `foreground` |

All measured against **WCAG AA for normal text (4.5:1)**, because labels render at 12–14px.

## Two decisions worth knowing

**`primary` is not the accent colour.** The obvious choice was `tertiary` (the muted blue
used for badges and nav highlights), but white on `223 37% 60%` is only **3.3:1** — it fails
AA. `primary` (`218 7% 30%`) reaches 8.4:1. The accent stays for badges and highlights;
buttons use the darker token.

**`destructive-strong` exists only for filled surfaces.** Plain `--destructive` under white
is ~3.8:1. `--destructive-strong` is a darker red added for button fills; keep using plain
`--destructive` for error *text*, which sits on the page background and is already legible.

## The `buttonClassName` escape hatch

Still supported, for genuinely bespoke buttons and for layout-only classes:

```tsx
<PrimaryButton variant="primary" buttonClassName="whitespace-nowrap">Add project</PrimaryButton>
```

If it supplies a background, text colour or border, the variant omits its own equivalent.
That is deliberate: Tailwind utilities of equal specificity resolve by **stylesheet order**,
not by their order in the class attribute, so simply appending an override would not
reliably win. See `mergeVariantClasses`.

Reserve it for layout. If you find yourself passing colours, the variant set is probably
missing a case — add one there instead, so the next screen inherits the fix.

## History

The component originally shipped with **no default colours at all**: it applied only
whatever `buttonClassName` a caller passed. Callers that passed none rendered as unstyled
text with no background or border, and the rest each invented their own palette — 13
distinct combinations across 56 call sites, including four different ways of writing
"primary" and four of writing "secondary". Those were consolidated into the variants above;
the only surviving overrides are layout-only (`whitespace-nowrap`, `mt-2`).
