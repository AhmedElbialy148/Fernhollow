# Run the CSV import

Loads a snapshot exported from a property-management system and a task board. The demo does not need it: use `npm run db:seed` instead.

> **Destructive.** It wipes projects, allocations, transactions, companies and all but the internal org and seeded admin, in whichever Supabase project `NEXT_PUBLIC_SUPABASE_URL` points to.

1. Put the CSVs in `CSVs/YYYY-MM-DD/`. That folder is gitignored. Column mapping: [csv-to-db-mapping.md](../references/csv-to-db-mapping.md).
2. Preview. This connects to nothing and writes nothing:
   ```bash
   npm run csv:import -- --dry-run
   ```
   Check the unmatched list. A real street address there means the project is missing from the Job Board file.
3. Import the newest folder, or name one:
   ```bash
   npm run csv:import
   npm run csv:import -- --dir CSVs/2026-01-31
   ```

Export Contributions with its date filter cleared. A filtered export silently drops older rows, and allocations without a date accrue no interest.

The same import is available at `/system-admin` to the account named in `NEXT_PUBLIC_SYSTEM_ADMIN_EMAIL`. Background: [ADR-0004](../decisions/0004-csv-importer-as-cli-and-admin-route.md).
