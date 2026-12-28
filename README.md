# Fernhollow Investment Platform

A web app for running a real estate investment business: property projects, the private investors who fund them, and the interest each investor is owed.

> Portfolio version of a system built for a real client. Fernhollow Property Group is fictional, and every person, company, address and amount in the demo data is invented.

![Dashboard](docs/images/dashboard.png)

| Project board | Investors |
|---|---|
| ![Project board](docs/images/project-board.png) | ![Investors](docs/images/investors.png) |

<!-- TODO: add the live demo link -->
<!-- TODO: add "My role": the parts you personally built. This was a team project. -->

## The problem

A small investment firm raises money from private investors, places it in property projects, and pays interest on different schedules. Tracked by hand, three questions are hard to answer: who gets paid this month and how much, which notes are about to mature, and how much of a property's value is really equity.

## What it does

- **Project board:** table and Kanban views with filters, saved ordering, and live equity and leverage per property
- **Investors:** positions, payment history and a month-by-month timeline for each investor
- **Distributions:** what is due in any period, split between investors and mortgages, with CSV export
- **Note expirations:** upcoming maturities in a table or calendar
- **Permissions:** staff, investors and partners share the same app but see only what they should

## Engineering highlights

**Interest is calculated, not stored.** Paid, due and accrued amounts come from the terms of each note and its transactions, so correcting a date fixes every number at once. The engine handles leap years (ACT/ACT day count), four interest types, and early payments that carry forward across months. See [`lib/monthly-distributions.ts`](lib/monthly-distributions.ts), [`lib/interest-basis.ts`](lib/interest-basis.ts) and [their tests](tests).

**Access is checked at three levels.** Every API route declares its guards, queries are limited to the caller's organizations, and the database refuses the browser's key entirely. See [authorization](docs/architecture/authorization.md).

**Filtering happens in Postgres.** Search, facet counts, sorting and paging run in one [SQL function per screen](prisma/functions), so the browser never downloads the whole portfolio.

The reasoning behind the larger choices is in the [decision records](docs/decisions/README.md).

## Stack

Next.js 16, React 19, TypeScript, Tailwind CSS, Redux Toolkit, TanStack Query, Supabase (Postgres and Auth), Prisma for schema and migrations, Vitest.

## Run it locally

You need Node 22+ and a Supabase project.

```bash
npm install
cp .env.example .env.local   # fill in the Supabase values
npm run db:setup             # tables, SQL functions, demo data
npm run dev
```

Set `NEXT_PUBLIC_DEMO_MODE=true` for one-click sign-in with changes disabled. Full instructions: [setup](docs/guides/setup.md).

```bash
npm test && npm run typecheck
```

## Known limitations

- The distributions report and the investor view treat early payments on monthly notes differently: the SQL report does not yet carry them forward month by month ([details](docs/architecture/monthly-distribution.md)).
- A project with no recorded mortgage is treated as debt-free, which overstates its equity.
- Lint still reports many `any` types, so CI does not enforce it yet.
