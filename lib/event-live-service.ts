import { sql, withTransaction } from '@/lib/db'
import { LiveError } from '@/lib/chatroulette-service'
import { evaluateMemberContent } from '@/lib/contact-safety-policy'
import { evaluateMessageModeration } from '@/lib/moderation-case-service'
import { liveAccess, unblocked } from '@/lib/event-live-access'
import { audienceLimit, type Seat, type Directory, type LiveState } from '@/lib/event-live'

const active = `${liveAccess}, me AS (
  SELECT * FROM present WHERE user_id=$1 AND room_id=$2 AND seat=$3
)`
const keys = (user:string,x:Seat) => [user,x.room,x.seat]
const expired = () => new LiveError(410,'Ce live est terminé ou votre accès a pris fin.')
const purge = `DELETE FROM event_lives l WHERE NOT EXISTS (
  SELECT 1 FROM event_live_members h WHERE h.room_id=l.id AND h.user_id=l.host_id
    AND h.seen_at>now()-interval '20 seconds')`

export async function listLives(user:string) {
  // A tab or phone can disappear without sending leave. Grant checks always
  // enforce the deadline even before the next directory sweep.
  await sql.query(purge)
  const [result]=await sql.query<Omit<Directory,'relay'|'voice'>[]>(`${liveAccess}
    SELECT u.id AS me, u.can_broadcast AS "canBroadcast",
      COALESCE((SELECT json_agg(json_build_object('id',e.id,'title',e.title,'image',e.image,'date',e.event_date)
        ORDER BY abs(e.event_date::date-(now() AT TIME ZONE 'Europe/Paris')::date),e.event_date DESC)
        FROM events e WHERE e.creator_id=u.id AND e.publication_status='published'),'[]') AS events,
      COALESCE((SELECT json_agg(json_build_object(
        'room',l.id,'host',json_build_object('id',l.host_id,'name',l.name),
        'event',json_build_object('id',l.event_id,'title',l.title,'image',l.image,'date',l.event_date),
        'started',l.started_at,'mic',l.mic,'viewers',(SELECT count(*) FROM present p
          WHERE p.room_id=l.id AND NOT p.host AND p.socket_hash IS NOT NULL))
        ORDER BY l.started_at DESC)
        FROM rooms l WHERE l.ready AND ${unblocked('u.id','l.host_id')}
        AND NOT EXISTS (SELECT 1 FROM event_live_members b WHERE b.user_id=u.id AND b.room_id=l.id AND b.excluded)
      ),'[]') AS lives FROM members u WHERE u.id=$1`,[user])
  if(!result)throw new LiveError(403,'Les lives sont réservés aux membres majeurs avec une adresse confirmée.')
  return result
}

export async function startLive(user:string,event:string) {
  return withTransaction(async db=>{
    await db.query(purge)
    const result=await db.query<Seat>(`${liveAccess}, created AS (
      INSERT INTO event_lives(event_id,host_id) SELECT e.id,u.id FROM events e
        JOIN members u ON u.id=e.creator_id AND u.can_broadcast WHERE e.id=$2 AND u.id=$1
        AND e.publication_status='published' ON CONFLICT DO NOTHING RETURNING id,host_id)
      INSERT INTO event_live_members(room_id,user_id) SELECT id,host_id FROM created
      RETURNING room_id AS room,seat`,[user,event])
    if(!result.rows[0])throw new LiveError(403,'Vérifiez votre photo et votre événement publié. Un seul live peut être ouvert à la fois.')
    return result.rows[0]
  })
}

export async function joinLive(user:string,room:string) {
  return withTransaction(async db=>{
    // Serialize the last available place, not media or ordinary heartbeats.
    await db.query('SELECT id FROM event_lives WHERE id=$1 FOR UPDATE',[room])
    const result=await db.query<Seat>(`${liveAccess}
      INSERT INTO event_live_members AS existing(room_id,user_id) SELECT l.id,u.id
      FROM rooms l CROSS JOIN members u WHERE l.id=$2 AND l.ready AND u.id=$1 AND u.id<>l.host_id
        AND ${unblocked('u.id','l.host_id')}
        AND (SELECT count(*) FROM present p WHERE p.room_id=l.id AND NOT p.host AND p.user_id<>$1)<$3
      ON CONFLICT(room_id,user_id) DO UPDATE SET seen_at=now(),seat=gen_random_uuid(),socket_hash=NULL
        WHERE NOT existing.excluded
      RETURNING room_id AS room,seat`,[user,room,audienceLimit])
    if(!result.rows[0])throw new LiveError(403,'Ce live est complet ou indisponible.')
    return result.rows[0]
  })
}

export async function leaveLive(user:string,x:Seat) {
  await sql.query(`WITH stopped AS (
    DELETE FROM event_lives l USING event_live_members p
    WHERE l.host_id=$1 AND l.id=$2 AND p.room_id=l.id AND p.user_id=l.host_id AND p.seat=$3 RETURNING l.id)
    DELETE FROM event_live_members p WHERE p.user_id=$1 AND p.room_id=$2 AND p.seat=$3
      AND NOT p.excluded AND NOT EXISTS (SELECT 1 FROM stopped)`,keys(user,x))
}

async function change(user:string,x:Seat,statement:string,params:unknown[]=[]) {
  const result=await sql.query<{id:string}[]>(`${active} ${statement} RETURNING 1 AS id`,[...keys(user,x),...params])
  if(!result.length)throw expired()
}
export function bindLive(user:string,x:Seat,challenge:string) {
  return change(user,x,`UPDATE event_live_members p SET socket_hash=$4 FROM me
    WHERE p.seat=me.seat AND p.socket_hash IS NULL`,[challenge])
}
export function updateSound(user:string,x:Seat,mic:boolean) {
  return change(user,x,`UPDATE event_lives l SET mic=$4,ready=true FROM me
    WHERE me.host AND me.socket_hash IS NOT NULL AND l.id=me.room_id`,[mic])
}
export function likeLive(user:string,x:Seat,liked:boolean) {
  return change(user,x,`UPDATE event_live_members p SET liked=$4 FROM me
    WHERE NOT me.host AND p.seat=me.seat`,[liked])
}
export function removeComment(user:string,x:Seat,id:string) {
  return change(user,x,`DELETE FROM event_live_comments c USING me WHERE c.id=$4
    AND c.room_id=me.room_id AND (me.host OR c.author_id=me.user_id)`,[id])
}
export function excludeViewer(user:string,x:Seat,target:string) {
  return change(user,x,`UPDATE event_live_members p SET excluded=true,socket_hash=NULL,liked=false
    FROM me WHERE me.host AND p.room_id=me.room_id AND p.user_id=$4 AND p.user_id<>me.user_id`,[target])
}

export async function sendComment(user:string,x:Seat,body:string) {
  if(evaluateMemberContent({surface:'message',content:body}).decision!=='allow' ||
    (await evaluateMessageModeration({senderId:user,content:body})).outcome!=='allow'){
    throw new LiveError(422,'Commentaire refusé. Respectez la charte et gardez vos coordonnées privées.')
  }
  const sent=await sql.query<{id:string}[]>(`${active}
    INSERT INTO event_live_comments(room_id,author_id,body) SELECT room_id,user_id,$4 FROM me
      WHERE can_write AND socket_hash IS NOT NULL AND (SELECT count(*) FROM event_live_comments
        WHERE author_id=$1 AND sent_at>now()-interval '10 seconds')<6
    RETURNING id`,[...keys(user,x),body])
  if(!sent.length)throw new LiveError(429,'Envoi impossible. Vérifiez votre accès ou patientez quelques secondes.')
}

export async function liveState(user:string,x:Seat) {
  const [value]=await sql.query<LiveState[]>(`${active}, heartbeat AS (
    UPDATE event_live_members p SET seen_at=now() FROM me WHERE p.seat=me.seat
      AND NOT p.excluded AND p.seen_at<now()-interval '4 seconds'
  ), viewers AS (
    SELECT p.user_id,p.name,p.liked FROM present p JOIN me ON me.room_id=p.room_id
      WHERE NOT p.host AND p.socket_hash IS NOT NULL
  )
  SELECT me.started_at AS started, me.mic, me.liked,
    (SELECT count(*)::int FROM viewers) AS viewers,
    (SELECT count(*)::int FROM viewers WHERE liked) AS likes,
    CASE WHEN me.host THEN COALESCE((SELECT json_agg(json_build_object('id',user_id,'name',name)
      ORDER BY name) FROM viewers),'[]') ELSE '[]'::json END AS audience,
    COALESCE((SELECT json_agg(json_build_object('id',c.id,'author',c.author_id,'name',c.name,
      'sent',c.sent_at,'body',c.body) ORDER BY c.sent_at) FROM (
      SELECT m.*,u.name FROM event_live_comments m JOIN members u ON u.id=m.author_id
        WHERE m.room_id=me.room_id AND ${unblocked('m.author_id','me.user_id')}
          AND NOT EXISTS (SELECT 1 FROM event_live_members banned WHERE banned.room_id=m.room_id
            AND banned.user_id=m.author_id AND banned.excluded)
        ORDER BY m.sent_at DESC LIMIT 50) c),'[]') AS comments
    FROM me`,keys(user,x))
  if(!value)throw expired()
  return value
}
