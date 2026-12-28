# Setup

You need Node 22+ and a Supabase project, either hosted or local through the [Supabase CLI](https://supabase.com/docs/guides/local-development).

```bash
npm install
cp .env.example .env.local   # then fill it in
npm run db:setup             # tables, SQL functions, demo data
npm run dev
```

| Variable | Needed for |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Auth |
| `SUPABASE_SECRET_KEY` | All data access. Server only. |
| `DIRECT_URL` | Migrations, SQL functions and the seed. Use the **Session pooler** string (port 5432); the direct one needs IPv6, and the transaction pooler (6543) can break migrations. |
| `NEXT_PUBLIC_DEMO_MODE` | `true` shows one-click sign-in and refuses every write |
| `SEED_USER_PASSWORD` | Password for the two seeded accounts, if you want to sign in normally |
| `NEXT_PUBLIC_SYSTEM_ADMIN_EMAIL` | Who may use the CSV import page. Unset means nobody. |
| `SUPABASE_S3_*` | Avatar uploads |
| `GAS_WEB_URL`, `NEXT_PUBLIC_APP_URL` | Password reset emails, sent by the Apps Script in `gas/` |

To use the app with editing enabled, leave demo mode off, set `SEED_USER_PASSWORD`, run `npm run db:seed -- --reset`, and sign in as `admin@fernhollow.example`.

## Hosting the demo

Set the variables above in your host with `NEXT_PUBLIC_DEMO_MODE=true`. In Supabase, turn off public sign-ups. Seed dates are relative to the day you run the seed, so run `npm run db:seed -- --reset` now and then to keep "expiring soon" current.

### Keep the free database awake

Supabase pauses free projects after about a week of low activity, and the docs only describe resuming them by hand. `.github/workflows/keep-alive.yml` queries the database every six hours. To turn it on, add two repository secrets on GitHub (Settings → Secrets and variables → Actions), then run the workflow once from the Actions tab:

- `SUPABASE_URL`: same value as `NEXT_PUBLIC_SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`: same value as `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Do not use the secret key.

GitHub disables scheduled workflows in public repositories after 60 days without repository activity. Re-enable it from the Actions tab if that happens.

## Checks

```bash
npm run typecheck
npm test
npm run build
```
