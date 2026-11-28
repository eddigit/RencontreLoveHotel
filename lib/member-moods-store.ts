import { sql } from '@/lib/db'

let schemaPromise: Promise<void> | undefined

/**
 * Additive columns, created on first use. `moods_chosen_at` stays NULL until
 * the member has answered the welcome screen, even with an empty choice.
 */
export function ensureMemberMoodsSchema () {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      const columns = await sql.query<Array<{ present: boolean }>>(
        `SELECT COUNT(*) = 2 AS present FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'users' AND column_name IN ('moods','moods_chosen_at')`,
        []
      )

      if (!columns[0]?.present) {
        await sql.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS moods TEXT[] NOT NULL DEFAULT '{}', ADD COLUMN IF NOT EXISTS moods_chosen_at TIMESTAMPTZ", [])
      }
    })().catch(error => {
      schemaPromise = undefined
      throw error
    })
  }

  return schemaPromise
}
