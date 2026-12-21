import { createHash, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { WebSocket, WebSocketServer } from 'ws'

// A socket knows a random proof. The member sees only its digest and registers
// it with Joug. Only Joug can assign a room and a role, including on renewal.
export function createRelay({ authority, origins, renewMs = 3000 }) {
  const app = new URL(authority)
  if (app.protocol !== 'https:' && app.hostname !== '127.0.0.1') throw Error('HTTPS required')
  const server = createServer((req, res) => {
    res.writeHead(req.url === '/health' ? 204 : 404).end()
  })
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 65536, perMessageDeflate: false })
  const rooms = new Map()
  server.on('upgrade', (req, socket, head) => {
    if (req.url !== '/live' || !origins.includes(req.headers.origin) || sockets.clients.size >= 128) {
      return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
    }
    sockets.handleUpgrade(req, socket, head, ws => sockets.emit('connection', ws))
  })
  sockets.on('connection', ws => {
    const proof = randomBytes(32).toString('hex')
    const challenge = createHash('sha256').update(proof).digest('hex')
    let grant, room, timer, checking = false, windowStart = 0, bytes = 0, frames = 0
    const close = () => ws.terminate()
    ws.on('error', close)
    const deadline = setTimeout(close, 12000)
    ws.send(JSON.stringify({ challenge }))
    function demand() {
      if (room.host?.readyState === WebSocket.OPEN) room.host.send(JSON.stringify({ viewers: room.viewers.size }))
    }
    async function check() {
      if (checking || ws.readyState !== WebSocket.OPEN) return
      checking = true
      try {
        const response = await fetch(app, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ proof }), redirect: 'error', signal: AbortSignal.timeout(5500)
        })
        if (!response.ok) return close()
        const next = await response.json()
        if (ws.readyState !== WebSocket.OPEN) return
        if (!/^[a-f0-9-]{36}$/.test(next.room) || typeof next.host !== 'boolean') return close()
        if (grant) {
          if (next.room !== grant.room || next.host !== grant.host) return close()
        } else {
          grant = next
          clearTimeout(deadline)
          room = rooms.get(grant.room) || { host: null, viewers: new Set() }
          if (grant.host) {
            if (room.host) return close()
            room.host = ws
          } else {
            if (room.viewers.size >= 32) return close()
            room.viewers.add(ws)
          }
          rooms.set(grant.room, room)
          ws.send(JSON.stringify({ ready: true }))
          demand()
        }
        ws.ping()
        timer = setTimeout(check, renewMs)
      } catch { close() } finally { checking = false }
    }
    ws.on('message', (data, binary) => {
      if (!grant) {
        if (checking || binary || data.toString() !== 'ready') return close()
        return void check()
      }
      if (!grant.host || !binary || data.length < 4) return close()
      // The private channels carry motion JPEG and optional 16 kHz mono
      // speech in 64 ms packets. Neither format is persisted by the relay.
      const audio = data.length === 2052 && data.readUInt32BE(0) === 0x4a50434d
      const jpeg = data.readUInt16BE() === 0xffd8 && data.readUInt16BE(data.length - 2) === 0xffd9
      if (!audio && !jpeg) return close()
      const now = Date.now()
      if (now - windowStart >= 1000) { windowStart = now; bytes = 0; frames = 0 }
      bytes += data.length
      if (++frames > 42 || bytes > 640000) return close()
      // Drop stale frames on slow connections. Nothing is written or replayed.
      for (const viewer of room.viewers) {
        if (viewer.readyState === WebSocket.OPEN && viewer.bufferedAmount < 65536) viewer.send(data)
      }
    })
    ws.on('close', () => {
      clearTimeout(deadline)
      clearTimeout(timer)
      if (!room) return
      if (room.host === ws) {
        room.host = null
        for (const viewer of room.viewers) viewer.terminate()
      } else if (room.viewers.delete(ws)) demand()
      if (!room.host && !room.viewers.size) rooms.delete(grant.room)
    })
  })
  return server
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { JOUG_AUTHORITY, JOUG_ORIGINS, PORT = '8080', BIND = '0.0.0.0' } = process.env
  createRelay({ authority: JOUG_AUTHORITY, origins: JOUG_ORIGINS.split(',') }).listen(Number(PORT), BIND)
}
