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
// instead of building a delay. Speech is handled separately, only on request.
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

export function openVoice() {
  try {
    const audio = new AudioContext({sampleRate:16000})
    void audio.resume().catch(() => {})
    return audio
  } catch { return null }
}

export function linkPartner(input: {
  relay: string, seat: string, pair: string, camera: HTMLVideoElement | null,
  screen: HTMLCanvasElement | null, audio: AudioContext | null,
  onFrame: () => void, onError: () => void
}) {
  const {seat,pair}=input
  return connectMedia({...input, listen:true,
    bind:(challenge,publish)=>liveRequest<void>('bind',{seat,pair,publish,challenge})})
}

// Each product authorizes its own sockets. The media codec and transport
// are shared, never the chat, member roles or room identifiers.
export function connectMedia(input: {
  relay: string, camera: HTMLVideoElement | null, screen: HTMLCanvasElement | null,
  audio: AudioContext | null, listen:boolean, bind:(challenge:string,publish:boolean)=>Promise<void>,
  onFrame:()=>void, onError:()=>void, onReady?:()=>void, onMicEnded?:()=>void
}) {
  const {screen, camera, audio} = input
  let listening=input.listen
  let closed = false, drawing = false, first = true, playAt = 0
  let stopPublishing: (() => void) | undefined
  let mic: MediaStream | null = null
  let processor: AudioWorkletNode | undefined
  let outgoing: WebSocket | undefined
  const connections: WebSocket[] = []
  const sources = new Set<AudioBufferSourceNode>()
  function listen(enabled:boolean) {
    listening=enabled
    if (!enabled) {
      for (const source of sources) source.stop()
      sources.clear()
      playAt=0
    }
  }
  function mute() {
    processor?.disconnect()
    if (processor) processor.port.onmessage = null
    processor = undefined
    stopCamera(mic)
    mic = null
  }
  function stop() {
    if (closed) return
    closed = true
    mute()
    stopPublishing?.()
    for (const ws of connections) ws.close()
    for (const source of sources) source.stop()
    sources.clear()
    if (screen) screen.width = screen.width
    window.removeEventListener('pagehide',stop)
  }
  function fail() {
    if (closed) return
    stop()
    input.onError()
  }
  async function unmute() {
    if (!audio || !outgoing || closed) throw Error()
    await audio.resume()
    await audio.audioWorklet.addModule('/joug-voice.js')
    if (closed) return
    const media = await navigator.mediaDevices.getUserMedia({video:false,audio:{echoCancellation:true,noiseSuppression:true}})
    if (closed || document.hidden) {stopCamera(media);throw Error()}
    mic = media
    media.getAudioTracks()[0]?.addEventListener('ended',()=>{
      if (mic===media) {mute();input.onMicEnded?.()}
    },{once:true})
    try {
      const sender = new AudioWorkletNode(audio, 'joug-voice', {numberOfOutputs:0})
      processor = sender
      sender.port.onmessage = ({data}) => {
        if (closed || !mic || outgoing?.readyState !== WebSocket.OPEN || outgoing.bufferedAmount > 64000) return
        const packet = new Uint8Array(2052)
        packet.set([74,80,67,77])
        packet.set(new Uint8Array(data),4)
        outgoing.send(packet)
      }
      audio.createMediaStreamSource(media).connect(sender)
    } catch { mute(); throw Error() }
  }
  function play(packet: ArrayBuffer) {
    if (!listening || !audio || audio.state !== 'running' || playAt > audio.currentTime + 0.3) return
    const voice = audio.createBuffer(1,1024,16000)
    const samples = new Int16Array(packet,4)
    const data = voice.getChannelData(0)
    for (let i=0;i<samples.length;i++) data[i] = samples[i] / 32768
    const sound = audio.createBufferSource()
    sound.buffer = voice
    sound.connect(audio.destination)
    sound.onended = () => sources.delete(sound)
    sources.add(sound)
    playAt = Math.max(audio.currentTime + 0.025,playAt)
    sound.start(playAt)
    playAt += voice.duration
  }
  function connect(publishing:boolean) {
    const ws = new WebSocket(input.relay)
    connections.push(ws)
    ws.binaryType = 'arraybuffer'
    ws.onmessage = async ({data}) => {
      if (closed) return
      try {
        if (typeof data === 'string') {
          const message = JSON.parse(data)
          if (message.challenge) {
            await input.bind(message.challenge,publishing)
            if (!closed) ws.send('ready')
          } else if (message.ready === true) {
            input.onReady?.()
          } else if (publishing && camera && typeof message.viewers === 'number') {
            if (message.viewers > 0) stopPublishing ??= publish(camera,ws)
            else { stopPublishing?.(); stopPublishing = undefined }
          }
        } else if (screen && !publishing) {
          if (data.byteLength === 2052 && new DataView(data).getUint32(0) === 0x4a50434d) {
            play(data)
          } else if (!drawing) {
            drawing = true
            const bitmap = await createImageBitmap(new Blob([data],{type:'image/jpeg'}))
            if (!closed) {
              if (screen.width !== bitmap.width || screen.height !== bitmap.height) {
                screen.width = bitmap.width
                screen.height = bitmap.height
              }
              screen.getContext('2d')?.drawImage(bitmap,0,0)
              if (first) {first=false;input.onFrame()}
            }
            bitmap.close()
            drawing = false
          }
        }
      } catch { fail() }
    }
    ws.onerror = fail
    ws.onclose = fail
    return ws
  }
  window.addEventListener('pagehide',stop)
  if (camera) outgoing = connect(true)
  if (screen) connect(false)
  return {stop,mute,unmute,listen}
}
