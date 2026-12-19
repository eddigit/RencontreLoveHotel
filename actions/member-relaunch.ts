'use server'

import { createHash, randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { z } from 'zod'
import { sendDiscreetPush } from '@/lib/push-notifications'
import { withTransaction } from '@/lib/db'
import { requireAdmin } from '@/lib/server-auth'
import { ACTIVE_MEMBER_SQL } from '@/lib/animation-audience'
import { relaunch, confirmationFor, type RelaunchPreview } from '@/lib/member-relaunch'
import { displayMemberName } from '@/lib/display-member-name'

const submission = z.object({
  review: z.string().length(64),
  confirmation: z.string().min(1).max(64)
}).strict()

async function snapshot (db: PoolClient, adminId: string, lock = false) {
  const author = await db.query<{ name: string }>(
    `SELECT name FROM users WHERE id=$1 AND role='admin' AND NOT COALESCE(is_banned,false)
      AND COALESCE(status,'active')='active' ${lock ? 'FOR SHARE' : ''}`, [adminId])
  if (!author.rows[0]?.name?.trim()) throw new Error('Expéditeur indisponible')
  const sender = displayMemberName(author.rows[0].name)
  const past = await db.query<{ internal_sent_count: number }>(
    'SELECT internal_sent_count FROM member_broadcasts WHERE template_id=$1 LIMIT 1', [relaunch.id])
  if (past.rows.length) return {
    preview: { sender, sent: true, count: past.rows[0].internal_sent_count, review: '' }, ids: []
  }
  const people = await db.query<{ id: string }>(
    `SELECT u.id FROM users u WHERE ${ACTIVE_MEMBER_SQL} ORDER BY u.id ${lock ? 'FOR SHARE' : ''}`, [adminId])
  const ids = people.rows.map(row => row.id)
  const review = createHash('sha256').update(JSON.stringify([relaunch, adminId, sender, ids])).digest('hex')
  return { preview: { sender, count: ids.length, review, sent: false }, ids }
}

export async function previewMemberRelaunch (): Promise<RelaunchPreview> {
  const admin = await requireAdmin()
  return withTransaction(async db => {
    await db.query('SET TRANSACTION READ ONLY')
    return (await snapshot(db, admin.id)).preview
  })
}

// A single, fixed campaign. Only the server selects the sender, text, flyer and recipients.
// The private message and its in-app alert commit together. Never invoke mail delivery.
export async function sendMemberRelaunch (input: z.infer<typeof submission>) {
  const admin = await requireAdmin()
  const data = submission.parse(input)
  const result = await withTransaction(async db => {
    await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [relaunch.id])
    const { preview, ids } = await snapshot(db, admin.id, true)
    if (preview.sent) return { status: 'already' as const, count: preview.count }
    if (!ids.length || data.review !== preview.review || data.confirmation !== confirmationFor(ids.length)) {
      return { status: 'changed' as const }
    }

    // Reuse only private two-person conversations. Create the missing ones in bulk.
    const threads = await db.query<{ user_id: string; conversation_id: string }>(`
      SELECT DISTINCT ON (p.user_id) p.user_id, p.conversation_id
      FROM conversation_participants a
      JOIN conversation_participants p ON p.conversation_id=a.conversation_id
      WHERE a.user_id=$1 AND p.user_id=ANY($2::uuid[])
        AND NOT EXISTS (SELECT 1 FROM conversation_participants other
          WHERE other.conversation_id=a.conversation_id AND other.user_id NOT IN ($1,p.user_id))
      ORDER BY p.user_id, p.conversation_id`, [admin.id, ids])
    const byMember = new Map(threads.rows.map(t => [t.user_id, t.conversation_id]))
    const missing = ids.filter(id => !byMember.has(id))
    if (missing.length) {
      const fresh = missing.map(id => {
        const thread = randomUUID()
        byMember.set(id, thread)
        return thread
      })
      await db.query('INSERT INTO conversations (id) SELECT unnest($1::uuid[])', [fresh])
      await db.query(`INSERT INTO conversation_participants (conversation_id,user_id)
        SELECT unnest($1::uuid[]), $3::uuid UNION ALL
        SELECT * FROM unnest($1::uuid[], $2::uuid[])`, [fresh, missing, admin.id])
    }
    const conversations = [...byMember.values()]
    if (new Set(conversations).size !== ids.length) throw new Error('Conversations incohérentes')
    const flyers = await db.query(`WITH posted AS (
        INSERT INTO messages (conversation_id, sender_id, content, is_read)
        SELECT unnest($1::uuid[]), $2::uuid, $3, false RETURNING id
      )
      INSERT INTO message_attachments (message_id,url,media_type,file_name,mime_type,size_bytes,sort_order)
      SELECT id,$4,'image','Joug-01-Retrouvailles.jpg','image/jpeg',$5,0 FROM posted`,
    [conversations, admin.id, relaunch.body, relaunch.flyer, relaunch.bytes])
    if (flyers.rowCount !== ids.length) throw new Error('Lot incomplet')
    const alerts = await db.query(`INSERT INTO notifications
      (user_id,type,title,description,link,priority,category,audience,metadata,created_by,read)
      SELECT r.member_id,'admin_broadcast',$3,$4,'/messages/' || r.thread_id::text,
        'normal','admin_broadcast','user',
        jsonb_build_object('source','admin_internal_message','adminId',$5::uuid,'conversationId',r.thread_id),
        $5::uuid,false
      FROM unnest($1::uuid[], $2::uuid[]) AS r(member_id,thread_id)`,
    [[...byMember.keys()], conversations, relaunch.title, relaunch.alert, admin.id])
    if (alerts.rowCount !== ids.length) throw new Error('Alertes incomplètes')
    await db.query('UPDATE conversations SET updated_at=now() WHERE id=ANY($1::uuid[])', [conversations])
    await db.query(`INSERT INTO member_broadcasts
      (created_by,audience,template_id,title,channels,internal_sent_count,internal_failed)
      VALUES ($1,'all',$2,$3,ARRAY['internal'],$4,false)`,
    [admin.id, relaunch.id, relaunch.title, ids.length])
    // The device table is optional until the first subscription. Never infer
    // device consent from account activity or e-mail preferences.
    const devices = await db.query("SELECT to_regclass('push_subscriptions') IS NOT NULL AS available")
    const subscribers = devices.rows[0]?.available
      ? (await db.query<{ user_id: string }>(
          'SELECT DISTINCT user_id FROM push_subscriptions WHERE user_id = ANY($1::uuid[])', [ids])).rows
      : []
    return { status: 'sent' as const, count: ids.length, subscribers, byMember }
  })
  if (result.status !== 'sent') return result
  // Only after COMMIT, and only on the first attempt. The standard sender
  // checks device registration again. Push failures must not replay the batch.
  const pending = result.subscribers.values()
  async function notifyNext () {
    for (const { user_id: id } of pending) {
      const thread = result.byMember?.get(id)
      if (thread) await sendDiscreetPush(id, 'admin_broadcast', `/messages/${thread}`).catch(() => undefined)
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, result.subscribers.length) }, notifyNext))
  return { status: 'sent' as const, count: result.count }
}
