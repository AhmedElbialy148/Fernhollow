# Architecture Decision Records (ADRs)

Decisions made — captured **after** the decision so future engineers can understand why.

## Index

| #   | Status   | Title                                                                                          | Date       |
|-----|----------|------------------------------------------------------------------------------------------------|------------|
| 0001 | accepted | [Supabase + Prisma dual stack](0001-supabase-and-prisma-dual-stack.md)                          | 2026-06-22 |
| 0002 | accepted | [Org-based multi-tenant authorization](0002-org-based-multi-tenant-authorization.md)            | 2026-06-22 |
| 0003 | accepted | [Distribution numbers via runtime computation](0003-monthly-distribution-via-runtime-computation.md) | 2026-06-22 |
| 0004 | accepted | [CSV importer as both admin API route and CLI](0004-csv-importer-as-cli-and-admin-route.md)     | 2026-06-22 |
| 0005 | accepted | [Transparent default for entity badge backgrounds](0005-transparent-default-badges.md)          | 2026-06-22 |

## Rules

- **One decision per ADR.** If two decisions are tangled, write two and cross-link.
- **Immutable once accepted.** To change, write a new ADR with `Status: supersedes ADR-NNNN` and mark the old one `superseded by`.
- **No "we'll think about this later" ADRs.** Undecided means no ADR yet.
- **Link the ADR from any code or docs the decision affects.**

## Template

Mandatory sections: Status, Context, Decision, Consequences (positive / negative / neutral), Alternatives considered.
