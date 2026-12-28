/**
 * Reset every configurable entity's badge background to the 'transparent' sentinel.
 * Why: this restores the default state, where every Company / Lender / Contractor / Realtor /
 *      Title Company / Project Status / Project shows *no* pill, so admins can opt in
 *      to colors per-row from /admin-settings/configuration.
 *
 * Tables affected (each has color_bg + color_text):
 *   - companies
 *   - orgs            (contractors, lenders, realtors)
 *   - title_companies
 *   - project_statuses
 *   - projects
 *
 * Run: node scripts/reset-badge-colors-to-transparent.mjs
 *   or: node scripts/reset-badge-colors-to-transparent.mjs --dry-run
 *
 * Requires .env with NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY.
 */

import { readFileSync } from 'fs'
import { resolve } from 'path'
import { createClient } from '@supabase/supabase-js'

function loadEnv() {
  const envPath = resolve(process.cwd(), '.env')
  let raw = ''
  try { raw = readFileSync(envPath, 'utf-8') } catch { return }
  for (const line of raw.split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (!m) continue
    const [, k, vRaw] = m
    if (process.env[k]) continue
    const v = vRaw.replace(/^['"]|['"]$/g, '')
    process.env[k] = v
  }
}

loadEnv()

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const serviceKey = process.env.SUPABASE_SECRET_KEY
if (!url || !serviceKey) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY in .env')
  process.exit(1)
}

const dryRun = process.argv.includes('--dry-run')

const supabase = createClient(url, serviceKey, { auth: { persistSession: false } })

// Sentinel UUID so PostgREST allows update-all (it requires a filter).
const NIL_UUID = '00000000-0000-0000-0000-000000000000'

const TABLES = ['companies', 'orgs', 'title_companies', 'project_statuses', 'projects']

async function countRows(table) {
  const { count, error } = await supabase
    .from(table)
    .select('id', { count: 'exact', head: true })
  if (error) throw new Error(`${table}: count failed — ${error.message}`)
  return count ?? 0
}

async function resetTable(table) {
  const before = await countRows(table)
  if (dryRun) {
    console.log(`[dry-run] ${table}: would update ${before} row(s) → color_bg='transparent'`)
    return
  }
  const { error } = await supabase
    .from(table)
    .update({ color_bg: 'transparent' })
    .neq('id', NIL_UUID)
  if (error) throw new Error(`${table}: update failed — ${error.message}`)
  console.log(`${table}: set color_bg='transparent' on ${before} row(s)`)
}

async function main() {
  console.log(`Connecting to ${url}${dryRun ? ' (DRY RUN)' : ''}`)
  for (const t of TABLES) {
    await resetTable(t)
  }
  console.log('Done.')
}

main().catch((e) => {
  console.error(e?.message ?? e)
  process.exit(1)
})
