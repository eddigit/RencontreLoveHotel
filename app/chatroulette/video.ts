import type { LiveRoom, LiveState } from '@/lib/chatroulette'

export async function liveRequest<T>(action: string, data: object = {}, keepalive = false): Promise<T> {
  const res = await fetch('/api/chatroulette', {
    method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
    headers: {'Content-Type': 'application/json'}, body: JSON.stringify({action, ...data}),
    signal: AbortSignal.timeout(9000), keepalive
  })
  const value = await res.json()
  if (!res.ok) throw new Error(value.error || 'Direct momentanément indisponible.')
  return value
}

export function stopCamera(stream: MediaStream | null) {
  stream?.getTracks().forEach(track => track.stop())
}

// Send live motion JPEG over the private relay. A slow connection skips frames
// instead of building a delay. There is no microphone, archive or playback URL.
function publish(camera: HTMLVideoElement, socket: WebSocket) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', {alpha: false})!
  let busy = false
  let quality = 0.72
  const timer = window.setInterval(() => {
    if (busy || socket.readyState !== WebSocket.OPEN || socket.bufferedAmount > 64000 ||
        !camera.videoWidth || !camera.videoHeight || camera.readyState < 2) return
    const ratio = Math.min(1, 640 / Math.max(camera.videoWidth, camera.videoHeight))
    const width = Math.round(camera.videoWidth * ratio)
    const height = Math.round(camera.videoHeight * ratio)
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    ctx.drawImage(camera, 0, 0, width, height)
    busy = true
    canvas.toBlob(frame => {
      busy = false
      if (!frame || socket.readyState !== WebSocket.OPEN) return
      if (frame.size > 39000) quality = Math.max(0.18, quality - 0.09)
      if (frame.size < 18000) quality = Math.min(0.75, quality + 0.02)
      if (frame.size < 48000) socket.send(frame)
    }, 'image/jpeg', quality)
  }, 85)
  return () => window.clearInterval(timer)
}

export type LiveSession = { room: string, viewer: string | null }

export function connectLive(input: {
  relay: string, target: LiveRoom | null, camera: HTMLVideoElement | null, screen: HTMLCanvasElement | null,
  onReady: (session: LiveSession) => void, onFrame: () => void, onState: (state: LiveState) => void,
  onEnd: (message: string) => void
}) {
  const socket = new WebSocket(input.relay)
  const {target, screen, camera} = input
  let session: LiveSession | undefined
  let closed = false, drawing = false, received = false
  let poll = 0, frameLimit = 0
  let stopPublishing: (() => void) | undefined
  const startup = window.setTimeout(() => fail('Le relais tarde à répondre. Réessayez.'), 14000)
  const leave = (s: LiveSession) => { void liveRequest('leave', s, true).catch(() => {}) }
  // Navigation can freeze the page before React runs effect cleanup. Send the
  // leave request while the document is still alive, even on a full reload.
  const hide = () => { if (document.hidden) stop() }
  window.addEventListener('pagehide', stop)
  document.addEventListener('visibilitychange', hide)
  function stop() {
    if (closed) return
    closed = true
    window.removeEventListener('pagehide', stop)
    document.removeEventListener('visibilitychange', hide)
    window.clearTimeout(startup)
    window.clearTimeout(poll)
    window.clearTimeout(frameLimit)
    stopPublishing?.()
    socket.close()
    if (screen) screen.width = screen.width
    if (session) leave(session)
  }
  function fail(message: string) {
    if (closed) return
    stop()
    input.onEnd(message)
  }
  async function pulse() {
    if (!session || closed) return
    try {
      const state = await liveRequest<LiveState>('pulse', session)
      if (closed) return
      input.onState(state)
      poll = window.setTimeout(pulse, 1800)
    } catch { fail('Le direct est terminé ou votre connexion a été interrompue.') }
  }
  function waitForFrame() {
    window.clearTimeout(frameLimit)
    frameLimit = window.setTimeout(() => fail('La vidéo ne répond plus. Choisissez un autre direct.'), 11000)
  }
  socket.onmessage = async event => {
    if (closed) return
    try {
      if (typeof event.data === 'string') {
        const data = JSON.parse(event.data)
        if (data.challenge) {
          const proof = {challenge: data.challenge, rules: true}
          session = target
            ? { room: target.id, viewer: (await liveRequest<{viewer: string}>('join', {...proof, room: target.id})).viewer }
            : { room: (await liveRequest<LiveRoom>('start', proof)).id, viewer: null }
          if (closed) return leave(session)
          socket.send('ready')
        } else if (data.ready && session) {
          window.clearTimeout(startup)
          input.onReady(session)
          if (target) waitForFrame()
          void pulse()
        } else if (camera && typeof data.viewers === 'number') {
          if (data.viewers > 0) stopPublishing ??= publish(camera, socket)
          else { stopPublishing?.(); stopPublishing = undefined }
        }
      } else if (target && screen && !drawing) {
        drawing = true
        const bitmap = await createImageBitmap(new Blob([event.data], {type:'image/jpeg'}))
        if (!closed) {
          if (screen.width !== bitmap.width || screen.height !== bitmap.height) {
            screen.width = bitmap.width
            screen.height = bitmap.height
          }
          screen.getContext('2d')?.drawImage(bitmap, 0, 0)
          if (!received) { received = true; input.onFrame() }
          waitForFrame()
        }
        bitmap.close()
        drawing = false
      }
    } catch (error) {
      fail(error instanceof Error && error.message.length < 140 ? error.message : 'Vidéo indisponible. Réessayez.')
    }
  }
  socket.onclose = () => fail('Ce direct a pris fin. Vous pouvez en choisir un autre.')
  socket.onerror = () => fail('Connexion au relais vidéo impossible. Réessayez.')
  return stop
}
