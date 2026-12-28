# Changing a SQL function

The heavy list endpoints call Postgres functions in `prisma/functions/`. Prisma does not deploy them.

1. Edit the file. Each one drops and recreates its function, so it can be re-run.
2. If you touched accrual, change its TypeScript mirror too: `_dist_accrual`, `_dist_year_fraction` and `_dist_annual_rate` match `lib/interest-basis.ts`, and the maturity `COALESCE` matches `effectiveMaturityDate` in `lib/monthly-distributions.ts`.
3. Run `npm run db:functions`. It applies every file in one transaction, in name order.

`zz-lockdown.sql` must stay last. A recreated function is executable by everyone until the lockdown revokes it, so do not paste a single file into the SQL editor.

To roll back, check out the previous version of the file and run the command again.
