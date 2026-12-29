// Release gate: every table and column declared by migrations/*.sql must exist
// in the production database. Read-only (BEGIN READ ONLY), system catalogue only:
// the dedicated `joug_schema_check` account sees the structure, never the data.
// Address, first match wins: JOUG_SCHEMA_CHECK_DATABASE_URL, DATABASE_URL,
// Bitwarden Secrets Manager (BWS_ACCESS_TOKEN + `bws`), then the Vercel CLI
// through a private temporary file that is always deleted.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..')
const require = createRequire(join(ROOT, 'package.json'))

/** Declared but deliberately absent. Each entry needs a reason. */
const KNOWN_ABSENT = new Map([
  ['options.created_at', 'never used by the code; table predates the migration'],
  ['options.updated_at', 'never used by the code; table predates the migration']
])

export function declaredSchema (root = ROOT) {
  const expected = []
  for (const file of readdirSync(join(root, 'migrations')).filter(name => name.endsWith('.sql')).sort()) {
    const text = readFileSync(join(root, 'migrations', file), 'utf8').replace(/--.*$/gm, '')
    for (const match of text.matchAll(/CREATE TABLE IF NOT EXISTS\s+("?[\w.]+"?)/gi)) {
      expected.push({ file, table: match[1].replace(/"/g, '').replace(/^public\./, ''), column: null })
    }
    for (const match of text.matchAll(/ALTER TABLE\s+(?:IF EXISTS\s+)?(?:ONLY\s+)?("?[\w.]+"?)([\s\S]*?);/gi)) {
      const table = match[1].replace(/"/g, '').replace(/^public\./, '')
      for (const column of match[2].matchAll(/ADD COLUMN IF NOT EXISTS\s+"?(\w+)"?/gi)) {
        expected.push({ file, table, column: column[1] })
      }
    }
  }
  return expected
}

// A column can exist while its older CHECK still rejects new profile choices.
export function expectedProfileChoices(root = ROOT) {
  const sources = [
    ['user_profiles_relationship_intents_check', '20261204b_plan_cam.sql'],
    ['user_profiles_seeking_profile_types_check', '20260727_add_trans_profile_type.sql'],
    ['user_profiles_bdsm_roles_check', '20260719_onboarding_matching_preferences.sql']
  ]
  return sources.map(([name, file]) => {
    const field = { user_profiles_relationship_intents_check: 'relationship_intents', user_profiles_seeking_profile_types_check: 'seeking_profile_types', user_profiles_bdsm_roles_check: 'bdsm_roles' }[name]
    const sql = readFileSync(join(root, 'migrations', file), 'utf8')
    const match = sql.match(new RegExp(field + '\\s*<@\\s*ARRAY\\[([^\\]]+)\\]', 'i'))
    if (!match) throw new Error('Choix attendus introuvables pour ' + name)
    return { name, values: [...match[1].matchAll(/'([^']+)'/g)].map(item => item[1]) }
  })
}

/** Bitwarden Secrets Manager, project MYBOTIA-PROD: JOUG_RENCONTRE_SCHEMA_CHECK_DATABASE_URL. */
const BITWARDEN_SECRET_ID = '5f708a3b-ab02-4f8a-90ac-b52f00f4f570'
// Identifiers, not secrets: they target the right project even from an unlinked clone.
const VERCEL_PROJECT = { VERCEL_ORG_ID: 'team_GHO9dPK2r5HnAAx68XC4tdsB', VERCEL_PROJECT_ID: 'prj_lGH3DRpqncqPQkCAgEPPF9bchiQ6' }

/** Why a command failed, without ever repeating its output (it could hold a value). */
function failure (error) {
  if (error.code === 'ENOENT') return 'commande absente'
  if (error.code === 'ETIMEDOUT') return 'délai dépassé'
  const text = String(error.stderr || '')
  if (/not linked|isn.t linked/i.test(text)) return 'projet non relié'
  if (/token|log ?in|credential|unauthori[sz]ed|forbidden|40[13]/i.test(text)) return 'accès refusé ou session expirée'
  return error.status == null ? error.message : `code ${error.status}`
}

function fromBitwarden () {
  const output = execFileSync('bws', ['secret', 'get', BITWARDEN_SECRET_ID, '-o', 'json'], { encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'] })
  return JSON.parse(output).value
}

function fromVercel () {
  const dir = mkdtempSync(join(tmpdir(), 'joug-migrations-'))
  const file = join(dir, 'production.env')
  try {
    execFileSync('vercel', ['env', 'pull', file, '--environment=production', '--yes'], { cwd: dir, env: { ...process.env, ...VERCEL_PROJECT }, timeout: 60000, stdio: ['ignore', 'ignore', 'pipe'] })
    const line = readFileSync(file, 'utf8').split('\n').find(entry => entry.startsWith('DATABASE_URL='))
    return line?.slice('DATABASE_URL='.length).trim().replace(/^"|"$/g, '')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** @param {Record<string, string | undefined>} env */
export function productionDatabaseUrl (env = process.env, sources = { bitwarden: fromBitwarden, vercel: fromVercel }) {
  if (env.JOUG_SCHEMA_CHECK_DATABASE_URL) return env.JOUG_SCHEMA_CHECK_DATABASE_URL
  if (env.DATABASE_URL) return env.DATABASE_URL
  const reasons = []
  for (const [name, read] of [['Bitwarden', env.BWS_ACCESS_TOKEN && sources.bitwarden], ['Vercel', sources.vercel]]) {
    if (!read) { reasons.push(`${name} : BWS_ACCESS_TOKEN absent`); continue }
    try {
      const url = read()
      if (url) return url
      reasons.push(`${name} : valeur vide`)
    } catch (error) {
      reasons.push(`${name} : ${failure(error)}`)
    }
  }
  throw new Error(`Base de production non joignable pour le contrôle du schéma (${reasons.join(' ; ')}). Voir docs/controle-schema-production.md.`)
}

async function main () {
  const expected = declaredSchema()
  const url = productionDatabaseUrl()
  const { Pool } = require('pg')
  const pool = new Pool({ connectionString: url, max: 1 })
  const client = await pool.connect()
  try {
    await client.query('BEGIN READ ONLY')
    const { rows } = await client.query("SELECT r.relname AS table_name, a.attname AS column_name FROM pg_attribute a JOIN pg_class r ON r.oid = a.attrelid JOIN pg_namespace n ON n.oid = r.relnamespace WHERE n.nspname = 'public' AND r.relkind IN ('r', 'p', 'v', 'f') AND a.attnum > 0 AND NOT a.attisdropped")
    if (!rows.length) throw new Error('Aucune table visible : ce compte ne lit pas le catalogue de production.')
    const columns = new Set(rows.map(row => `${row.table_name}.${row.column_name}`))
    const tables = new Set(rows.map(row => row.table_name))
    const missing = expected
      .filter(item => item.column ? !columns.has(`${item.table}.${item.column}`) : !tables.has(item.table))
      .filter(item => !KNOWN_ABSENT.has(`${item.table}.${item.column}`))
    const checks = await client.query("SELECT k.conname, pg_get_constraintdef(k.oid) AS definition FROM pg_constraint k JOIN pg_class r ON r.oid = k.conrelid JOIN pg_namespace n ON n.oid = r.relnamespace WHERE n.nspname = 'public' AND r.relname = 'user_profiles' AND k.contype = 'c'")
    for (const { name, values } of expectedProfileChoices()) {
      const rule = checks.rows.find(row => row.conname === name)
      const actual = new Set([...(rule?.definition || '').matchAll(/'([^']+)'/g)].map(item => item[1]))
      const refused = values.filter(value => !actual.has(value))
      if (refused.length) throw new Error(name + ' : choix absents en production : ' + refused.join(', '))
    }
    if (missing.length) {
      console.error(`Migrations non appliquées en production (${missing.length}) :`)
      for (const item of missing) console.error(`  ${item.file} → ${item.table}${item.column ? '.' + item.column : ' (table)'}`)
      console.error('Appliquez-les avant de mettre en ligne (avec accord), ou retirez le script s’il est obsolète.')
      process.exitCode = 1
    } else {
      console.log(`Migrations : ${expected.length} déclarations présentes en production.`)
    }
  } finally {
    await client.query('ROLLBACK').catch(() => {})
    client.release()
    await pool.end()
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })
}
