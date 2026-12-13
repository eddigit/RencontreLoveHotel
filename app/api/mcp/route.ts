import { NextResponse } from 'next/server'
import { authenticateMcpRequest, McpAuthError } from '@/lib/mcp/auth'
import { handlePayload } from '@/lib/mcp/server'
import { rpcError, RPC_ERRORS } from '@/lib/mcp/protocol'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30

const MAX_BODY_BYTES = 256 * 1024

export async function POST(request: Request) {
  let agent
  try {
    agent = await authenticateMcpRequest(request)
  } catch (error) {
    if (error instanceof McpAuthError) {
      return NextResponse.json({ error: error.message }, {
        status: error.status,
        headers: error.status === 401 ? { 'WWW-Authenticate': 'Bearer realm="joug-mcp"' } : undefined
      })
    }
    console.error('[mcp] authentification impossible', error instanceof Error ? error.message : error)
    return NextResponse.json({ error: 'Service indisponible' }, { status: 503 })
  }

  const raw = await request.text()
  if (raw.length > MAX_BODY_BYTES) return NextResponse.json(rpcError(null, RPC_ERRORS.invalidRequest, 'Requête trop volumineuse'), { status: 413 })
  let payload: unknown
  try {
    payload = JSON.parse(raw)
  } catch {
    return NextResponse.json(rpcError(null, RPC_ERRORS.parse, 'JSON invalide'), { status: 400 })
  }

  const response = await handlePayload(payload, agent)
  if (response === null) return new NextResponse(null, { status: 202 })
  return NextResponse.json(response, { headers: { 'Cache-Control': 'no-store' } })
}

// Transport Streamable HTTP sans flux serveur : GET non pris en charge.
export function GET() {
  return new NextResponse(null, { status: 405, headers: { Allow: 'POST' } })
}
