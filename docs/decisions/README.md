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

## Decision register

Smaller or still-open choices. A choice that needs its options explained gets an ADR, linked from its row.

### Open

| ID | Question | Blocks |
|---|---|---|
| D-05 | AI assistant: move the Gemini key to a billing-enabled Google project before real investor data is used? On the free tier Google may use what is sent, human reviewers may read it, and its terms say not to submit confidential or personal data. | Using the assistant with real investor data. Demo data is unaffected |

### Made

| ID | Choice | Decided by | Date | Why |
|---|---|---|---|---|
| D-01 | AI assistant uses Google Gemini. `ASSISTANT_MODEL` sets the model, default `gemini-3.5-flash-lite` | Owner | 2026-12-30 | A key already exists and the model has a free tier |
| D-02 | AI assistant reads first. Tools that change data come in a second phase, each behind a Confirm click | Owner | 2026-12-30 | Several write routes check the module permission but not row ownership, which must be fixed first |
| D-03 | AI assistant works in the public demo with strict limits, read-only | Owner | 2026-12-30 | Visitors can see the feature without unlimited cost |
| D-04 | Conversations are not saved | Owner | 2026-12-30 | No schema change and no stored financial conversations |
| D-06 | Emails, phone numbers and home addresses are removed before data reaches the model | AI default | 2026-12-30 | Follows from D-05. One list to change, in `lib/assistant/shape-result.ts` |
| D-08 | Demo visitors can edit and delete business data; a daily reseed restores it | Owner | 2026-12-31 | Visitors can try the whole app |
| D-09 | In the demo, accounts, roles, passwords and creating organizations stay locked | AI default | 2026-12-31 | They create or change sign-ins, which the reseed does not remove |
| D-10 | Speech input uses the browser's speech recognition. Button hidden where unsupported | AI default | 2026-12-31 | Free, live text and no audio through our server. Chrome sends the audio to Google |
| D-07 | Limits: demo 15 messages per hour per visitor and 300 per day in total, otherwise 60 per hour per user | AI default | 2026-12-30 | Constants in `app/api/assistant/chat/route.ts` |
