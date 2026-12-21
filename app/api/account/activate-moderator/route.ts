import { NextRequest, NextResponse } from 'next/server'
import { rateLimit } from '@/lib/rate-limit'
import { activateModerator } from '@/lib/moderator-activation'

export async function POST(request: NextRequest) {
  const reply = (status: number) => NextResponse.json({ success: status === 200 }, {
    status, headers: { 'Cache-Control': 'no-store' }
  })
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown'
  if (!rateLimit('activation:' + ip, 15, 15 * 60_000).success) return reply(429)
  if (!request.headers.get('content-type')?.startsWith('application/json')) return reply(400)
  const input = await request.json().catch(() => null)
  try {
    return reply(await activateModerator(input) ? 200 : 400)
  } catch {
    return reply(503)
  }
}
