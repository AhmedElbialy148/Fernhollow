# Change plan: AI assistant

Request: "add an ai chat assistant in the app. the user can ask it questions regarding their properties and other data [...] a simple react agent. each api that a user can do will have a corresponding tool".
Status: approved by the owner on 2026-12-30 (read-only phase); built on 2026-12-30, committed in `d36ee61`. Phase 2 built on 2026-12-31, see the end.
Ceremony: lightweight. One outcome, no schema change, additive API. Phase 2 (tools that change data) is described at the end.

## Baseline (observed at 3994cdb)

- 68 tests pass. There were no API route tests.
- Routes run `defineRoute` → `requireAuth` → `requirePermission` → handler, and each handler limits rows to the caller's orgs. There is no shared service layer, so the route is the only place where row access is decided.
- `requireAuth` refuses every non-GET request in demo mode (`shared/api/guards/rbac.ts`), which would include a chat POST.
- `GET /api/projects` returns all allocations of a shared project to any investor in it. No tool uses it. Fixed on 2026-12-30, after this baseline: `visibleAllocations` in `lib/projects-visibility.ts`, tested in `tests/project-visibility.test.ts`.

## Outcome and exclusions

A signed-in user opens a chat panel on any page and asks about data they can already see. Excluded: changing data, saved conversations, CSV exports, CSV import, auth routes.

## Acceptance

- A1 A question that needs data makes the agent call a tool, and the answer uses the tool's result.
- A2 (negative) An investor's tool calls run with that investor's own access: never as an internal user.
- A3 (negative) A user without a module's `can_view` is not offered its tools, and the route still answers 403 if one is called.
- A4 (negative) No tool sends anything but GET. In demo mode every other write is still refused.
- A5 Contact details and oversized results are removed before the model sees them.
- A6 A tool failure or a model that never stops calling tools ends in a readable reply.
- A7 Every GET route has a tool or a written reason for not having one.

## Design

Each tool calls the existing route handler in process, inside the user's own request. Guards and row limits therefore run unchanged and are never copied.

```mermaid
flowchart LR
  U["Chat panel"] -->|"POST /api/assistant/chat"| R["requireAuth, rate limit, validation"]
  R -->|"401 / 429"| U
  R --> A["createAgent loop, max 8 model calls"]
  A <--> G["Gemini"]
  A --> T["Tool"]
  T -->|"GET, user's session"| H["Existing route handler and its guards"]
  H -->|"403 / 404 as text"| T
  H --> S["Remove contact details, cap size"]
  S --> A
  A -->|"streamed text"| U
```

| File | Change | Proved by |
|---|---|---|
| `lib/assistant/tools.ts` (new) | Tool list, one per read API | A2, A3, A4, A7 |
| `lib/assistant/shape-result.ts` (new) | Strip and cap results | A5 |
| `lib/assistant/agent.ts` (new) | Model, prompt, loop limits | A1, A6 |
| `app/api/assistant/chat/route.ts` (new) | Validation, limits, streaming | A4 |
| `shared/api/guards/rbac.ts` | `requireAuth({ allowInDemo: true })` for the chat route only | A4 |
| `lib/rate-limit.ts` | Optional `failClosed`, so the demo cap holds if the limiter is down | |
| `features/assistant/*` (new), `app/(root)/layout.tsx` | Chat panel | Browser check |

Tests: `tests/assistant.test.ts`. Commands: `npm test`, `npm run typecheck`, `npm run build`.

## Rollout and rollback

Without `GOOGLE_API_KEY` the endpoint answers 503 and nothing else changes, so the key is the switch. Rollback is a revert: no data is written.

## Before phase 2

These write routes check the module permission but not whether the row belongs to the caller: allocation update, delete, bulk update, reallocate and rebase; project close, delete and manual sort. Whether that is reachable depends on which roles outside the internal org hold edit rights. Fix and test it before giving the assistant write tools.

## Added 2026-12-31

- Starter questions for an empty chat (`features/assistant/starter-questions.tsx`), shown by module permission. Each was asked against demo data and its figures compared with the API.
- Speech input (`features/assistant/use-speech-input.ts`). Text lands in the box and is never sent by itself.
- Demo visitors can edit business data (D-08, D-09), tested in `tests/demo-mode.test.ts`. Phase 2 tools would therefore work in the demo.

## Phase 2: changes (2026-12-31)

The items under "Before phase 2" are fixed at their source: `fetchModulePermissions` ignores write rights from roles outside the internal org (D-11, `tests/staff-only-writes.test.ts`).

```mermaid
sequenceDiagram
  participant U as User
  participant B as Chat panel
  participant A as Assistant
  participant R as API route
  U->>B: "Change the status of 9 Elm St"
  B->>A: POST /api/assistant/chat
  A->>R: GET the property and status (user's session)
  A-->>B: Proposed change, nothing saved
  B-->>U: Card with current and new values
  alt Confirm
    B->>R: PUT /api/projects/{id} (normal checks)
    R-->>B: Saved, or the reason it was refused
    B->>B: Open page loads its data again
  else Cancel
    B-->>U: Nothing was changed
  end
```

- P1 Every write route has a change tool or a written reason (`tests/change-tools.test.ts`).
- P2 (negative) The assistant's code imports no write handler and no database client.
- P3 (negative) Someone who can only view is offered no change tools.
- P4 The card shows names and current values read from the database, not from the model.
- P5 The model learns what became of each proposal with the next question.

Also fixed: `GET` and `PUT /api/transactions/[id]` always failed, because they joined tables that payments are not linked to.

Rollback is a revert. No schema change.

## Graph view (2026-12-31)

`lib/assistant/trace.ts` turns LangGraph's task stream into steps; `features/assistant/graph-layout.ts` places the nodes; `graph-view.tsx` draws them. Middleware nodes, which only count model calls, are left out. What went in and out of a node is cut at 4,000 characters and is never more than the user's own access allows. Tests: `tests/assistant-graph.test.ts`.

## Decisions

D-01 to D-14 in [the register](../../decisions/README.md). Open: D-05.
