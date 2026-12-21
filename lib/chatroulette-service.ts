import { sql } from '@/lib/db'
import { verifiedPhotoPredicateSql } from '@/lib/photo-verification-badge'
import { evaluateMemberContent } from '@/lib/contact-safety-policy'
import { evaluateMessageModeration } from '@/lib/moderation-case-service'
import type { LiveLobby, LiveRoom, LiveState } from '@/lib/chatroulette'

export class LiveError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

// An explicit underage birthday or age overrides any older declaration.
// Legacy accounts can have a birthday without an acceptance journal or vice versa.
const adults = `SELECT u.id, u.name, ${verifiedPhotoPredicateSql()} AS verified,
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

const liveRooms = `SELECT r.id, r.host_id AS host, h.name, r.started_at
   FROM roulette_rooms r JOIN eligible h ON h.id=r.host_id AND h.verified
   WHERE r.seen_at > now() - interval '20 seconds'`

export async function liveLobby(user: string): Promise<LiveLobby> {
  const [result] = await sql.query<LiveLobby[]>(`
    WITH eligible AS NOT MATERIALIZED (${adults}), live AS (${liveRooms}),
    purge AS (DELETE FROM roulette_rooms WHERE seen_at <= now() - interval '20 seconds'),
    cleanup AS (DELETE FROM roulette_viewers WHERE seen_at <= now() - interval '20 seconds'),
    expire AS (DELETE FROM roulette_messages WHERE sent_at <= now() - interval '5 minutes')
    SELECT me.verified AS "canBroadcast", COALESCE((
      SELECT json_agg(json_build_object('id',id,'host',host,'name',name) ORDER BY started_at,id)
      FROM live WHERE host<>$1 AND ${unblocked('host','$1')}
    ), '[]') AS rooms FROM eligible me WHERE me.id=$1`, [user])
  if (!result) throw new LiveError(403, 'Un compte actif, une adresse confirmée et une majorité déclarée sont nécessaires.')
  return result
}

export async function startLive(user: string, challenge: string) {
  const [room] = await sql.query<LiveRoom[]>(`
    WITH eligible AS (${adults}), created AS (
      INSERT INTO roulette_rooms(host_id,socket_hash) SELECT id,$2 FROM eligible WHERE id=$1 AND verified
      ON CONFLICT (host_id) DO NOTHING RETURNING id,host_id
    ) SELECT c.id,c.host_id AS host,e.name FROM created c JOIN eligible e ON e.id=c.host_id`, [user, challenge])
  if (!room) throw new LiveError(403, 'Vérifiez votre profil photo ou fermez le direct déjà ouvert sur un autre appareil.')
  return room
}

export async function joinLive(user: string, room: string, challenge: string) {
  const [viewer] = await sql.query<{ id: string }[]>(`
    WITH eligible AS NOT MATERIALIZED (${adults}), live AS (${liveRooms})
    INSERT INTO roulette_viewers(user_id,room_id,socket_hash)
    SELECT me.id, live.id, $3 FROM eligible me CROSS JOIN live
    WHERE me.id=$1 AND live.id=$2 AND live.host<>$1 AND ${unblocked('live.host','$1')}
    ON CONFLICT (user_id) DO UPDATE SET id=excluded.id,room_id=excluded.room_id,socket_hash=excluded.socket_hash,seen_at=now()
    RETURNING id`, [user, room, challenge])
  if (!viewer) throw new LiveError(410, 'Ce direct n’est plus disponible.')
  return viewer.id
}

const permitted = `WITH eligible AS NOT MATERIALIZED (${adults}), live AS (${liveRooms}),
  participant AS (
    SELECT l.id,l.host,me.can_write FROM live l JOIN eligible me ON me.id=$1
    WHERE l.id=$2 AND ${unblocked('l.host','$1')}
      AND ((l.host=$1 AND $3::uuid IS NULL) OR EXISTS (
        SELECT 1 FROM roulette_viewers v WHERE v.room_id=l.id AND v.user_id=$1 AND v.id=$3
          AND v.seen_at > now() - interval '20 seconds'))
  )`

export async function liveState(user: string, room: string, viewer: string | null) {
  const [state] = await sql.query<LiveState[]>(`${permitted},
    host_ping AS (UPDATE roulette_rooms SET seen_at=now() FROM participant p
      WHERE roulette_rooms.id=p.id AND p.host=$1 RETURNING p.id),
    viewer_ping AS (UPDATE roulette_viewers SET seen_at=now() FROM participant p
      WHERE roulette_viewers.room_id=p.id AND user_id=$1 AND roulette_viewers.id=$3 RETURNING p.id),
    audience AS (
      SELECT e.id, e.name FROM roulette_viewers v JOIN eligible e ON e.id=v.user_id
      JOIN participant p ON p.id=v.room_id
      WHERE v.seen_at > now() - interval '20 seconds' AND ${unblocked('v.user_id','p.host')}
      AND ${unblocked('v.user_id','$1')}
    ), recent AS (
      SELECT m.id, m.author_id AS author, e.name, m.body, m.sent_at
      FROM roulette_messages m JOIN eligible e ON e.id=m.author_id
      JOIN participant p ON p.id=m.room_id
      WHERE m.sent_at > now() - interval '5 minutes' AND ${unblocked('m.author_id','$1')}
        AND ${unblocked('m.author_id','p.host')}
      ORDER BY sent_at DESC LIMIT 40
    )
    SELECT (SELECT count(*)::int FROM audience) AS count,
      CASE WHEN p.host=$1 THEN COALESCE((SELECT json_agg(a) FROM audience a),'[]') ELSE '[]' END AS viewers,
      COALESCE((SELECT json_agg(json_build_object('id',id,'author',author,'name',name,'body',body)
        ORDER BY sent_at) FROM recent),'[]') AS messages
    FROM participant p`, [user, room, viewer])
  if (!state) throw new LiveError(410, 'Le direct est terminé ou votre accès a changé.')
  return state
}

export async function leaveLive(user: string, room: string, viewer: string | null) {
  if (viewer) {
    await sql.query('DELETE FROM roulette_viewers WHERE user_id=$1 AND room_id=$2 AND id=$3', [user, room, viewer])
  } else {
    await sql.query('DELETE FROM roulette_rooms WHERE host_id=$1 AND id=$2', [user, room])
  }
}

export async function liveChat(user: string, room: string, viewer: string | null, body: string) {
  const safety = evaluateMemberContent({ surface: 'message', content: body })
  if (safety.decision !== 'allow' || (await evaluateMessageModeration({ senderId: user, content: body })).outcome !== 'allow') {
    throw new LiveError(422, 'Message refusé. Respectez la charte et gardez vos coordonnées privées.')
  }
  const sent = await sql.query<{id: string}[]>(`${permitted}
    INSERT INTO roulette_messages(room_id,author_id,body) SELECT id,$1,$4 FROM participant
    WHERE can_write AND (SELECT count(*) FROM roulette_messages
      WHERE author_id=$1 AND sent_at > now() - interval '10 seconds') < 6
    RETURNING id`, [user, room, viewer, body])
  if (!sent.length) throw new LiveError(429, 'Envoi indisponible. Vérifiez le direct et patientez quelques secondes.')
}

// No member identifiers leave Joug. Revalidate both sides, including new blocks,
// each time the independent video relay asks to renew its short lease.
export async function socketGrant(socketHash: string) {
  const [grant] = await sql.query<{room: string, host: boolean}[]>(`
    WITH eligible AS NOT MATERIALIZED (${adults}), live AS (${liveRooms})
    SELECT l.id AS room, true AS host FROM live l JOIN roulette_rooms r ON r.id=l.id
      WHERE r.socket_hash=$1
    UNION ALL
    SELECT l.id AS room, false AS host FROM live l JOIN roulette_viewers v ON v.room_id=l.id
      JOIN eligible e ON e.id=v.user_id
      WHERE v.socket_hash=$1 AND v.seen_at > now() - interval '20 seconds'
        AND ${unblocked('v.user_id','l.host')}`, [socketHash])
  return grant
}
