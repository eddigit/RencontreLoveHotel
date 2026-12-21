import { z } from 'zod'
import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/lib/auth'
import { joinLive, leaveLive, liveChat, liveLobby, liveState, LiveError, startLive } from '@/lib/chatroulette-service'
import { rateLimit } from '@/lib/rate-limit'

const room = z.string().uuid()
const viewer = room.nullable()
const challenge = z.string().regex(/^[0-9a-f]{64}$/)
const rules = z.literal(true)
const command = z.discriminatedUnion('action', [
  z.object({action: z.literal('list')}).strict(),
  z.object({action: z.literal('start'), challenge, rules}).strict(),
  z.object({action: z.literal('join'), room, challenge, rules}).strict(),
  z.object({action: z.literal('pulse'), room, viewer}).strict(),
  z.object({action: z.literal('leave'), room, viewer}).strict(),
  z.object({action: z.literal('send'), room, viewer, body: z.string().trim().min(1).max(400)}).strict()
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
        return json({...lobby, relay})
      }
      case 'start': return json(await startLive(user, input.challenge))
      case 'join': return json({viewer: await joinLive(user, input.room, input.challenge)})
      case 'pulse': return json(await liveState(user, input.room, input.viewer))
      case 'send': await liveChat(user, input.room, input.viewer, input.body); break
      case 'leave': await leaveLive(user, input.room, input.viewer); break
    }
    return json({ok: true})
  } catch (e) {
    if (e instanceof LiveError) return json({error: e.message}, e.status)
    return json({error: 'Direct momentanément indisponible. Réessayez.'}, 503)
  }
}
