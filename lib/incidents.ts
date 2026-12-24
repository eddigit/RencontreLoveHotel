import { createHash, createHmac } from 'node:crypto'
import { runWithoutIncidentSink } from '@/utils/logger'
import { sql } from '@/lib/db'
import { isSyntheticMember } from '@/lib/synthetic-accounts'

export type IncidentKind = 'client' | 'server' | 'business' | 'database'
export type IncidentSeverity = 'P0' | 'P1' | 'P2' | 'P3'

export type IncidentInput = {
  kind: IncidentKind
  title: string
  route?: string
  severity?: IncidentSeverity
  memberId?: string | null
  /** Version that produced the event. A tab left open on an old version never reopens a fixed incident. */
  release?: string
  test?: boolean
  /** Comes from a browser: new causes are capped, separately for visitors and for signed-in members. */
  fromBrowser?: boolean
}

const BUILD = process.env.NEXT_PUBLIC_BUILD_VERSION || 'local'
/** Anyone can reach the collector: a visitor can neither fill the register nor use up the members' share. */
const MAX_NEW_CAUSES_PER_HOUR = { member: 30, visitor: 10 }

/** Keeps the technical cause, drops anything that could identify a member or quote what they wrote. */
export function sanitizeIncidentText (value: unknown, max = 160) {
  return String(value ?? '')
    .replace(/https?:\/\/\S+/gi, '<url>')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '<adresse>')
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f-]{22,}/gi, '<id>')
    .replace(/"[^"]*("|$)|«[^»]*(»|$)|“[^”]*(”|$)|`[^`]*(`|$)|(?<![\p{L}\d])'[^']*('|$)/gu, '<texte>')
    .replace(/\b[A-Za-z0-9_-]{24,}\b/g, '<jeton>')
    .replace(/\d{3,}/g, '<n>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

export function incidentRoute (value: unknown) {
  const path = String(value ?? '').split(/[?#]/)[0]
  return path.split('/').map(part =>
    /^[0-9a-f]{8}-[0-9a-f-]{27}/i.test(part) || /^\d+$/.test(part) || part.length > 40 ? ':id' : part.replace(/[^\w.[\]-]/g, '')
  ).join('/').slice(0, 180)
}

function memberHash (memberId: string) {
  const key = process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET || ''
  return createHmac('sha256', key).update('incident:' + memberId).digest('hex').slice(0, 20)
}

/** Records or groups an incident. Never throws: supervision must not break the member's action. */
export async function recordIncident (input: IncidentInput) {
  try {
    const test = Boolean(input.test) || isSyntheticMember(input.memberId)
    const title = sanitizeIncidentText(input.title) || 'Erreur sans description'
    const route = incidentRoute(input.route)
    const release = (input.release || BUILD).replace(/[^\w.-]/g, '').slice(0, 40)
    const visitor = Boolean(input.fromBrowser) && !input.memberId
    // A visitor or an outdated tab only adds to the count: neither can reopen a fixed incident.
    const countOnly = visitor || release !== BUILD
    const fingerprint = createHash('sha256').update([test ? 'test' : '', visitor ? 'visitor' : '', input.kind, title, route].join('|')).digest('hex').slice(0, 40)
    await runWithoutIncidentSink(() => sql.query(
      `WITH recorded AS (
         INSERT INTO app_incidents AS i (fingerprint, kind, severity, title, route, release, is_test)
         SELECT $1, $2, $3, $4, $5, $6, $7
         WHERE $8::int IS NULL
            OR EXISTS (SELECT 1 FROM app_incidents WHERE fingerprint = $1)
            OR (SELECT COUNT(*) FROM app_incidents i WHERE kind IN ('client', 'business') AND first_seen_at > NOW() - INTERVAL '1 hour'
                AND EXISTS (SELECT 1 FROM app_incident_members m WHERE m.incident_id = i.id) = ($10::text IS NOT NULL)) < $8
         ON CONFLICT (fingerprint) DO UPDATE SET
           occurrences = i.occurrences + 1,
           last_seen_at = NOW(),
           release = CASE WHEN $9 THEN i.release ELSE EXCLUDED.release END,
           reopened_count = i.reopened_count + CASE WHEN i.status = 'resolved' AND NOT $9 THEN 1 ELSE 0 END,
           resolved_at = CASE WHEN i.status = 'resolved' AND NOT $9 THEN NULL ELSE i.resolved_at END,
           status = CASE WHEN $9 THEN i.status ELSE 'open' END
         RETURNING id
       )
       INSERT INTO app_incident_members (incident_id, member_hash)
       SELECT id, $10::text FROM recorded WHERE $10::text IS NOT NULL
       ON CONFLICT DO NOTHING`,
      [fingerprint, input.kind, input.severity || 'P2', title, route, release, test,
        input.fromBrowser ? MAX_NEW_CAUSES_PER_HOUR[visitor ? 'visitor' : 'member'] : null, countOnly, input.memberId ? memberHash(input.memberId) : null]
    ))
  } catch {
    // The database itself may be the incident: the outside probe covers that case.
  }
}
