import { config } from "dotenv";
import { defineConfig } from "prisma/config";

// Load .env.local first (takes precedence), then fall back to .env
config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

// `prisma generate` runs on every install and never connects, so a missing URL must not
// fail it. Commands that do connect (migrate, db push) will fail against this placeholder.
const databaseUrl =
  process.env.DIRECT_URL ||
  process.env.DATABASE_URL ||
  "postgresql://missing-database-url@localhost:1/missing";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // DIRECT_URL (port 5432) is required for migrations: they need transactions and
    // prepared statements, which the pooled connection does not support.
    url: databaseUrl,
  },
});
