import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import WebSocket from 'ws'
import { createRelay } from './relay.mjs'

test('Le relais contrôle l’origine, le rôle et la salle, puis coupe les droits retirés', {timeout: 10000}, async t => {
  const grants = new Map(), clients = []
  const api = createServer(async (req, res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    const grant = grants.get(createHash('sha256').update(JSON.parse(raw).proof).digest('hex'))
    res.writeHead(grant ? 200 : 403).end(JSON.stringify(grant || {}))
  })
  api.listen(0, '127.0.0.1')
  await once(api, 'listening')
  const origin = 'http://127.0.0.1:' + api.address().port
  const relay = createRelay({authority:origin, origins:[origin], renewMs:80})
  relay.listen(0, '127.0.0.1')
  await once(relay,'listening')
  t.after(() => {
    clients.forEach(s => s.terminate())
    api.closeAllConnections()
    api.close()
    relay.close()
  })
  const url = 'ws://127.0.0.1:' + relay.address().port + '/live'
  const bad = new WebSocket(url, {origin:'https://invalid.example'})
  assert.match((await once(bad,'error'))[0].message, /403/)
  const room = randomUUID()
  async function connect(host, id = room) {
    const socket = new WebSocket(url, {origin})
    clients.push(socket)
    const { challenge } = JSON.parse((await once(socket,'message'))[0])
    if (host !== null) grants.set(challenge, {room:id,host})
    socket.send('ready')
    if (host === null) return once(socket,'close')
    assert.ok(JSON.parse((await once(socket,'message'))[0]).ready)
    return {socket, challenge}
  }
  await connect(null)
  const host = await connect(true)
  const viewer = await connect(false)
  const other = await connect(false,randomUUID())
  const frame = Buffer.from([255,216,1,2,255,217])
  let leak = false
  other.socket.on('message', () => { leak = true })
  const received = once(viewer.socket,'message')
  host.socket.send(frame)
  assert.deepEqual((await received)[0], frame)
  const speech = Buffer.alloc(2052)
  speech.write('JPCM')
  speech.writeInt16LE(1120, 4)
  const heard = once(viewer.socket, 'message')
  host.socket.send(speech)
  assert.deepEqual((await heard)[0], speech)
  other.socket.send(frame)
  await once(other.socket,'close')
  assert.equal(leak,false)
  grants.delete(viewer.challenge)
  await once(viewer.socket,'close')
  const last = await connect(false)
  host.socket.close()
  await once(last.socket, 'close')
})
