/**
 * Applies every file in prisma/functions, in name order, to the configured database.
 * Safe to re-run. `zz-lockdown.sql` sorts last on purpose: it covers whatever exists by then.
 *
 *   npm run db:functions
 */
import { config } from "dotenv";
import { readFileSync, readdirSync } from "fs";
import { join } from "path";
import { Client } from "pg";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

async function main() {
  const connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!connectionString) throw new Error("Set DIRECT_URL (or DATABASE_URL) in .env.local");

  const dir = join(process.cwd(), "prisma", "functions");
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();

  const client = new Client({ connectionString });
  await client.connect();
  try {
    await client.query("BEGIN");
    for (const file of files) {
      await client.query(readFileSync(join(dir, file), "utf8"));
      console.log(`applied ${file}`);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
