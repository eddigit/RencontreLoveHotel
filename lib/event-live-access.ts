import { verifiedPhotoPredicateSql } from '@/lib/photo-verification-badge'

// Every organizer needs a valid photo, including moderators and admins.
// The directory, scheduling, start and relay renewals share this condition.
export function unblocked(a:string, b:string) {
  return `NOT EXISTS (SELECT 1 FROM user_blocks bl WHERE
    (bl.blocker_id=${a} AND bl.blocked_id=${b}) OR (bl.blocked_id=${a} AND bl.blocker_id=${b}))`
}

export const liveAccess = `WITH members AS NOT MATERIALIZED (
  SELECT u.id, u.name, u.role IN ('user','community_moderator','admin') AND ${verifiedPhotoPredicateSql()} AS can_broadcast,
    (u.messaging_restricted_until IS NULL OR u.messaging_restricted_until<=now()) AS can_write
  FROM users u LEFT JOIN user_profiles up ON up.user_id=u.id
  WHERE u.email_verified IS TRUE AND u.is_banned IS NOT TRUE AND COALESCE(u.status,'active')='active'
    AND (up.age IS NULL OR up.age BETWEEN 18 AND 110)
    AND (up.birthday IS NULL OR (up.birthday <= current_date - interval '18 years'
      AND up.birthday > current_date - interval '111 years'))
    AND (up.birthday IS NOT NULL OR up.age IS NOT NULL OR EXISTS (
      SELECT 1 FROM legal_acceptances a WHERE a.user_id=u.id AND a.adult_confirmed IS TRUE))
), rooms AS NOT MATERIALIZED (
  SELECT l.*, u.name, e.title, e.event_date, e.image FROM event_lives l
    JOIN events e ON e.id=l.event_id AND e.creator_id=l.host_id AND e.publication_status='published'
    JOIN members u ON u.id=l.host_id AND u.can_broadcast
    JOIN event_live_members h ON h.room_id=l.id AND h.user_id=l.host_id
      AND NOT h.excluded AND h.seen_at>now()-interval '20 seconds'
), present AS NOT MATERIALIZED (
  SELECT p.*, u.name, u.can_write, l.host_id, l.started_at, l.mic, (l.host_id=p.user_id) AS host
    FROM event_live_members p JOIN rooms l ON l.id=p.room_id JOIN members u ON u.id=p.user_id
    WHERE (l.ready OR p.user_id=l.host_id) AND NOT p.excluded
      AND p.seen_at>now()-interval '20 seconds' AND ${unblocked('p.user_id','l.host_id')}
)`

// Only the relay presents a proof. A join command never sets a broadcast role.
export const eventSocketGrant = `(${liveAccess}
  SELECT room_id AS room, host FROM present WHERE socket_hash=$1)`
