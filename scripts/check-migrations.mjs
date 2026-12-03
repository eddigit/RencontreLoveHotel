// Release gate: every table and column declared by migrations/*.sql must exist
// in the production database. Read-only (BEGIN READ ONLY). Uses DATABASE_URL
// when set; otherwise pulls the production variables with the Vercel CLI into
// a private temporary file that is always deleted.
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
    ['user_profiles_relationship_intents_check', '20261204_shared_profile_desires.sql'],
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

function productionDatabaseUrl () {
  if (process.env.DATABASE_URL) return { url: process.env.DATABASE_URL, cleanup: () => {} }
  const dir = mkdtempSync(join(tmpdir(), 'joug-migrations-'))
  const file = join(dir, 'production.env')
  const cleanup = () => rmSync(dir, { recursive: true, force: true })
  try {
    execFileSync('vercel', ['env', 'pull', file, '--environment=production', '--yes'], { cwd: ROOT, stdio: 'ignore' })
    const line = readFileSync(file, 'utf8').split('\n').find(entry => entry.startsWith('DATABASE_URL='))
    if (!line) throw new Error('DATABASE_URL absent des variables de production')
    return { url: line.slice('DATABASE_URL='.length).replace(/^"|"$/g, ''), cleanup }
  } catch (error) {
    cleanup()
    throw new Error(`Impossible de lire les variables de production avec la CLI Vercel (${error.message}). Connectez-vous avec « vercel login » ou fournissez DATABASE_URL.`)
  }
}

async function main () {
  const expected = declaredSchema()
  const { url, cleanup } = productionDatabaseUrl()
  const { Pool } = require('pg')
  const pool = new Pool({ connectionString: url, max: 1 })
  const client = await pool.connect()
  try {
    await client.query('BEGIN READ ONLY')
    const { rows } = await client.query("SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'")
    const columns = new Set(rows.map(row => `${row.table_name}.${row.column_name}`))
    const tables = new Set(rows.map(row => row.table_name))
    const missing = expected
      .filter(item => item.column ? !columns.has(`${item.table}.${item.column}`) : !tables.has(item.table))
      .filter(item => !KNOWN_ABSENT.has(`${item.table}.${item.column}`))
    const checks = await client.query("SELECT conname, pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid='public.user_profiles'::regclass AND contype='c'")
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
    cleanup()
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })
}
