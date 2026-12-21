import type { PoolClient } from 'pg'
import { sql, withTransaction } from '@/lib/db'
import { verifiedPhotoPredicateSql } from '@/lib/photo-verification-badge'
import { evaluateMemberContent } from '@/lib/contact-safety-policy'
import { evaluateMessageModeration } from '@/lib/moderation-case-service'
import type { Encounter, Lobby } from '@/lib/chatroulette'

export class LiveError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

// An explicit underage birthday or age overrides any older declaration.
// Legacy accounts can have a birthday without an acceptance journal or vice versa.
// A current team role verifies the account for Chatroulette only. Read it
// from users on each check, including renewals, without awarding a photo badge.
const adults = `SELECT u.id, u.name,
    (COALESCE(u.role IN ('admin', 'community_moderator'), false)
      OR ${verifiedPhotoPredicateSql()}) AS can_broadcast,
    (u.messaging_restricted_until IS NULL OR u.messaging_restricted_until <= now()) AS can_write
  FROM users u LEFT JOIN user_profiles up ON up.user_id = u.id
  WHERE u.email_verified IS TRUE AND u.is_banned IS NOT TRUE AND COALESCE(u.status, 'active') = 'active'
    AND (up.age IS NULL OR up.age BETWEEN 18 AND 110)
    AND (up.birthday IS NULL OR (up.birthday <= current_date - interval '18 years'
      AND up.birthday > current_date - interval '111 years'))
    AND (up.birthday IS NOT NULL OR up.age IS NOT NULL OR EXISTS (
      SELECT 1 FROM legal_acceptances a WHERE a.user_id=u.id AND a.adult_confirmed IS TRUE))`

// Identifiers below are fixed SQL aliases, never request parameters.
function unblocked(a: string, b: string) {
  return `NOT EXISTS (SELECT 1 FROM user_blocks b WHERE
    (b.blocker_id=${a} AND b.blocked_id=${b}) OR (b.blocked_id=${a} AND b.blocker_id=${b}))`
}

const people = `WITH eligible AS NOT MATERIALIZED (${adults}), present AS NOT MATERIALIZED (
  SELECT q.*, e.name, e.can_write FROM roulette_queue q JOIN eligible e ON e.id=q.user_id
  WHERE q.seen_at > now() - interval '20 seconds' AND (NOT q.camera OR e.can_broadcast)
)`
const peers = `${people}, duo AS (
  SELECT me.user_id, me.seat, me.camera, me.can_write, me.pair_id, peer.user_id AS peer_id,
    peer.camera AS peer_camera, peer.name, peer.typing_at, me.accepted, peer.accepted AS peer_accepted
  FROM present me JOIN present peer ON peer.pair_id=me.pair_id AND peer.user_id<>me.user_id
  WHERE ${unblocked('me.user_id', 'peer.user_id')}
)`
const allowed = `${peers}, active AS (
  SELECT * FROM duo WHERE user_id=$1 AND seat=$2 AND pair_id=$3 AND accepted AND peer_accepted
)`

export async function liveLobby(user: string) {
  const [result] = await sql.query<Omit<Lobby, 'relay' | 'voice'>[]>(`${people}
    SELECT me.can_broadcast AS "canBroadcast", waiting.* FROM eligible me CROSS JOIN LATERAL
      (SELECT count(*)::int AS available, (count(*) FILTER(WHERE p.camera))::int AS cameras FROM present p
      WHERE p.user_id<>$1 AND p.pair_id IS NULL AND ${unblocked('p.user_id','$1')}) waiting WHERE me.id=$1`, [user])
  if (!result) throw new LiveError(403, 'Un compte actif, une adresse confirmée et une majorité déclarée sont nécessaires.')
  return result
}

// Lock only the brief queue mutations, never the media, chat or session checks.
// Deleting both channels also deletes the text and invalidates both socket leases.
async function release(db: PoolClient, pair: string) {
  await db.query(`DELETE FROM roulette_rooms WHERE host_id IN
    (SELECT user_id FROM roulette_queue WHERE pair_id=$1) OR id=$1`, [pair])
}

async function match(db: PoolClient, user: string) {
  const candidate = (await db.query(`${people}
    SELECT p.user_id FROM present me CROSS JOIN present p
    WHERE me.user_id=$1 AND p.user_id<>me.user_id AND me.pair_id IS NULL AND p.pair_id IS NULL
      AND me.previous_id IS DISTINCT FROM p.user_id
      AND p.previous_id IS DISTINCT FROM me.user_id AND ${unblocked('p.user_id','me.user_id')}
    ORDER BY p.camera DESC, random() LIMIT 1`, [user])).rows[0]
  if (!candidate) return
  const other = candidate.user_id
  const rooms = await db.query(`INSERT INTO roulette_rooms(host_id, socket_hash)
    SELECT id, replace(gen_random_uuid()::text || gen_random_uuid()::text,'-','')
    FROM unnest($1::uuid[]) AS owners(id) RETURNING id`, [[user, other]])
  await db.query(`UPDATE roulette_queue SET pair_id=$3, accepted=false, paired_at=now(), typing_at=NULL,
    previous_id=CASE WHEN user_id=$1 THEN $2::uuid ELSE $1::uuid END WHERE user_id IN ($1,$2)`,
    [user, other, rooms.rows[0].id])
}

const snapshot = `${peers}
      SELECT q.seat, q.camera, d.pair_id AS pair, coalesce(d.accepted,false) AS accepted,
        CASE WHEN d.peer_id IS NOT NULL THEN json_build_object('id',d.peer_id,'name',d.name,
          'camera',d.peer_camera,'accepted',d.peer_accepted,
          'typing',coalesce(d.typing_at > now() - interval '3 seconds',false)) END AS partner,
        COALESCE((SELECT json_agg(json_build_object('id',m.id,'author',m.author_id,'body',m.body,
          'name',CASE WHEN m.author_id=q.user_id THEN q.name ELSE d.name END) ORDER BY m.sent_at)
          FROM (SELECT * FROM roulette_messages WHERE room_id=d.pair_id AND d.accepted AND d.peer_accepted
            AND sent_at > now()-interval '5 minutes' ORDER BY sent_at DESC LIMIT 50) m),'[]') AS messages
      FROM present q LEFT JOIN duo d ON d.user_id=q.user_id WHERE q.user_id=$1`

export type Move = 'start' | 'pulse' | 'accept' | 'next' | 'leave'
export async function advance(user: string, action: Move, seat: string | null, pair: string | null, camera = false) {
  // The regular heartbeat needs no queue lock. Only fall through to the
  // matcher when the partner left, a right expired or a seat is still free.
  if (action === 'pulse') {
    const [active] = await sql.query<Encounter[]>(`WITH heartbeat AS (
        UPDATE roulette_queue SET seen_at=now() WHERE user_id=$1 AND seat=$2
          AND seen_at > now()-interval '20 seconds' RETURNING seat
      ) SELECT s.* FROM (${snapshot}) s JOIN heartbeat h USING(seat)
        WHERE s.pair IS NOT NULL OR EXISTS (
          SELECT 1 FROM roulette_queue q WHERE q.seat=s.seat AND q.pair_id IS NULL
          AND NOT EXISTS (SELECT 1 FROM roulette_queue w WHERE w.user_id<>q.user_id AND w.pair_id IS NULL
            AND w.seen_at>now()-interval '20 seconds' AND w.previous_id IS DISTINCT FROM q.user_id
            AND q.previous_id IS DISTINCT FROM w.user_id AND ${unblocked('w.user_id','q.user_id')})
        )`, [user,seat])
    if (active) return active
  }
  return withTransaction(async db => {
    await db.query('SELECT pg_advisory_xact_lock(174021, 17)')
    await db.query(`DELETE FROM roulette_rooms WHERE host_id NOT IN
      (SELECT user_id FROM roulette_queue WHERE pair_id IS NOT NULL)
      OR host_id IN (SELECT q.user_id FROM roulette_queue q JOIN roulette_queue stale
        ON q.pair_id=stale.pair_id WHERE stale.seen_at <= now() - interval '20 seconds')`)
    await db.query("DELETE FROM roulette_queue WHERE seen_at <= now() - interval '20 seconds'")
    if (action === 'start') {
      const row = (await db.query(`${people}
        INSERT INTO roulette_queue(user_id,camera) SELECT id,$2 FROM eligible WHERE id=$1 AND (NOT $2 OR can_broadcast)
        ON CONFLICT (user_id) DO NOTHING RETURNING seat`, [user,camera])).rows[0]
      if (!row) throw new LiveError(403, 'Vérifiez votre profil photo ou fermez la Chatroulette sur votre autre appareil.')
      seat = row.seat
    }
    const mine = (await db.query(`SELECT pair_id FROM roulette_queue WHERE user_id=$1 AND seat=$2`, [user,seat])).rows[0]
    if (!mine) return null
    if (action === 'leave') {
      if (mine.pair_id) await release(db,mine.pair_id)
      await db.query('DELETE FROM roulette_queue WHERE user_id=$1 AND seat=$2',[user,seat])
      return null
    }
    const stillEligible = (await db.query(`${people} SELECT user_id FROM present WHERE user_id=$1`,[user])).rowCount
    if (!stillEligible) {
      if (mine.pair_id) await release(db,mine.pair_id)
      await db.query('DELETE FROM roulette_queue WHERE user_id=$1',[user])
      return null
    }
    await db.query('UPDATE roulette_queue SET seen_at=now() WHERE user_id=$1',[user])
    if (mine.pair_id) {
      const partner = (await db.query(`${peers} SELECT * FROM duo WHERE user_id=$1`,[user])).rows[0]
      if (!partner || (action === 'next' && pair === mine.pair_id)) {
        await release(db,mine.pair_id)
      } else if (action === 'accept' && mine.pair_id === pair) {
        await db.query('UPDATE roulette_queue SET accepted=true WHERE user_id=$1 AND pair_id=$2',[user,pair])
      }
    }
    if (!mine.pair_id || action === 'next') await match(db,user)
    const result = await db.query<Encounter>(snapshot, [user])
    return result.rows[0] || null
  })
}

export async function bindSocket(user: string, seat: string, pair: string, publish: boolean, challenge: string) {
  const [row] = await sql.query<{id:string}[]>(publish
    ? `${allowed} UPDATE roulette_rooms r SET socket_hash=$4 FROM active a
       WHERE r.host_id=a.user_id AND a.camera RETURNING r.id`
    : `${allowed} INSERT INTO roulette_viewers (user_id,room_id,socket_hash)
       SELECT a.user_id,r.id,$4 FROM active a JOIN roulette_rooms r ON r.host_id=a.peer_id WHERE a.peer_camera
       ON CONFLICT (user_id) DO UPDATE SET socket_hash=excluded.socket_hash,room_id=excluded.room_id
       RETURNING id`, [user,seat,pair,challenge])
  if (!row) throw new LiveError(410, 'Échange terminé.')
}

export async function socketGrant(socketHash: string) {
  const [grant] = await sql.query<{room:string,host:boolean}[]>(`${peers}
    SELECT r.id AS room, true AS host FROM roulette_rooms r JOIN duo d ON d.user_id=r.host_id
      WHERE r.socket_hash=$1 AND d.accepted AND d.peer_accepted AND d.camera
    UNION ALL
    SELECT r.id AS room, false AS host FROM roulette_viewers v JOIN duo d ON d.user_id=v.user_id
      JOIN roulette_rooms r ON r.id=v.room_id AND r.host_id=d.peer_id
      WHERE v.socket_hash=$1 AND d.accepted AND d.peer_accepted AND d.peer_camera`, [socketHash])
  return grant
}

export async function liveChat(user: string, seat: string, pair: string, body: string) {
  if (evaluateMemberContent({surface:'message',content:body}).decision !== 'allow' ||
    (await evaluateMessageModeration({senderId:user,content:body})).outcome !== 'allow') {
    throw new LiveError(422, 'Message refusé. Respectez la charte et gardez vos coordonnées privées.')
  }
  const sent = await sql.query<{id: string}[]>(`${allowed}
    INSERT INTO roulette_messages(room_id,author_id,body) SELECT pair_id,user_id,$4 FROM active
    WHERE can_write AND (SELECT count(*) FROM roulette_messages
      WHERE author_id=$1 AND sent_at > now() - interval '10 seconds') < 6
    RETURNING id`, [user, seat, pair, body])
  if (!sent.length) throw new LiveError(429, 'Envoi indisponible. Vérifiez la rencontre et patientez quelques secondes.')
}
export async function typing(user: string, seat: string, pair: string) {
  await sql.query(`${allowed} UPDATE roulette_queue q SET typing_at=now() FROM active a WHERE q.user_id=a.user_id`,[user,seat,pair])
}
