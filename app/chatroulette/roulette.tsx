'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Eye, Flag, LockKeyhole, Radio, Send, ShieldBan, Video, X } from 'lucide-react'
import { blockMember, reportMember, type MemberReportReason } from '@/actions/member-safety-actions'
import { useAuth } from '@/contexts/auth-context'
import { displayMemberName } from '@/lib/display-member-name'
import { adjacentRoom, swipeStep, type LiveLobby, type LiveRoom, type LiveMember, type LiveState } from '@/lib/chatroulette'
import { connectLive, liveRequest, stopCamera, type LiveSession } from './video'
import s from './roulette.module.css'

type Lobby = LiveLobby & {relay: string}
type Mode = 'gate' | 'browse' | 'preview' | 'broadcast' | 'paused'
const rules = '18 ans révolus. Aucun mineur à l’écran, aucune prestation payante, demande de cadeau ou de contrepartie. Respectez le consentement de chacun. Captures et enregistrements interdits.'

function Camera({stream, preview}: {stream: MediaStream | null, preview?: boolean}) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const video = ref.current
    if (!video || !stream) return
    video.srcObject = stream
    return () => { video.srcObject = null }
  }, [stream])
  return <video ref={ref} muted playsInline autoPlay aria-label={preview ? 'Aperçu privé' : 'Votre direct'} className={s.camera} />
}

function Safety({member, done}: {member: LiveMember, done: (notice: string) => void}) {
  const [reason, setReason] = useState<MemberReportReason>('inappropriate_content')
  const [details, setDetails] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(block: boolean) {
    setBusy(true)
    try {
      if (block) await blockMember(member.id)
      else await reportMember({targetUserId: member.id, reason, details: '[Chatroulette] ' + details.trim()})
      done(block ? 'Membre bloqué.' : 'Signalement transmis à la modération Joug.')
    } catch { setError('Action impossible pour le moment. Réessayez.') } finally { setBusy(false) }
  }
  return <div className={s.dialog} role='region' aria-label='Sécurité'>
    <h2>{displayMemberName(member.name)}</h2>
    <p>Le blocage coupe aussi vos matchs avec ce membre.</p>
    <button className={s.danger} disabled={busy} onClick={() => submit(true)}><ShieldBan size={17}/> Bloquer ce membre</button>
    <label>Motif du signalement
      <select value={reason} onChange={e => setReason(e.target.value as MemberReportReason)}>
        <option value='inappropriate_content'>Contenu inapproprié</option>
        <option value='underage_concern'>Doute sur la majorité</option>
        <option value='paid_sexual_solicitation'>Prestation rémunérée ou contre avantage</option>
        <option value='harassment'>Harcèlement</option>
        <option value='fake_profile'>Faux profil</option>
        <option value='other'>Autre</option>
      </select>
    </label>
    <label>Décrivez les faits en 20 caractères minimum, sans coordonnées.
      <textarea maxLength={970} value={details} onChange={e => setDetails(e.target.value)} />
    </label>
    <button className={s.primary} disabled={busy || details.trim().length < 20} onClick={() => submit(false)}>Envoyer le signalement</button>
    <button className={s.quiet} disabled={busy} onClick={() => done('')}>Annuler</button>
    {error && <p role='alert'>{error}</p>}
  </div>
}

function Room({relay, target, stream, end, protect, move, total}: {
  relay: string, target: LiveRoom | null, stream: MediaStream | null,
  end: (notice: string) => void, protect: (m: LiveMember) => void, move: (step: 1 | -1) => void, total: number
}) {
  const {user} = useAuth()
  const [state, setState] = useState<LiveState>({messages: [], viewers: [], count: 0})
  const [session, setSession] = useState<LiveSession>()
  const [frame, setFrame] = useState(false)
  const [revealed, setRevealed] = useState(false)
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const start = useRef<{x:number,y:number} | null>(null)
  const screen = useRef<HTMLCanvasElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const host = !target
  const last = state.messages.at(-1)?.id
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }, [last])
  useEffect(() => {
    window.scrollTo(0, 0)
    const disconnect = connectLive({
      relay, target, camera: stage.current?.querySelector('video') || null, screen: screen.current,
      onReady: setSession, onFrame: () => setFrame(true), onState: setState, onEnd: end
    })
    return disconnect
  }, [relay, target, end])
  async function send() {
    if (!session || pending || !text.trim()) return
    setPending(true)
    setError('')
    try {
      await liveRequest('send', {...session, body: text})
      setText('')
    } catch (e) { setError(e instanceof Error ? e.message : 'Envoi impossible.') } finally { setPending(false) }
  }
  return <div className={s.room}>
    <div>
      <div className={s.stage} data-member-photo ref={stage}
        onTouchStart={e => { start.current = e.touches.length === 1 ? { x:e.touches[0].clientX, y:e.touches[0].clientY } : null }}
        onTouchCancel={() => { start.current = null }}
        onTouchEnd={e => {
          if (!start.current || host || total < 2) return
          const touch = e.changedTouches[0]
          const step = swipeStep(touch.clientX - start.current.x, touch.clientY - start.current.y)
          start.current = null
          if (step) move(step)
        }}>
        {host ? <Camera stream={stream} /> :
          <canvas ref={screen} className={revealed ? '' : s.blur} aria-label={'Direct de ' + target.name} />}
        <div className={s.top}>
          <div className={s.badge}><i /> {session && (host || frame) ? 'Direct' : 'Connexion…'}</div>
          <strong>{host ? 'Vous' : displayMemberName(target.name)}</strong>
          <div className={s.badge}><Eye size={14} /> {state.count}</div>
        </div>
        {!host && frame && !revealed && <button className={s.reveal} onClick={() => setRevealed(true)}><Eye size={18} /> Afficher le direct</button>}
        {!host && total > 1 && <>
          <button className={s.prev} aria-label='Direct précédent' onClick={() => move(-1)}><ChevronLeft /></button>
          <button className={s.next} aria-label='Direct suivant' onClick={() => move(1)}><ChevronRight /></button>
        </>}
        <div className={s.bottom}>
          {!host && <button onClick={() => protect({id:target.host,name:target.name})}><Flag size={16}/> Signaler ou bloquer</button>}
          <button className={s.danger} onClick={() => end('')}><X size={17}/>{host ? 'Arrêter le direct' : 'Quitter'}</button>
        </div>
      </div>
      <p className={s.hint}>{host ? 'Vous diffusez sans micro. Votre vidéo est visible par les membres du salon.' :
        total > 1 ? 'Glissez à gauche ou à droite pour changer de direct.' : 'Un seul direct pour le moment. Votre caméra reste éteinte.'}</p>
    </div>
    <aside className={s.chat}>
      <h2>Dans le salon</h2>
      <p>Les messages sont visibles par tous les participants pendant cinq minutes au maximum.</p>
      {host && state.viewers.length > 0 && <details>
        <summary>Spectateurs · {state.count}</summary>
        {state.viewers.map(m => <button key={m.id} onClick={() => protect(m)}>{displayMemberName(m.name)} <Flag size={14}/></button>)}
      </details>}
      <div className={s.messages} ref={list} role='log' aria-label='Messages du direct'>
        {state.messages.length === 0 && <p>Un petit bonsoir pour commencer ?</p>}
        {state.messages.map(m => <div key={m.id}>
          {m.author === user?.id ? <b>Vous</b> :
            <button title='Signaler ou bloquer' onClick={() => protect({id:m.author,name:m.name})}>{displayMemberName(m.name)} <Flag size={12}/></button>}
          <span>{m.body}</span>
        </div>)}
      </div>
      {error && <p role='alert'>{error}</p>}
      <form onSubmit={e => { e.preventDefault(); void send() }}>
        <input aria-label='Message au salon' placeholder='Votre message…' maxLength={400} value={text} disabled={!session || pending} onChange={e => setText(e.target.value)}/>
        <button className={s.primary} aria-label='Envoyer' disabled={!session || pending || !text.trim()}><Send size={18}/></button>
      </form>
    </aside>
  </div>
}

export function Chatroulette() {
  const [mode, setMode] = useState<Mode>('gate')
  const [lobby, setLobby] = useState<Lobby>()
  const [target, setTarget] = useState<LiveRoom | null>(null)
  const [notice, setNotice] = useState('')
  const [problem, setProblem] = useState('')
  const [safety, setSafety] = useState<LiveMember | null>(null)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const camera = useRef<MediaStream | null>(null)
  const generation = useRef(0)
  const rooms = lobby?.rooms || []
  const closeCamera = useCallback(() => {
    generation.current++
    stopCamera(camera.current)
    camera.current = null
    setStream(null)
  }, [])
  const end = useCallback((message: string) => {
    closeCamera()
    setMode('paused')
    setTarget(null)
    setNotice(message)
  }, [closeCamera])
  useEffect(() => {
    const hide = () => { if (document.hidden) end('Direct quitté. Votre caméra est éteinte.') }
    const exit = () => end('')
    window.addEventListener('pagehide', exit)
    document.addEventListener('visibilitychange', hide)
    return () => {
      window.removeEventListener('pagehide', exit)
      document.removeEventListener('visibilitychange', hide)
      generation.current++
      stopCamera(camera.current)
    }
  }, [end])
  useEffect(() => {
    let dead = false, timer = 0
    async function refresh() {
      if (dead) return
      try {
        if (!document.hidden) {
          const next = await liveRequest<Lobby>('list')
          if (dead) return
          setLobby(next)
          setProblem('')
          if (mode === 'browse') setTarget(prev => next.rooms.find(room => room.id === prev?.id) ? prev : next.rooms[0] || null)
        }
      } catch (e) {
        if (dead) return
        setLobby(undefined)
        setProblem(e instanceof Error && e.message.startsWith('Un compte actif') ? e.message : 'Les directs sont momentanément indisponibles. Nouvelle tentative automatique.')
        if (mode !== 'gate') end('')
      }
      if (!dead) timer = window.setTimeout(refresh, 6000)
    }
    void refresh()
    return () => { dead = true; window.clearTimeout(timer) }
  }, [mode, end])
  function move(step: 1 | -1) {
    if (rooms.length > 1) setTarget(prev => adjacentRoom(rooms, prev?.id, step))
  }
  async function preview() {
    const attempt = ++generation.current
    setMode('preview')
    setTarget(null)
    setNotice('')
    try {
      const media = await navigator.mediaDevices.getUserMedia({video: {facingMode: 'user', width:{ideal:640}, height:{ideal:480}}, audio:false})
      if (attempt !== generation.current || document.hidden) { stopCamera(media); return }
      camera.current = media
      media.getVideoTracks()[0].onended = () => end('La caméra a été déconnectée.')
      setStream(media)
    } catch { if (attempt === generation.current) end('Caméra indisponible. Autorisez-la dans votre navigateur pour diffuser.') }
  }
  const inRoom = mode === 'broadcast' || (mode === 'browse' && target)
  return <div className={s.page}>
    <header className={s.heading}>
      <div><p><Radio size={15}/> Le cercle en direct</p><h1>Chatroulette</h1></div>
      <Link href='/discover' onClick={() => end('')} className={s.back}><X size={17}/> Fermer</Link>
    </header>
    {notice && <p className={s.notice} role='status'>{notice}</p>}
    {problem && <p className={s.notice} role='alert'>{problem} <Link href='/profile'>Mon profil</Link></p>}
    {safety ? <Safety member={safety} done={message => {setSafety(null); end(message)}} /> :
      !lobby ? !problem && <p role='status'>Recherche des directs…</p> :
      inRoom ? <Room key={target?.id || 'broadcast'} target={target} relay={lobby.relay} stream={stream} end={end}
        protect={m => {end(''); setSafety(m)}} move={move} total={rooms.length} /> :
      mode === 'preview' ? <div className={s.room}>
        <div className={s.stage}><Camera preview stream={stream}/><div className={s.top}><span className={s.badge}><LockKeyhole size={14}/> Aperçu privé</span></div></div>
        <div className={s.panel}>
          <h2>Prêt à vous montrer ?</h2>
          <p>Seul vous voyez cet aperçu. En lançant le direct, vous ouvrez votre caméra aux membres du salon. Votre micro reste coupé.</p>
          <p>{rules}</p>
          <button className={s.primary} disabled={!stream || !lobby.canBroadcast} onClick={() => setMode('broadcast')}><Radio size={18}/> Lancer mon direct</button>
          <button className={s.quiet} onClick={() => end('')}>Annuler et couper la caméra</button>
        </div>
      </div> : <div className={s.lobby}>
        <div className={s.welcome}>
          <div className={s.emblem}><Video size={38} strokeWidth={1.4}/></div>
          <h2>{rooms.length === 0 ? 'Aucun direct pour le moment' : rooms.length === 1 ? 'Un membre en direct' : rooms.length + ' membres en direct'}</h2>
          <p>{rooms.length === 0 ? 'La liste se met à jour ici dès qu’un membre lance sa caméra.' : 'Regardez, écrivez dans le salon, puis glissez à gauche ou à droite pour changer de direct.'}</p>
          {rooms.length > 0 && <strong className={s.reminder}>18+ · Aucun mineur ni service payant · Pas de capture</strong>}
          {rooms.length > 0 && <button className={s.primary} onClick={() => {setTarget(rooms[0]);setNotice('');setMode('browse')}}>Entrer dans les directs <ChevronRight size={19}/></button>}
          {lobby.canBroadcast ? <button className={rooms.length ? s.quiet : s.primary} onClick={() => void preview()}><Video size={18}/> Préparer mon direct</button> :
            <Link className={s.quiet} href='/profile#photo-verification'>Faire vérifier ma photo pour diffuser</Link>}
        </div>
        <div className={s.panel}>
          <div className={s.age}>18+</div>
          <h2>Entre adultes uniquement</h2>
          <p>{rules}</p>
          <p>En entrant, vous confirmez votre majorité et acceptez ces règles. Vous pouvez regarder et écrire sans allumer votre caméra.</p>
          <p>Joug ne conserve pas la vidéo. Un tiers peut toutefois filmer son écran. Utilisez le drapeau pour signaler ou bloquer.</p>
          <div className={s.links}><Link href='/terms#directs'>Règles du direct</Link><Link href='/privacy#directs'>Confidentialité</Link></div>
        </div>
      </div>}
  </div>
}
