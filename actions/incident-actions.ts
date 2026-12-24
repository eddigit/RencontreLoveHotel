'use server'

import { sql } from '@/lib/db'
import { requireAdmin } from '@/lib/server-auth'

export type AdminIncident = {
  id: string
  severity: 'P0' | 'P1' | 'P2' | 'P3'
  kind: string
  title: string
  route: string
  release: string
  status: 'open' | 'resolved'
  is_test: boolean
  occurrences: number
  members: number
  reopened_count: number
  first_seen_at: string
  last_seen_at: string
  resolution: string | null
  plane_key: string | null
}

export async function listIncidents (): Promise<AdminIncident[]> {
  await requireAdmin()
  const rows = await sql.query<AdminIncident[]>(`
    SELECT i.id, i.severity, i.kind, i.title, i.route, i.release, i.status, i.is_test, i.occurrences,
      (SELECT COUNT(*)::int FROM app_incident_members m WHERE m.incident_id = i.id) AS members,
      i.reopened_count, i.first_seen_at, i.last_seen_at, i.resolution, i.plane_key
    FROM app_incidents i
    ORDER BY i.status, i.is_test, i.severity, i.last_seen_at DESC
    LIMIT 200
  `)
  return rows.map(row => ({
    ...row,
    first_seen_at: new Date(row.first_seen_at).toISOString(),
    last_seen_at: new Date(row.last_seen_at).toISOString()
  }))
}
