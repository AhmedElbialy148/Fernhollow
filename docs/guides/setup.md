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
| `NEXT_PUBLIC_DEMO_MODE` | `true` shows one-click sign-in and locks accounts and sign-in details |
| `SEED_USER_PASSWORD` | Password for the two seeded accounts, if you want to sign in normally |
| `NEXT_PUBLIC_SYSTEM_ADMIN_EMAIL` | Who may use the CSV import page. Unset means nobody. |
| `SUPABASE_S3_*` | Avatar uploads |
| `GAS_WEB_URL`, `NEXT_PUBLIC_APP_URL` | Password reset emails, sent by the Apps Script in `gas/` |
| `GOOGLE_API_KEY`, `ASSISTANT_MODEL` | AI assistant. Unset key means it is off. The model defaults to `gemini-3.5-flash-lite` |

On Gemini's free tier, Google may use what is sent and people may review it, and the terms say not to submit confidential or personal data. Use a billing-enabled Google project before running the assistant on real investor data.

To manage users as well, leave demo mode off, set `SEED_USER_PASSWORD`, run `npm run db:seed -- --reset`, and sign in as `admin@fernhollow.example`.

## Hosting the demo

Set the variables above in your host with `NEXT_PUBLIC_DEMO_MODE=true`. In Supabase, turn off public sign-ups.

### Reset the demo data daily

Demo visitors can edit and delete business data, and everyone sees the result. `.github/workflows/reset-demo.yml` undoes it once a day by replacing all the data. Without it, changes stay. Run it once from the Actions tab before you publish the demo. Accounts, roles and passwords stay locked because the reseed does not fully restore them. It needs three repository secrets (Settings → Secrets and variables → Actions):

- `DIRECT_URL`: the Session pooler string
- `SUPABASE_URL`: same value as `NEXT_PUBLIC_SUPABASE_URL`
- `SUPABASE_SECRET_KEY`

`DIRECT_URL` and `SUPABASE_SECRET_KEY` give full access to the database. Store them only as secrets, and only for a database that holds nothing but demo data.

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
