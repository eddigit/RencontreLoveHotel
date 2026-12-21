import { createHash } from 'node:crypto'
import { socketGrant } from '@/lib/chatroulette-service'
import { rateLimit } from '@/lib/rate-limit'

// Deliberately separate from the member API. Only the relay holds the proof.
export async function POST(request: Request) {
  const deny = () => new Response(null, {status: 403, headers: {'Cache-Control': 'no-store'}})
  if (request.headers.has('origin') || request.headers.get('content-type') !== 'application/json' ||
    Number(request.headers.get('content-length')) > 256 || !rateLimit('relay-renew', 1800, 10000).success) return deny()
  try {
    const { proof } = await request.json()
    if (typeof proof !== 'string' || !/^[0-9a-f]{64}$/.test(proof)) return deny()
    const grant = await socketGrant(createHash('sha256').update(proof).digest('hex'))
    return grant ? Response.json(grant, {headers: {'Cache-Control': 'no-store'}}) : deny()
  } catch { return deny() }
}
