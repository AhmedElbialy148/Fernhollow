/**
 * CLI CSV import — destructively wipes + re-imports from local CSV files.
 * Mirrors `POST /api/admin/csv-import` (upload mode), but runs from the terminal
 * so no UI / login is required. Uses the same `wipeDatabaseForCsvImport` and
 * `ingestCsvBundle` library functions the API route uses, and the same
 * `lib/csv-import/locate` folder resolution.
 *
 * Usage:
 *   npm run csv:import                     # auto-picks latest CSVs/YYYY-MM-DD/ subfolder
 *   npm run csv:import -- --dry-run        # report what WOULD happen; no wipe, no writes, no DB
 *   npm run csv:import -- --dir CSVs/2026-05-25
 *   npm run csv:import -- --dir <abs-or-rel-path>
 *
 * The folder must contain five files. File names can include any date suffix —
 * they're matched by prefix, not exact name:
 *   - Investing_Entities*.csv
 *   - Active_Investments*.csv
 *   - Positions*.csv
 *   - Job_Board*.csv           (parens like "Job_Board (2).csv" are fine)
 *   - Contacts*.csv
 *   - Distributions*.csv              (ignored — reference only, not imported)
 *
 * Requires .env with NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY, except under
 * --dry-run, which never connects to a database.
 *
 * WARNING: A real run WIPES transactions, allocations, projects, project_statuses,
 * companies, title_companies, non-preserved orgs, and non-preserved auth users —
 * in whichever Supabase project NEXT_PUBLIC_SUPABASE_URL points at. It then
 * re-imports everything from the CSVs. Run --dry-run first.
 */

import { readFileSync } from 'fs'
import { resolve } from 'path'
import { createClient, SupabaseClient } from '@supabase/supabase-js'
import { analyzeCsvBundle, findCsvBundleProblem, formatCsvImportAnalysis } from '@/lib/csv-import/analyze'
import { ingestCsvBundle } from '@/lib/csv-import/ingest'
import { findCsvFiles, loadCsvBundle, resolveCsvSnapshotDir } from '@/lib/csv-import/locate'
import { wipeDatabaseForCsvImport } from '@/lib/csv-import/wipe'

// ---------- env loading (no external dotenv dependency) ----------
function loadEnvFile(path: string): void {
  let raw = ''
  try {
    raw = readFileSync(path, 'utf-8')
  } catch {
    return
  }
  for (const line of raw.split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (!m) continue
    const [, k, vRaw] = m
    if (process.env[k]) continue
    process.env[k] = vRaw.replace(/^['"]|['"]$/g, '')
  }
}
loadEnvFile(resolve(process.cwd(), '.env'))
loadEnvFile(resolve(process.cwd(), '.env.local'))

// ---------- args ----------
/** Value of `--dir <path>`, or undefined to auto-pick the newest snapshot folder. */
function parseDirArg(): string | undefined {
  const idx = process.argv.indexOf('--dir')
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1]
  return undefined
}

/** True when `--dry-run` (or `--dry`) was passed: analyze only, never touch the database. */
function parseDryRunFlag(): boolean {
  return process.argv.includes('--dry-run') || process.argv.includes('--dry')
}

// ---------- main ----------
async function main(): Promise<void> {
  const dryRun = parseDryRunFlag()
  const dir = resolveCsvSnapshotDir(parseDirArg())
  const files = findCsvFiles(dir)

  console.log(`Source directory: ${dir}`)
  for (const [k, p] of Object.entries(files)) {
    console.log(`  ${k.padEnd(20)} ${p.split('/').slice(-2).join('/')}`)
  }

  const bundle = await loadCsvBundle(files)

  if (dryRun) {
    console.log('')
    console.log(formatCsvImportAnalysis(analyzeCsvBundle(bundle)))
    console.log('\nRe-run without --dry-run to wipe and import.')
    return
  }

  const problem = findCsvBundleProblem(bundle)
  if (problem) {
    console.error(`${problem} Nothing was changed.`)
    process.exit(1)
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SECRET_KEY
  if (!url || !serviceKey) {
    console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY in .env')
    process.exit(1)
  }

  const supabase: SupabaseClient = createClient(url, serviceKey, {
    auth: { persistSession: false },
  })

  console.log(`\nConnecting to ${url}`)
  console.log('Wiping database (transactions, allocations, projects, statuses, companies, title_companies, non-preserved orgs/users)…')
  const wipe = await wipeDatabaseForCsvImport(supabase)
  console.log(`  authUsersRemoved=${wipe.authUsersRemoved}  orphansRemoved=${wipe.orphansRemoved}`)

  console.log('\nImporting…')
  const result = await ingestCsvBundle(supabase, bundle)

  console.log('\nStats:')
  for (const [k, v] of Object.entries(result.stats)) {
    console.log(`  ${k.padEnd(40)} ${v}`)
  }

  if (result.warnings.length) {
    console.log(`\nWarnings (${result.warnings.length}):`)
    for (const w of result.warnings) console.log(`  - ${w}`)
  }

  if (result.missingDataSummary) {
    console.log(`\nMissing data summary:\n${result.missingDataSummary}`)
  }

  if (result.debugLog?.length) {
    console.log(`\nJob Board debug log (${result.debugLog.length} lines, truncated to last 30):`)
    for (const line of result.debugLog.slice(-30)) console.log(`  ${line}`)
  }

  if (!result.ok) {
    console.error(`\nImport failed: ${result.error ?? 'unknown error'}`)
    process.exit(1)
  }
  console.log('\nDone.')
}

main().catch((e) => {
  console.error(e instanceof Error ? e.stack ?? e.message : e)
  process.exit(1)
})
