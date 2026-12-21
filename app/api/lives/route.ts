import { getServerSession } from 'next-auth/next'
import { z } from 'zod'
import { authOptions } from '@/lib/auth'
import { rateLimit } from '@/lib/rate-limit'
import { channelCatalogue, scheduleTopic } from '@/lib/joug-channel'
import { LiveError } from '@/lib/chatroulette-service'
import {
  bindLive, excludeViewer, joinLive, leaveLive, likeLive, listLives, liveState,
  removeComment, sendComment, startLive, updateSound
} from '@/lib/event-live-service'

const id=z.string().uuid()
const seat={room:id,seat:id}
const commands=z.discriminatedUnion('action',[
  z.object({action:z.literal('channel')}).strict(),
  z.object({action:z.literal('schedule'),title:z.string().trim().min(3).max(100),
    description:z.string().trim().max(600),date:z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/).refine(value=>{
      const date=new Date(value+'Z')
      return Number.isFinite(date.getTime())&&date.toISOString().slice(0,16)===value
    })}).strict(),
  z.object({action:z.literal('list')}).strict(),
  z.object({action:z.literal('start'),event:id,consent:z.literal(true)}).strict(),
  z.object({action:z.literal('join'),room:id,consent:z.literal(true)}).strict(),
  z.object({action:z.literal('leave'),...seat}).strict(),
  z.object({action:z.literal('bind'),...seat,challenge:z.string().regex(/^[0-9a-f]{64}$/)}).strict(),
  z.object({action:z.literal('pulse'),...seat}).strict(),
  z.object({action:z.literal('sound'),...seat,mic:z.boolean()}).strict(),
  z.object({action:z.literal('send'),...seat,body:z.string().trim().min(1).max(400)}).strict(),
  z.object({action:z.literal('remove'),...seat,comment:id}).strict(),
  z.object({action:z.literal('exclude'),...seat,target:id}).strict(),
  z.object({action:z.literal('like'),...seat,liked:z.boolean()}).strict()
])
function json(data:unknown,status=200){
  return Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}})
}
export async function POST(request:Request){
  const url=new URL(request.url)
  const protocol=request.headers.get('x-forwarded-proto')||url.protocol.slice(0,-1)
  const host=request.headers.get('host')||url.host
  if(request.headers.get('origin')!==`${protocol}://${host}` ||
     request.headers.get('content-type')?.split(';')[0]!=='application/json' ||
     Number(request.headers.get('content-length'))>4096)return json({error:'Requête refusée.'},403)
  try {
    const session=await getServerSession(authOptions)
    const user=session?.user?.id
    if(!user||!session.user.email_verified)return json({error:'Reconnectez-vous et confirmez votre adresse.'},401)
    const parsed=commands.safeParse(await request.json().catch(()=>null))
    if(!parsed.success)return json({error:'Requête invalide.'},400)
    const x=parsed.data
    if(x.action!=='leave'&&!rateLimit('event-live-'+user,160,60_000).success)
      throw new LiveError(429,'Patientez quelques instants.')
    const voice=process.env.JOUG_LIVE_VOICE==='1'
    switch(x.action){
      case 'channel':return json(await channelCatalogue(user))
      case 'schedule':
        if(!rateLimit('event-schedule-'+user,5,60_000).success)throw new LiveError(429,'Patientez avant de programmer un autre live.')
        return json(await scheduleTopic(user,x))
      case 'list': {
        const relay=process.env.JOUG_LIVE_RELAY_URL
        if(!relay||!/^wss:\/\/[a-z0-9.-]+\/live$|^ws:\/\/127\.0\.0\.1:\d+\/live$/.test(relay))
          throw new LiveError(503,'Le relais vidéo est indisponible.')
        return json({...await listLives(user),relay,voice})
      }
      case 'start':return json(await startLive(user,x.event))
      case 'join':return json(await joinLive(user,x.room))
      case 'leave':await leaveLive(user,x);break
      case 'pulse':return json(await liveState(user,x))
      case 'bind':await bindLive(user,x,x.challenge);break
      case 'sound':
        if(x.mic&&!voice)throw new LiveError(409,'Le son est momentanément indisponible.')
        await updateSound(user,x,x.mic);break
      case 'send':await sendComment(user,x,x.body);break
      case 'like':await likeLive(user,x,x.liked);break
      case 'remove':await removeComment(user,x,x.comment);break
      case 'exclude':await excludeViewer(user,x,x.target);break
    }
    return json({ok:true})
  }catch(e){
    if(e instanceof LiveError)return json({error:e.message},e.status)
    return json({error:'Les lives sont momentanément indisponibles. Réessayez.'},503)
  }
}
