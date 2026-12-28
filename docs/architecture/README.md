# Architecture

How Fernhollow fits together.

## Diagrams (C4)

- **[Context (Level 1)](c4/01-context.md)** — Fernhollow as one box, plus users and external systems.
- **[Containers (Level 2)](c4/02-containers.md)** — the runnable units inside Fernhollow.
- **Components (Level 3)** — `c4/components/` (per container, on demand). None drawn yet.

## Explanations

Discursive write-ups of how specific pieces work. Read these to *understand*; reach for [guides/](../guides/) when you want to *do*.

- **[Authorization](authorization.md)** — multi-tenant org model, roles, module permissions, server-side checks, client-side gates.
- **[Allocations & the distribution engine](allocations.md)** — how investor positions flow from CSV → DB → API → UI, and where `paid_to_date` / `amount_due` come from.
- **[Monthly distribution: carry-forward](monthly-distribution.md)** — the `covered_amount` + cron design that prevents the period-boundary bug.
- **[Admin create modals](admin-create-modals.md)** — the shared "create from empty dropdown search" pattern across project board and investors.

## How this folder differs from `decisions/`

- **Architecture explanations** describe how things *are*. Mutable. Reflect the current code.
- **Decisions (ADRs)** describe *why* something was chosen at a point in time. Immutable once accepted; superseded, never edited.

When you change the architecture, update the explanation file **and** write a new ADR if the decision is non-obvious.
