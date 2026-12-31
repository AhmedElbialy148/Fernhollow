# REST API reference

The API is co-hosted with the Next.js app under `app/api/`. Every route runs auth + permission gates (see [authorization](../architecture/authorization.md)).

## Conventions

- **Base path:** `/api/` (relative to the deployed URL).
- **Auth:** Supabase session cookie. Identity is never read from a header.
- **Errors:**
  - `401 Unauthorized` — no valid session.
  - `403 Forbidden` — session valid, module/row permission missing.
  - `400 Bad Request` — body or query param invalid.
  - `404 Not Found` — referenced row doesn't exist (or visibility filtered it out).
  - `409 Conflict` — usually a delete blocked by FK (with a `relatedProjects` / similar list).
  - `429 Too Many Requests` — auth routes are rate limited.
  - `500` — anything else; check the server log.
- **List responses** wrap the data with pagination: `{ data: [...], total, page, limit, totalPages }`.

## Routes

### Auth

| Route                          | Methods | Purpose                                                              |
|--------------------------------|---------|----------------------------------------------------------------------|
| `/api/auth/login`              | POST    | Supabase `signInWithPassword` + bootstrap Redux state.               |
| `/api/auth/demo-login`         | POST    | One-click persona sign-in. 404 unless demo mode is on.               |
| `/api/auth/logout`             | POST    | Clear session.                                                       |
| `/api/auth/forgot-password`    | POST    | Send reset email.                                                    |
| `/api/auth/reset-password`     | POST    | Apply new password.                                                  |

### Users

| Route                  | Methods         | Purpose                                                                |
|------------------------|-----------------|------------------------------------------------------------------------|
| `/api/users`           | GET, POST       | List users, create one with org membership.                            |
| `/api/users/[id]`      | GET, PUT, DELETE| Single user.                                                           |
| `/api/users/me`        | GET, PATCH      | Current user (profile, avatar). PATCH includes pre-signed S3 upload.   |
| `/api/org-members`     | GET, POST, DELETE | Membership rows.                                                     |
| `/api/roles`           | GET             | All roles (small static list).                                         |

### Orgs / companies / title companies

| Route                                      | Methods           | Purpose                                                  |
|--------------------------------------------|-------------------|----------------------------------------------------------|
| `/api/orgs`                                | GET, POST         | List orgs by type, create one.                           |
| `/api/orgs/[id]`                           | GET, PUT, DELETE  | Single org. DELETE 409s with related projects if blocked.|
| `/api/orgs/investors-with-facets`          | GET               | Faceted investor list (server-side filter + pagination). |
| `/api/companies`                           | GET, POST         | List + create.                                           |
| `/api/companies/[id]`                      | GET, PUT, DELETE  | Single company. DELETE 409s with related projects.       |
| `/api/title-companies`                     | GET, POST         | List + create.                                           |
| `/api/title-companies/[id]`                | GET, PUT, DELETE  | Single. DELETE 409s with related projects.               |
| `/api/project-statuses`                    | GET, POST         | List sorted by `sort_order`, create.                     |
| `/api/project-statuses/[id]`               | GET, PUT, DELETE  | Single. PUT can set `is_default: true` (clears others).  |
| `/api/project-statuses/reorder`            | POST              | Bulk reorder via `{ orderedIds: string[] }`.             |

### Projects

| Route                                  | Methods          | Purpose                                                        |
|----------------------------------------|------------------|----------------------------------------------------------------|
| `/api/projects`                        | GET, POST        | List (simple), create.                                         |
| `/api/projects/[id]`                   | GET, PUT, DELETE | Single. GET embeds `project_status`, `lender_org`, etc.        |
| `/api/projects/with-facets`            | GET              | Paginated faceted project list. Calls `get_projects_with_facets` RPC. Supports CSV export via `export_as=csv`. |
| `/api/projects/[id]/close`             | POST             | Mark a project closed; sets `closing_date`.                    |
| `/api/projects/manual-sort`            | POST             | Persist Kanban drag-and-drop order.                            |

### Allocations & transactions

| Route                                  | Methods          | Purpose                                                        |
|----------------------------------------|------------------|----------------------------------------------------------------|
| `/api/allocations`                     | GET, POST        | List (paginated, filterable), create (one or many).            |
| `/api/allocations/[id]`                | GET, PUT, DELETE | Single. Response includes derived fields (paid_to_date, etc.). |
| `/api/allocations/bulk`                | POST             | Bulk create.                                                   |
| `/api/allocations/facets`              | GET              | Facets for the allocations list page.                          |
| `/api/allocations/distributions`       | GET              | Distributions report rows (uses `get_distributions_with_facets` RPC). |
| `/api/transactions`                    | GET, POST        | List, create. Visibility filtered by org membership.           |
| `/api/transactions/[id]`               | GET, PUT, DELETE | Single transaction.                                            |

### Dashboard & reports

| Route                  | Methods | Purpose                                                                       |
|------------------------|---------|-------------------------------------------------------------------------------|
| `/api/dashboard`       | GET     | Pre-aggregated dashboard summary. Filterable by `company`, `investor`, `project`. |

### AI assistant

| Route | Methods | Purpose |
|---|---|---|
| `/api/assistant/chat` | POST | Answers a question about the caller's data, or proposes a change that the browser sends to the normal route once the user confirms it. Body `{ messages: [{ role, content, changes? }] }`. Streams newline-delimited JSON events (`lib/assistant/types.ts`). Staff, and everyone in demo mode, also get a `step` event as each graph node starts and finishes, for the chat's Graph view. Stores nothing, rate limited, 503 without `GOOGLE_API_KEY`. |

A new GET route needs a tool in `lib/assistant/tools.ts`, or an entry in the exclusion list in `tests/assistant.test.ts`. A new write route needs one in `lib/assistant/change-tools.ts`, or an entry in the list in `tests/change-tools.test.ts`.

### Admin

| Route                          | Methods | Purpose                                                                |
|--------------------------------|---------|------------------------------------------------------------------------|
| `/api/admin/csv-import`        | POST    | Destructive wipe + import. `Content-Type: application/json` ⇒ bundled mode (reads from `CSVs/`); `multipart/form-data` ⇒ upload mode. **system admin only.** |

### Cron

| Route                                              | Methods | Purpose                                                              |
|----------------------------------------------------|---------|----------------------------------------------------------------------|
| `/api/crons/cover-distribution-transactions`       | —       | **Not implemented.** Designed in `docs/architecture/monthly-distribution.md` §2.3 but never built; no route exists. |

## Computed fields on `Allocation`

Every list/get/create response runs through `mapAllocationsVariables`. The client `Allocation` type (`lib/types.ts`) reflects these:

| Field                     | Type     | Source                                        |
|---------------------------|----------|-----------------------------------------------|
| `distributed_to_date`     | number   | `computeAllocationDistribution.paidToDate`    |
| `accrued_interest_gross`  | number   | gross accrual to effective end                |
| `accrued_interest`        | number   | `max(0, accruedInterest - paidToDate)`        |
| `amount_due`              | number   | `computeAllocationDistribution.amountDue`     |
| `current_investment`      | number   | `allocation_amount + accrued_interest`        |
| `months`                  | array    | per-month breakdown (monthly term only)       |
| `days_left`               | number   | days from today to `note_maturity_date`       |

See [allocations.md](../architecture/allocations.md) for how the engine works.

## See also

- [Authorization](../architecture/authorization.md) — who can call what.
- [Allocations](../architecture/allocations.md) — the financial-math engine.
- [CSV → DB mapping](csv-to-db-mapping.md) — when an API route doesn't exist, the data probably came from a CSV.
