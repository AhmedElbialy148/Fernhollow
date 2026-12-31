import { createAdminClient } from "@/lib/supabase/server";
import { UPLOAD_FIELD_NAMES } from "@/lib/csv-import/constants";
import { findCsvBundleProblem } from "@/lib/csv-import/analyze";
import { ingestCsvBundle } from "@/lib/csv-import/ingest";
import {
  CsvSnapshotNotFoundError,
  findCsvFiles,
  loadCsvBundle,
  resolveCsvSnapshotDir,
} from "@/lib/csv-import/locate";
import { wipeDatabaseForCsvImport } from "@/lib/csv-import/wipe";
import { NextResponse, type NextRequest } from "next/server";
import { defineRoute } from "@/shared/api/run-route";
import { requireAuth, requireSystemAdmin } from "@/shared/api/guards/rbac";

/**
 * POST /api/admin/csv-import
 * Destructive: wipes most public data (keeps modules, roles, permissions, tokens;
 * one preserved org + its org_members; three preserved user ids) then imports from CSVs.
 * `project_statuses` rows are removed during the wipe and recreated from Job Board `Section/Column`.
 *
 * Body (JSON): `{ "source": "bundled" }` — reads the CSVs from the newest
 * `<cwd>/CSVs/<YYYY-MM-DD>/` snapshot folder (falling back to `CSVs/` itself for the
 * older flat layout), matching filenames by prefix. The resolved folder is echoed back
 * as `source.dir`.
 * Import order: Job Board seeds companies (Owner), lenders, title companies and property financials;
 * Active Investments create projects by matching address to Job Board; Positions create allocations by address.
 *
 * Body (multipart): fields per UPLOAD_FIELD_NAMES + optional `distributions` (ignored).
 *
 * Note: With `cacheComponents` enabled in next.config, route segment exports like
 * `runtime`, `dynamic`, and `maxDuration` are not used here; configure timeouts on your host if imports run long.
 */
export const POST = defineRoute({
  guards: [requireAuth(), requireSystemAdmin()],
  handler: csvImportHandler,
});

async function csvImportHandler(request: NextRequest) {
  try {
    const contentType = request.headers.get("content-type") ?? "";
    let bundle: {
      investingEntitiesCsv: string;
      activeInvestmentsCsv: string;
      positionsCsv: string;
      jobBoardCsv: string;
      contactsCsv: string;
      contributionsCsv?: string;
    };

    let sourceDir: string | null = null;

    if (contentType.includes("application/json")) {
      const body = (await request.json()) as { source?: string };
      if (body.source !== "bundled") {
        return NextResponse.json(
          { error: 'JSON body must be { "source": "bundled" }' },
          { status: 400 },
        );
      }
      try {
        sourceDir = resolveCsvSnapshotDir();
        bundle = await loadCsvBundle(findCsvFiles(sourceDir));
      } catch (e) {
        if (e instanceof CsvSnapshotNotFoundError) {
          return NextResponse.json({ error: e.message }, { status: 400 });
        }
        throw e;
      }
    } else if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      async function fileText(field: string): Promise<string | null> {
        const v = form.get(field);
        if (v == null) return null;
        if (typeof v === "string") return v;
        if (v instanceof File) return v.text();
        return null;
      }
      const investingEntitiesCsv = await fileText(UPLOAD_FIELD_NAMES.investingEntities);
      const activeInvestmentsCsv = await fileText(UPLOAD_FIELD_NAMES.activeInvestments);
      const positionsCsv = await fileText(UPLOAD_FIELD_NAMES.positions);
      const jobBoardCsv = await fileText(UPLOAD_FIELD_NAMES.jobBoard);
      const contactsCsv = await fileText(UPLOAD_FIELD_NAMES.contacts);
      // Optional, but the only source of allocation investment dates — see
      // lib/csv-import/contributions.ts. Its absence is reported in missingDataSummary.
      const contributionsCsv = await fileText(UPLOAD_FIELD_NAMES.contributions);
      if (!investingEntitiesCsv || !activeInvestmentsCsv || !positionsCsv || !jobBoardCsv || !contactsCsv) {
        return NextResponse.json(
          {
            error: "Missing CSV file(s). Required form fields: investing_entities, active_investments, positions, job_board, contacts (contributions strongly recommended — it carries the investment dates; distributions optional, ignored).",
          },
          { status: 400 },
        );
      }
      bundle = {
        investingEntitiesCsv,
        activeInvestmentsCsv,
        positionsCsv,
        jobBoardCsv,
        contactsCsv,
        contributionsCsv: contributionsCsv ?? undefined,
      };
    } else {
      return NextResponse.json(
        { error: "Use Content-Type application/json or multipart/form-data" },
        { status: 415 },
      );
    }

    const problem = findCsvBundleProblem(bundle);
    if (problem) {
      return NextResponse.json({ error: `${problem} Nothing was changed.` }, { status: 400 });
    }

    const supabase = await createAdminClient();

    const wipe = await wipeDatabaseForCsvImport(supabase);
    const result = await ingestCsvBundle(supabase, bundle);

    if (!result.ok) {
      return NextResponse.json(
        {
          error: result.error ?? "Import failed",
          source: sourceDir,
          wipe,
          partialStats: result.stats,
          warnings: result.warnings,
          missingDataSummary: result.missingDataSummary,
          debugLog: result.debugLog,
        },
        { status: 500 },
      );
    }

    return NextResponse.json({
      ok: true,
      source: sourceDir,
      wipe,
      stats: result.stats,
      warnings: result.warnings,
      missingDataSummary: result.missingDataSummary,
      debugLog: result.debugLog,
    });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Import failed";
    console.error("csv-import", e);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
