import { z } from 'zod'
import { sql } from '@/lib/db'
import { appendComplianceAudit } from '@/lib/compliance-audit'
import {
  audit, idProp, idsProp, int, obj, optional, reason, reasonProp, str, uuid,
  type ToolDefinition
} from '@/lib/mcp/tool-kit'

type CaseRow = {
  id: string
  source_type: string
  source_id: string | null
  user_id: string | null
  conversation_id: string | null
  reporter_id: string | null
  metadata: Record<string, any> | null
}

const OPEN = `('new','in_review','escalated')`

/** Profil public du membre visé, tel qu'il apparaît aujourd'hui (jamais l'e-mail). */
async function publicProfile(userId: string) {
  const [profile] = await sql.query(
    `SELECT u.id, u.name, u.role, u.status, COALESCE(u.is_banned, FALSE) AS is_banned, u.created_at, u.last_seen_at,
            u.onboarding_completed, u.messaging_restricted_until,
            p.gender, p.status AS profile_kind, p.age, p.location, p.orientation, p.bio, p.likes, p.dislikes,
            p.interests, p.relationship_intents, p.seeking_profile_types, p.display_profile,
            (SELECT COUNT(*)::int FROM photos ph WHERE ph.user_id = u.id) AS photo_count,
            (SELECT COUNT(*)::int FROM user_blocks b WHERE b.blocked_id = u.id) AS blocked_by_count,
            (SELECT COUNT(*)::int FROM user_reports r WHERE r.reported_id = u.id) AS reports_received
     FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id
     WHERE u.id = $1 LIMIT 1`, [userId]
  )
  return profile ?? null
}

/** Contenu signalé, selon la nature du dossier. */
async function reportedContent(item: CaseRow) {
  if (!item.source_id) return null
  switch (item.source_type) {
    case 'message':
      return (await sql.query(
        `SELECT m.id, m.conversation_id, m.sender_id, u.name AS sender_name, m.content, m.created_at
         FROM messages m LEFT JOIN users u ON u.id = m.sender_id WHERE m.id = $1`, [item.source_id]
      ))[0] ?? null
    case 'wall_post':
      return (await sql.query(
        `SELECT id, user_id, type, body, venue, starts_at, status, created_at, (image_url IS NOT NULL) AS has_image
         FROM wall_posts WHERE id = $1`, [item.source_id]
      ))[0] ?? null
    case 'wall_comment':
      return (await sql.query(
        `SELECT c.id, c.post_id, c.user_id, c.body, c.status, c.created_at, p.body AS post_body
         FROM wall_comments c LEFT JOIN wall_posts p ON p.id = c.post_id WHERE c.id = $1`, [item.source_id]
      ))[0] ?? null
    case 'event':
      return (await sql.query(
        `SELECT id, title, description, conditions, location, event_date, publication_status, creator_id
         FROM events WHERE id = $1`, [item.source_id]
      ))[0] ?? null
    default:
      return null
  }
}

/** Signalement(s) d'origine : motif choisi et déclaration libre du signalant. */
async function reports(item: CaseRow) {
  const reportId = item.metadata?.reportId
  const userReports = reportId
    ? await optional(() => sql.query(
        `SELECT r.id, r.reporter_id, ru.name AS reporter_name, r.reason, r.details AS declaration, r.conversation_id, r.status, r.created_at
         FROM user_reports r LEFT JOIN users ru ON ru.id = r.reporter_id WHERE r.id = $1`, [reportId]
      ), [])
    : []
  const wallReports = ['wall_post', 'wall_comment'].includes(item.source_type) && item.source_id
    ? await optional(() => sql.query(
        `SELECT w.id, w.reporter_id, ru.name AS reporter_name, w.reason AS declaration, w.created_at
         FROM wall_reports w LEFT JOIN users ru ON ru.id = w.reporter_id WHERE w.target_id = $1 ORDER BY w.created_at`, [item.source_id]
      ), [])
    : []
  return [...userReports, ...wallReports]
}

/** Preuves jointes au détail d'un dossier (moderation_case_get). */
export async function moderationEvidence(item: CaseRow) {
  const [report, content, profile] = await Promise.all([
    reports(item),
    optional(() => reportedContent(item), null),
    item.user_id ? publicProfile(item.user_id) : Promise.resolve(null)
  ])
  const otherCases = item.user_id
    ? await sql.query(
        `SELECT q.id, q.source_type, q.severity, q.status, q.reason, q.created_at,
                (SELECT d.action FROM moderation_decisions d WHERE d.case_id = q.id ORDER BY d.created_at DESC LIMIT 1) AS last_decision
         FROM moderation_queue q WHERE q.user_id = $1 AND q.id <> $2 ORDER BY q.created_at DESC LIMIT 20`, [item.user_id, item.id]
      )
    : []
  const duplicates = item.user_id
    ? await sql.query(
        `SELECT q.id, q.source_type, q.reason, q.status, q.created_at FROM moderation_queue q
         WHERE q.id <> $1 AND q.status IN ${OPEN} AND q.user_id = $2
           AND (q.source_type = $3 AND (q.source_id IS NOT DISTINCT FROM $4 OR q.reporter_id IS NOT DISTINCT FROM $5))
         ORDER BY q.created_at`, [item.id, item.user_id, item.source_type, item.source_id, item.reporter_id]
      )
    : []
  const conversationId = item.conversation_id || (report.find((r: any) => r.conversation_id) as any)?.conversation_id || null
  return {
    reports: report,
    reported_content: content,
    subject_profile: profile,
    other_cases_same_member: otherCases,
    probable_duplicates: duplicates,
    reported_conversation: conversationId
      ? { conversation_id: conversationId, how_to_read: 'moderation_conversation_read avec un motif factuel (lecture tracée)' }
      : null
  }
}

export const moderationTools: ToolDefinition[] = [
  {
    name: 'moderation_conversation_read',
    description: 'Lit la conversation rattachée à un dossier de modération (et seulement celle-là), pour juger sur pièces. Motif factuel obligatoire (12 caractères minimum) : chaque lecture est tracée (accès au dossier et journal d’audit). Les 60 derniers messages par défaut.',
    inputSchema: obj({
      case_id: idProp('du dossier'),
      reason: str('Pourquoi la lecture est nécessaire (12 caractères minimum)'),
      limit: int('Nombre de messages, les plus récents (défaut 60)', 1, 200)
    }, ['case_id', 'reason']),
    writes: false,
    schema: z.object({ case_id: uuid, reason: z.string().trim().min(12, 'Motif factuel requis (12 caractères minimum)').max(1000), limit: z.number().int().min(1).max(200).default(60) }).strict(),
    run: async ({ case_id, reason: why, limit: max }, agent) => {
      const [item] = await sql.query<CaseRow[]>(
        `SELECT q.id, q.source_type, q.source_id, q.user_id, q.reporter_id, q.metadata,
                COALESCE(q.conversation_id, r.conversation_id,
                         CASE WHEN q.source_type = 'message' THEN (SELECT m.conversation_id FROM messages m WHERE m.id = q.source_id) END) AS conversation_id
         FROM moderation_queue q
         LEFT JOIN user_reports r ON r.id::text = q.metadata->>'reportId'
         WHERE q.id = $1`, [case_id]
      )
      if (!item) throw new Error('Dossier introuvable.')
      if (!item.conversation_id) throw new Error('Aucune conversation rattachée à ce dossier.')
      // Registre de conformité chaîné quand il est configuré (LEGAL_AUDIT_HMAC_SECRET) ;
      // la lecture reste tracée dans moderation_case_access et admin_audit_log dans tous les cas.
      let complianceLogged = false
      if (process.env.LEGAL_AUDIT_HMAC_SECRET?.trim()) {
        await appendComplianceAudit({
          actorUserId: agent.id,
          actorRole: 'admin',
          action: 'moderation.conversation_thread.read',
          entityType: 'conversation',
          entityId: item.conversation_id,
          reason: why,
          metadata: { caseId: case_id, scopeBasis: 'linked_case', via: 'mcp_agent' }
        })
        complianceLogged = true
      }
      await audit(agent, 'moderation_conversation_read', 'conversation', item.conversation_id, why, { case_id, compliance_logged: complianceLogged })
      await sql.query(
        `INSERT INTO moderation_case_access (case_id, actor_id, actor_role, purpose, resource_type, resource_id, access_reason, scope_basis)
         VALUES ($1, $2, 'admin', 'agent_mcp_conversation', 'conversation_thread', $3, $4, 'linked_case')`,
        [case_id, agent.id, item.conversation_id, why]
      )
      const participants = await sql.query(
        `SELECT u.id, u.name FROM conversation_participants cp JOIN users u ON u.id = cp.user_id WHERE cp.conversation_id = $1`, [item.conversation_id]
      )
      const messages = await sql.query(
        `SELECT * FROM (
           SELECT m.id, m.sender_id, u.name AS sender_name, m.content, m.created_at,
                  (m.id = $2) AS is_reported_message,
                  (SELECT COUNT(*)::int FROM message_attachments a WHERE a.message_id = m.id) AS attachments
           FROM messages m LEFT JOIN users u ON u.id = m.sender_id
           WHERE m.conversation_id = $1 ORDER BY m.created_at DESC LIMIT $3
         ) t ORDER BY created_at ASC`, [item.conversation_id, item.source_type === 'message' ? item.source_id : null, max]
      )
      return { conversation_id: item.conversation_id, participants, messages }
    }
  },
  {
    name: 'moderation_cases_merge',
    description: 'Fusionne des doublons dans un dossier principal : les doublons passent en « ignored » avec un renvoi vers le dossier principal, sans sanction. Le dossier principal reste à traiter.',
    inputSchema: obj({ primary_case_id: idProp('du dossier principal'), duplicate_case_ids: idsProp('des doublons', 20), reason: reasonProp }, ['primary_case_id', 'duplicate_case_ids', 'reason']),
    writes: true,
    schema: z.object({ primary_case_id: uuid, duplicate_case_ids: z.array(uuid).min(1).max(20), reason }).strict(),
    run: async ({ primary_case_id, duplicate_case_ids, reason: why }, agent) => {
      const ids = Array.from(new Set<string>(duplicate_case_ids)).filter(id => id !== primary_case_id)
      if (!ids.length) throw new Error('Aucun doublon distinct du dossier principal.')
      const [primary] = await sql.query<Array<{ user_id: string | null }>>('SELECT user_id FROM moderation_queue WHERE id = $1', [primary_case_id])
      if (!primary) throw new Error('Dossier principal introuvable.')
      const merged = await sql.query<Array<{ id: string }>>(
        `UPDATE moderation_queue
         SET status = 'ignored', resolved_by = $3, resolved_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP,
             metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object('mergedInto', $1::text, 'mergedBy', 'mcp_agent')
         WHERE id = ANY($2::uuid[]) AND status IN ${OPEN} AND user_id IS NOT DISTINCT FROM $4
         RETURNING id`, [primary_case_id, ids, agent.id, primary.user_id]
      )
      await audit(agent, 'moderation_cases_merge', 'moderation_queue', primary_case_id, why, { merged: merged.map(r => r.id) })
      return { success: true, merged: merged.map(r => r.id), skipped: ids.filter(id => !merged.some(r => r.id === id)), note: 'Seuls les dossiers ouverts du même membre sont fusionnés.' }
    }
  },
  {
    name: 'moderation_queue_set_status_batch',
    description: 'Change le statut de plusieurs éléments de la file en une fois (in_review, ignored ou escalated), sans sanction, avec un même motif journalisé pour chacun. Les sanctions restent dossier par dossier.',
    inputSchema: obj({ item_ids: idsProp('des éléments', 50), status: str('Nouveau statut', { enum: ['in_review', 'ignored', 'escalated'] }), reason: reasonProp }, ['item_ids', 'status', 'reason']),
    writes: true,
    schema: z.object({ item_ids: z.array(uuid).min(1).max(50), status: z.enum(['in_review', 'ignored', 'escalated']), reason }).strict(),
    run: async ({ item_ids, status, reason: why }, agent) => {
      const rows = await sql.query<Array<{ id: string }>>(
        `UPDATE moderation_queue SET status = $2,
           resolved_by = CASE WHEN $2 IN ('ignored','escalated') THEN $3::uuid ELSE resolved_by END,
           resolved_at = CASE WHEN $2 IN ('ignored','escalated') THEN CURRENT_TIMESTAMP ELSE resolved_at END,
           updated_at = CURRENT_TIMESTAMP WHERE id = ANY($1::uuid[]) RETURNING id`, [Array.from(new Set(item_ids)), status, agent.id]
      )
      for (const row of rows) await audit(agent, 'moderation_queue_set_status', 'moderation_queue', row.id, why, { status, batch: true })
      return { success: true, updated: rows.length, not_found: item_ids.length - rows.length }
    }
  },
  {
    name: 'moderation_keywords_list',
    description: 'Règles de détection automatique : mots-clés, gravité, action (flag, hide, escalate), poids et état.',
    inputSchema: obj({ active_only: { type: 'boolean', description: 'Seulement les règles actives (défaut false)' } }),
    writes: false,
    schema: z.object({ active_only: z.boolean().default(false) }).strict(),
    run: async ({ active_only }) => sql.query(
      `SELECT id, keyword, category, severity, action, weight, phrase, active, updated_at FROM moderation_keywords
       WHERE ($1::boolean IS FALSE OR active) ORDER BY active DESC, severity DESC, keyword`, [active_only]
    )
  },
  {
    name: 'moderation_keyword_set',
    description: 'Ajoute une règle de détection, ou modifie une règle existante (gravité, action, poids, activation). Pas de suppression : désactiver suffit.',
    inputSchema: obj({
      keyword_id: idProp('de la règle à modifier (absent = création)'),
      keyword: str('Mot ou expression (2 à 120 caractères)'),
      category: str('Catégorie libre (ex. sollicitation, harcèlement)'),
      severity: str('Gravité', { enum: ['low', 'medium', 'high', 'critical'] }),
      action: str('Action', { enum: ['flag', 'hide', 'escalate'] }),
      weight: int('Poids dans le score (1 à 100)', 1, 100),
      phrase: { type: 'boolean', description: 'Expression exacte plutôt que mot isolé' },
      active: { type: 'boolean', description: 'Règle active' },
      reason: reasonProp
    }, ['reason']),
    writes: true,
    schema: z.object({
      keyword_id: uuid.optional(),
      keyword: z.string().trim().min(2).max(120).optional(),
      category: z.string().trim().max(60).optional(),
      severity: z.enum(['low', 'medium', 'high', 'critical']).optional(),
      action: z.enum(['flag', 'hide', 'escalate']).optional(),
      weight: z.number().int().min(1).max(100).optional(),
      phrase: z.boolean().optional(),
      active: z.boolean().optional(),
      reason
    }).strict(),
    run: async (input, agent) => {
      const { keyword_id, reason: why, ...fields } = input
      let row: { id: string } | undefined
      if (keyword_id) {
        ;[row] = await sql.query<Array<{ id: string }>>(
          `UPDATE moderation_keywords SET
             keyword = COALESCE($2, keyword), category = COALESCE($3, category), severity = COALESCE($4, severity),
             action = COALESCE($5, action), weight = COALESCE($6, weight), phrase = COALESCE($7, phrase),
             active = COALESCE($8, active), updated_at = CURRENT_TIMESTAMP
           WHERE id = $1 RETURNING id`,
          [keyword_id, fields.keyword ?? null, fields.category ?? null, fields.severity ?? null, fields.action ?? null, fields.weight ?? null, fields.phrase ?? null, fields.active ?? null]
        )
        if (!row) throw new Error('Règle introuvable.')
      } else {
        if (!fields.keyword || !fields.severity || !fields.action) throw new Error('Création : keyword, severity et action sont requis.')
        ;[row] = await sql.query<Array<{ id: string }>>(
          `INSERT INTO moderation_keywords (keyword, category, severity, action, weight, phrase, active, created_by)
           VALUES ($1, COALESCE($2, 'general'), $3, $4, COALESCE($5, 1), COALESCE($6, FALSE), COALESCE($7, TRUE), $8) RETURNING id`,
          [fields.keyword, fields.category ?? null, fields.severity, fields.action, fields.weight ?? null, fields.phrase ?? null, fields.active ?? null, agent.id]
        )
      }
      await audit(agent, 'moderation_keyword_set', 'moderation_keyword', row!.id, why, { created: !keyword_id, ...fields })
      return { success: true, keyword_id: row!.id, created: !keyword_id }
    }
  }
]
