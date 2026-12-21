import { sql } from '@/lib/db'
import { liveAccess, unblocked } from '@/lib/event-live-access'
import { LiveError } from '@/lib/chatroulette-service'
import { SHOWCASE_VISIBLE } from '@/lib/partner-showcase'
import { isValidPartnerSlug, safePhotoUrl } from '@/lib/partners'
import { parseReport, reportKeyPrefix, type PartnerReport } from '@/lib/partner-report'
import { formatEventDateTime, getEventImage } from '@/lib/event-presentation'
import { audienceLimit } from '@/lib/event-live'
import { ContactSafetyError, evaluateMemberContent } from '@/lib/contact-safety-policy'
import { enforceMemberContent } from '@/lib/content-safety-service'

export type ChannelVenue = {
  slug:string, name:string, city:string|null, image:string|null, headline:string|null, report:PartnerReport|null
}

// A topic is a real published event. Its date is an announcement only.
// The host must still explicitly start a broadcast, with consent and camera.
export async function scheduleTopic(user:string, topic:{title:string,description:string,date:string}) {
  const content = [topic.title,topic.description].join('\n')
  try {
    await enforceMemberContent({actorUserId:user,surface:'member_event',content})
    if(evaluateMemberContent({surface:'member_event',content}).decision!=='allow')
      throw new LiveError(422,'Gardez vos coordonnées privées et respectez les règles du cercle.')
  } catch(e) {
    if(e instanceof ContactSafetyError)throw new LiveError(422,'Vérifiez le sujet et sa description.')
    throw e
  }
  const [event] = await sql.query<{id:string}[]>(`${liveAccess}
    INSERT INTO events (creator_id,title,description,location,category,event_date,event_time,max_participants,publication_status,created_by_role)
    SELECT m.id,$2,$3,'En ligne sur la chaîne Joug','live_topic',$4::timestamp::date,$4::timestamp::time,$5,'published',
      CASE WHEN u.role='admin' THEN 'admin' ELSE 'member' END
    FROM members m JOIN users u ON u.id=m.id
    WHERE m.id=$1 AND m.can_broadcast AND m.can_write AND $4::timestamp > (now() AT TIME ZONE 'Europe/Paris')
      AND NOT EXISTS (SELECT 1 FROM events e WHERE e.creator_id=m.id AND e.category='live_topic'
        AND e.event_date=$4::timestamp::date AND e.event_time=$4::timestamp::time)
    RETURNING id`,[user,topic.title,topic.description,topic.date,audienceLimit])
  if(!event) throw new LiveError(403,'Programmation impossible. Vérifiez vos droits et choisissez un créneau à venir encore libre.')
  return event
}
export type Channel = {
  venues:ChannelVenue[],
  events:{id:string, title:string, image:string, when:string, topic:boolean}[]
}

type Catalogue = {
  events:{id:string,title:string,image:string|null,event_date:string,event_time:string,experience_type:string|null,category:string|null}[]
  venues:(Omit<ChannelVenue,'report'>&{report:string|null})[]
}

// This catalogue is fetched separately from the six-second directory so a
// partner query neither delays nor authorizes a live. Never send admin data.
export async function channelCatalogue(user:string):Promise<Channel>{
  const [data]=await sql.query<Catalogue[]>(`${liveAccess}
    SELECT
      COALESCE((SELECT json_agg(upcoming) FROM (
        SELECT e.id,e.title,e.image,e.event_date,e.event_time,e.experience_type,e.category
        FROM events e WHERE e.publication_status='published' AND ${unblocked('me.id','e.creator_id')}
          AND e.event_date::date+COALESCE(e.event_time::time,time '23:59:59') >= now() AT TIME ZONE 'Europe/Paris'
        ORDER BY (e.category IS NOT DISTINCT FROM 'live_topic') DESC,e.event_date,e.event_time,e.id LIMIT 12
      ) upcoming),'[]') AS events,
      COALESCE((SELECT json_agg(venue) FROM (
        SELECT p.public_slug AS slug,p.venue_name AS name,p.city,v.headline,
          COALESCE(NULLIF(v.cover_photo_url,''),v.photo_urls[1]) AS image,o.value AS report
        FROM partners p JOIN partner_venues v ON v.partner_id=p.id
        LEFT JOIN options o ON o.name=$2||p.id::text
        WHERE ${SHOWCASE_VISIBLE}
        ORDER BY p.featured DESC,p.featured_rank ASC NULLS LAST,lower(p.venue_name)
      ) venue),'[]') AS venues
    FROM members me WHERE me.id=$1`,[user,reportKeyPrefix])
  if(!data)throw new LiveError(403,'Cette chaîne est réservée aux membres majeurs avec une adresse confirmée.')
  return {
    events:data.events.map(event=>({
      id:event.id,title:event.title,image:getEventImage(event),when:formatEventDateTime(event),topic:event.category==='live_topic'
    })),
    venues:data.venues.filter(v=>isValidPartnerSlug(v.slug)).map(v=>({
      name:v.name,slug:v.slug,city:v.city,headline:v.headline,image:safePhotoUrl(v.image),report:parseReport(v.report)
    }))
  }
}
