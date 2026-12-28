# CSV to database mapping

What the CSV importer (`lib/csv-import/`) reads and where it goes. Files are matched by name prefix.

| File | Writes to | Role |
|---|---|---|
| `Job_Board` | `projects`, `companies`, `project_statuses`, `title_companies`, lender `orgs` | Processed first. The only file that creates projects. |
| `Investing_Entities` | investor `orgs`, `users`, `org_members` | One org per entity; its primary contact becomes the org admin. |
| `Contacts` | `users` | Adds phone and email to people already created. |
| `Active_Investments` | `projects` | Adds start and end dates to projects matched by address. |
| `Positions` | `allocations` | One row per investor position. |
| `Contributions` | `allocations.investment_date` | The only source of the accrual start date. |
| `Distributions` | nothing | Accepted for reference. Payouts are computed, not imported. |

## Key columns

| CSV column | Database column | Notes |
|---|---|---|
| Job Board `Name` | `projects.address` | Match key for every other file. |
| Job Board `Section/Column` | `project_statuses.name` | One status per distinct value. |
| Job Board `Purchase Price`, `Rehab Budget`, `ARV` | `purchase_price`, `rehab_budget`, `after_repair_value` | |
| Job Board `Owner` | `companies.name` | Blank becomes "Unknown Company". |
| Positions `Investment` | `allocations.project_id` | Fuzzy address match. |
| Positions `Investing Entity` | `allocations.investor_org_id` | |
| Positions `Committed`, else `Contributed` | `allocation_amount` | |
| Positions `Membership` | rate, `investment_type`, `payment_term` | Parsed from text. |
| Contributions `Effective Date` | `allocations.investment_date` | Falls back to `Received Date`. |

## Matching contributions to positions

The export has no usable ids, so positions and contributions join on investment, entity and amount. `lib/csv-import/contributions.ts` narrows in three passes, largest position first:

1. a single contribution equal to the position's amount
2. two contributions that sum to it
3. the last unmatched position takes the remaining tranches

A position with no match imports with a null date and is reported. It accrues nothing until a date is entered; guessing one from the project's dates was tried and overstated interest.
