# Admin configuration entities: reusable create modal from dropdowns

**Purpose:** Open a shared **instructions-style modal** (`InstructionsModalListings`) when a user chooses "create" from an empty search in `DropdownSelect`, reusing the same add forms as **Admin Configuration**. Entity scope: **companies**, **lenders**, **realtors**, **contractors**, **title companies** (no **projects** in this flow).

**Decisions (locked in for implementation):**

- **Dropdown:** Do **not** clear the search term when triggering the external create flow (so the typed query remains visible until the user finishes or dismisses the modal).
- **Admin configuration page:** Continues to use **`RightSlider`** for add flows; this modal is for **other surfaces** (e.g. project board sliders) unless we explicitly choose otherwise later.
- **Forms:** Pass **`initialName`** (from the dropdown search string) into the relevant add form (e.g. title company).

---

## New folder: `configuration-create-modal/`

All paths are under:

`features/admin-configuration/components/configuration-create-modal/`

### `types.ts`

- Defines **`ConfigurationEntityCreateMode`**: `'companies' | 'lenders' | 'realtors' | 'contractors' | 'titleCompanies'`.
- Shared **TypeScript** types for props: modal + form-by-mode renderer (`onSuccess`, `onCancel`, **`initialName`**, and room for future **`initialValues`**).

### `mode-metadata.tsx`

- Map each mode to **`headerText`**, **`descriptionText`**, and **icon** (Lucide) for `InstructionsModalListings`.
- Keeps copy and icons out of consumer pages so project board and admin stay thin.

### `configuration-add-form-by-mode.tsx`

- Single **switch** mirroring `renderAddForm` branches in admin `index.tsx`, **excluding `projects`**:

  | Mode | Component |
  |------|-----------|
  | `companies` | `ConfigurationAddCompany` |
  | `lenders` / `contractors` | `ConfigurationAddOrg` with the correct `orgType` |
  | `realtors` | `ConfigurationAddRealtor` |
  | `titleCompanies` | `ConfigurationAddTitleCompany` |

- Forwards **`onSuccess`**, **`onCancel`**, **`initialName`**, and **`onEntityCreated`**.

### `configuration-create-instructions-modal.tsx`

- **Public reusable component** with controlled visibility (`showModal` / `setShowModal`).
- Composes **`InstructionsModalListings`** + **`configuration-add-form-by-mode`** for the given **`mode`**.
- Pulls title / description / icon from **`mode-metadata`**.
- Renders via `createPortal(..., document.body)` with overlay `z-[220]` so it is viewport-fixed above `RightSlider`.
- **`onSuccess`** / **`onEntityCreated`**: callbacks for parents (refetch, close modal, "new item" badge tracking).

### `index.ts`

- Barrel exports: modal, form-by-mode, and types.

---

## Page-neutral hook: `useEntityPickers`

`hooks/useEntityPickers.ts` — single hook that any page can import to get entity dropdown data and the create-modal wiring.

**Returns:**

```ts
{
  titleCompanies: { items: DropdownItem[], isItemNew: (item) => boolean },
  // future: companies, lenders, realtors, contractors (same shape)
  openCreateModal: (mode: ConfigurationEntityCreateMode, query: string) => void,
  createModal: { open, mode, initialName, setOpen, onSuccess, onEntityCreated },
}
```

**Internally manages:**

- API hooks + `useEffect` load on mount per entity
- Refetch-by-mode map (called by `createModal.onSuccess` after a form submit)
- Shared "New" badge TTL map (updated by `createModal.onEntityCreated`)
- Single modal state (`open`, `mode`, `initialName`)

**Adding a new entity (5 steps across 5 files):**

1. **Add form** (`configuration-add-*.tsx`) — update `onSuccess` signature to pass back the created record `{ id }`.
2. **Form-by-mode switch** (`configuration-add-form-by-mode.tsx`) — wire `onEntityCreated` in the new entity's case so the "New" badge gets the id.
3. **Hook** (`useEntityPickers.ts`) — add API hook call, items state, load effect, refetch callback, refetchByMode entry, and return the new `EntityPickerSlice`.
4. **Edit slider** (`project-slider-edit-container.tsx`) — destructure the new picker, replace local state/effect, add `onRequestCreateForm`, `closeOnClickOutside={false}`, `isItemNew`.
5. **Add slider** (`project-slider-add-container.tsx`) — same as edit slider.

---

## Extended files

| Path | Change |
|------|--------|
| `features/admin-configuration/components/configuration-add-title-company.tsx` | Accepts **`initialName`**; syncs into local state. `onSuccess` passes the created record so the hook can track its id. |
| `features/admin-configuration/components/configuration-add-company.tsx` | Accepts **`initialName`**; includes **`ConfigurationFormColorFields`** for `color_bg` / `color_text`. |
| `features/admin-configuration/components/configuration-add-org.tsx` | Accepts **`initialName`**; includes **`ConfigurationFormColorFields`**. |
| `features/admin-configuration/components/configuration-add-realtor.tsx` | Accepts **`initialName`**; includes **`ConfigurationFormColorFields`**. |
| `features/admin-configuration/index.tsx` | `renderAddForm()` delegates to **`ConfigurationAddFormByMode`** for the five entity types — still rendered inside **`RightSlider`**. |
| `features/portfolio-project-board/components/project-slider-edit-container.tsx` | Calls **`useEntityPickers()`**; wires `titleCompanyPicker.items` to the dropdown, `openCreateModal('titleCompanies', q)` to `onRequestCreateForm`, and spreads `createModal` props into **`ConfigurationCreateInstructionsModal`**. |
| `features/portfolio-project-board/components/project-slider-add-container.tsx` | Same pattern as edit container. |
| `features/portfolio-investors/components/allocation-form-section.tsx` | Company list and create flow come from parent: **`companyItems`**, **`onRequestCreateCompany`**, **`isCompanyNew`** (no local `useCompanies`). |
| `features/portfolio-investors/components/investor-slider-add-container.tsx` | **`useEntityPickers()`** + **`ConfigurationCreateInstructionsModal`**; passes company picker props into **`AllocationFormSection`**. |
| `features/portfolio-investors/components/investor-slider-edit-container.tsx` | Same as add container. |
| `features/portfolio-investors/components/allocation-edit-slider.tsx` | **`useEntityPickers()`** for company dropdown + shared create modal. |
| `features/admin-configuration/components/configuration-form-color-fields.tsx` | Shared `GlassColorInput` pair used by all admin add and edit detail forms. |
| `components/design/multi-select-2/dropdown-select.tsx` | **`onRequestCreateForm?: (query: string) => void`** — no loading state, search is not cleared. Takes precedence over `onCreateNew`. **`clearSearchAfterCreate?: boolean`** (default `true`) controls whether `onCreateNew` clears the search. |
| `app/api/companies/route.ts`, `app/api/orgs/route.ts`, `app/api/title-companies/route.ts` | POST handlers accept and persist `color_bg` / `color_text`. |

---

## Consumer wiring pattern

Any page that needs entity dropdowns with create-from-empty-search:

```tsx
const { titleCompanies, openCreateModal, createModal } = useEntityPickers()

// In the dropdown:
<DropdownSelect
  items={titleCompanies.items}
  onRequestCreateForm={(q) => openCreateModal('titleCompanies', q)}
  isItemNew={titleCompanies.isItemNew}
  ...
/>

// Once, anywhere in the component tree:
<ConfigurationCreateInstructionsModal
  showModal={createModal.open}
  setShowModal={createModal.setOpen}
  mode={createModal.mode}
  initialName={createModal.initialName}
  onSuccess={createModal.onSuccess}
  onEntityCreated={createModal.onEntityCreated}
/>
```

---

## Flow diagram

```
User types in DropdownSelect, no results found
                    |
                    v
      "Add <search term>" button shown
                    |
                    v
        onRequestCreateForm(query)
                    |
                    v
    openCreateModal('titleCompanies', query)    <-- useEntityPickers
                    |
                    v
          Sets modal state: open=true,
          mode='titleCompanies',
          initialName=query
                    |
                    v
  ConfigurationCreateInstructionsModal renders   <-- createPortal to document.body
                    |
                    v
        mode-metadata provides header,
        description, icon
                    |
                    v
     ConfigurationAddFormByMode switches
     on mode to render the correct form
                    |
                    v
        Form prefilled with initialName
                    |
                    |--- User cancels ---> modal closes
                    |
                    v
            User submits form
                    |
                    +---> API POST (e.g. /api/title-companies)
                    |
                    v
          onEntityCreated({ mode, record: { id } })
                    |
                    +---> markCreatedAt(id)        "New" badge TTL starts
                    |
                    v
            onSuccess()
                    |
                    +---> refetchByMode[mode]()    dropdown items refreshed
                    |
                    v
          Modal closes, dropdown now
          includes the new item with
          a "New" badge (120s TTL)
```

---

## File structure

```
hooks/
  useEntityPickers.ts              <-- page-neutral hook (items, modal state, refetch, badge)
  index.ts                         <-- re-exports useEntityPickers

components/design/
  multi-select-2/
    dropdown-select.tsx            <-- onRequestCreateForm, clearSearchAfterCreate props
  color/
    glass-color-input.tsx          <-- base color picker

features/admin-configuration/
  index.tsx                        <-- admin page (uses RightSlider, delegates to AddFormByMode)
  components/
    configuration-form-color-fields.tsx   <-- shared color_bg + color_text input pair
    configuration-add-company.tsx         <-- add form (accepts initialName, colors)
    configuration-add-org.tsx             <-- add form for lenders/contractors
    configuration-add-realtor.tsx         <-- add form (accepts initialName, colors)
    configuration-add-title-company.tsx   <-- add form (accepts initialName, colors, returns created record)
    configuration-company-details.tsx     <-- edit form (uses color fields)
    configuration-org-details.tsx         <-- edit form (uses color fields)
    configuration-realtor-details.tsx     <-- edit form (uses color fields)
    configuration-title-company-details.tsx  <-- edit form (uses color fields)

    configuration-create-modal/
      types.ts                     <-- ConfigurationEntityCreateMode, payload & prop types
      mode-metadata.tsx            <-- header, description, icon per mode
      configuration-add-form-by-mode.tsx   <-- switch(mode) -> correct add form
      configuration-create-instructions-modal.tsx  <-- portal modal shell
      index.ts                     <-- barrel exports

features/portfolio-project-board/
  components/
    project-slider-edit-container.tsx   <-- uses useEntityPickers + modal
    project-slider-add-container.tsx    <-- uses useEntityPickers + modal

app/api/
  companies/route.ts               <-- POST accepts color_bg, color_text
  orgs/route.ts                    <-- POST accepts color_bg, color_text
  title-companies/route.ts         <-- POST accepts color_bg, color_text
```

---

## Summary

- **`features/admin-configuration/components/configuration-create-modal/`** — types, mode metadata, form-by-mode switch, instructions modal wrapper, barrel `index.ts`.
- **`hooks/useEntityPickers.ts`** — single page-neutral hook for all entity dropdown items + create-modal orchestration. Any page imports `useEntityPickers()`, destructures the entity slices it needs, and wires `openCreateModal` / `createModal` to the modal component.
- **Admin page** keeps **`RightSlider`** for add flows; other surfaces use **`ConfigurationCreateInstructionsModal`**.
- **Do not clear** search after triggering external create from the dropdown.
- **Shared colors:** `ConfigurationFormColorFields` used by all admin add and edit detail forms; POST routes persist `color_bg` / `color_text`.
