import { sql } from '@/lib/db'

export async function ensureOptionsTable() {
  await sql.query(
    `
      CREATE TABLE IF NOT EXISTS options (
        name TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `,
    []
  )
}

// Get an option by name
export async function readSiteOption(name: string) {
  await ensureOptionsTable()
  const [option] = await sql`SELECT value FROM options WHERE name = ${name}`
  return option?.value || null
}
