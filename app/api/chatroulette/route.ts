import { z } from 'zod'
import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/lib/auth'
import { advance, bindSocket, liveChat, liveLobby, LiveError, typing, videoReceived } from '@/lib/chatroulette-service'
import { rateLimit } from '@/lib/rate-limit'

const uuid = z.string().uuid()
const pair = {seat:uuid,pair:uuid}
const command = z.discriminatedUnion('action', [
  z.object({action:z.literal('list')}).strict(),
  z.object({action:z.literal('start'),camera:z.boolean(),rules:z.literal(true)}).strict(),
  z.object({action:z.literal('pulse'),seat:uuid}).strict(),
  z.object({action:z.literal('leave'),seat:uuid}).strict(),
  z.object({action:z.literal('accept'),...pair}).strict(),
  z.object({action:z.literal('next'),...pair}).strict(),
  z.object({action:z.literal('bind'),...pair,publish:z.boolean(),challenge:z.string().regex(/^[0-9a-f]{64}$/)}).strict(),
  z.object({action:z.literal('send'),...pair,body:z.string().trim().min(1).max(400)}).strict(),
  z.object({action:z.literal('frame'),...pair}).strict(),
  z.object({action:z.literal('typing'),...pair}).strict()
])
function json(data: unknown, status = 200) {
  return Response.json(data, {status, headers: {'Cache-Control': 'private, no-store'}})
}

export async function POST(req: Request) {
  const origin = req.headers.get('origin')
  const url = new URL(req.url)
  const host = req.headers.get('host') || url.host
  const protocol = req.headers.get('x-forwarded-proto') || url.protocol.slice(0, -1)
  if (!origin || origin !== `${protocol}://${host}` ||
    !req.headers.get('content-type')?.startsWith('application/json') ||
    Number(req.headers.get('content-length')) > 4096) return json({error: 'Requête refusée.'}, 403)
  try {
    const session = await getServerSession(authOptions)
    const user = session?.user?.id
    if (!user || !session.user.email_verified) return json({error: 'Reconnectez-vous et confirmez votre adresse.'}, 401)
    const parsed = command.safeParse(await req.json().catch(() => null))
    if (!parsed.success) return json({error: 'Requête invalide.'}, 400)
    const input = parsed.data
    if (input.action !== 'leave' && !rateLimit('live-' + user, 150, 60000).success) {
      return json({error: 'Patientez quelques instants.'}, 429)
    }
    switch (input.action) {
      case 'list': {
        const lobby = await liveLobby(user)
        const relay = process.env.JOUG_LIVE_RELAY_URL
        if (!relay || !/^wss:\/\/[a-z0-9.-]+\/live$|^ws:\/\/127\.0\.0\.1:\d+\/live$/.test(relay)) {
          throw new LiveError(503, 'Le relais vidéo est indisponible.')
        }
        // The first relay version accepts images only and closes on audio.
        return json({...lobby, relay, voice:process.env.JOUG_LIVE_VOICE === '1'})
      }
      case 'start': return json(await advance(user,'start',null,null,input.camera))
      case 'pulse': case 'accept': case 'next': case 'leave':
        return json(await advance(user,input.action,input.seat,'pair' in input ? input.pair : null))
      case 'bind': await bindSocket(user,input.seat,input.pair,input.publish,input.challenge); break
      case 'send': await liveChat(user,input.seat,input.pair,input.body); break
      case 'frame': await videoReceived(user,input.seat,input.pair); break
      case 'typing': await typing(user,input.seat,input.pair); break
    }
    return json({ok:true})
  } catch (e) {
    if (e instanceof LiveError) return json({error:e.message},e.status)
    return json({error:'Chatroulette momentanément indisponible. Réessayez.'},503)
  }
}
