'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Eye, Flag, LockKeyhole, Radio, Send, ShieldBan, Video, VideoOff, Mic, MicOff, X, SkipForward, Square, MessageCircle, UserRound } from 'lucide-react'
import { blockMember, reportMember, type MemberReportReason } from '@/actions/member-safety-actions'
import { useAuth } from '@/contexts/auth-context'
import { displayMemberName } from '@/lib/display-member-name'
import { swipeStep, type Lobby, type Encounter, type LiveMember } from '@/lib/chatroulette'
import { linkPartner, liveRequest, stopCamera, openVoice } from './video'
import s from './roulette.module.css'

const rules = '18 ans révolus. Aucun mineur à l’écran, aucune prestation payante, demande de cadeau ou de contrepartie. Respectez le consentement de chacun. Captures et enregistrements interdits.'

function Camera({stream, preview}: {stream: MediaStream | null, preview?: boolean}) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const video = ref.current
    if (!video || !stream) return
    video.srcObject = stream
    return () => { video.srcObject = null }
  }, [stream])
  return <video ref={ref} muted playsInline autoPlay aria-label={preview ? 'Aperçu privé' : 'Votre caméra'} className={s.camera} />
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

function Chat({encounter,active,voice}: {encounter:Encounter | null,active:boolean,voice:boolean}) {
  const {user} = useAuth()
  const [text,setText] = useState('')
  const [pending,setPending] = useState(false)
  const [error,setError] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const lastTyped = useRef(0)
  const last = encounter?.messages.at(-1)?.id
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }, [last])
  const destination = {seat:encounter?.seat,pair:encounter?.pair}
  async function send() {
    if (!active || pending || !text.trim()) return
    setPending(true)
    setError('')
    try {
      await liveRequest('send',{...destination,body:text})
      setText('')
    } catch (e) {setError(e instanceof Error ? e.message : 'Envoi impossible.')} finally {setPending(false)}
  }
  return <section className={s.chat}>
    <div className={s.chatTitle}><MessageCircle size={20}/><h2>Chat privé</h2><LockKeyhole size={15}/></div>
    <div className={s.messages} ref={list} role='log' aria-label='Messages privés'>
      {!last && <div className={s.emptyChat}>
        <MessageCircle strokeWidth={1.2} size={34} />
        <strong>{active ? 'À vous de faire le premier pas' : 'Une rencontre, une conversation'}</strong>
        <p>{active ? (voice && encounter?.camera ? 'Écrivez un mot ou activez votre micro.' : 'Écrivez un premier message à votre partenaire.') : 'Le chat s’ouvre quand vous avez tous les deux accepté. Il s’efface au changement de partenaire.'}</p>
      </div>}
      {encounter?.messages.map(m => <div key={m.id} className={m.author===user?.id ? s.mine : s.theirs}>
        <b>{m.author===user?.id ? 'Vous' : displayMemberName(m.name)}</b>
        <span>{m.body}</span>
      </div>)}
    </div>
    <div className={s.typing} role='status'>{error || (active && encounter?.partner?.typing ? 'En train d’écrire…' : '')}</div>
    <form onSubmit={event => {event.preventDefault();void send()}}>
      <input placeholder='Votre message…' aria-label='Message privé' maxLength={400} value={text} readOnly={pending}
        disabled={!active} onChange={event => {
          setText(event.target.value)
          if (Date.now()-lastTyped.current > 2400) {
            lastTyped.current=Date.now()
            void liveRequest('typing',destination).catch(() => {})
          }
        }} />
      <button className={s.primary} aria-label='Envoyer' disabled={!active || pending || !text.trim()}><Send size={18}/></button>
    </form>
  </section>
}

export function Chatroulette() {
  const [lobby,setLobby] = useState<Lobby>()
  const [encounter,setEncounter] = useState<Encounter | null>(null)
  const [stream,setStream] = useState<MediaStream | null>(null)
  const [frame,setFrame] = useState(false)
  const [clear,setClear] = useState(false)
  const [micro,setMicro] = useState(false)
  const [asking,setAsking] = useState(false)
  const [busy,setBusy] = useState(false)
  const [notice,setNotice] = useState('')
  const [safety,setSafety] = useState<LiveMember | null>(null)
  const [acceptedRules,setAcceptedRules] = useState(false)
  const camera = useRef<MediaStream | null>(null)
  const self = useRef<HTMLDivElement>(null)
  const screen = useRef<HTMLCanvasElement>(null)
  const audio = useRef<AudioContext | null>(null)
  const connection = useRef<ReturnType<typeof linkPartner> | null>(null)
  const seatRef = useRef<string | null>(null)
  const generation = useRef(0)
  const touch = useRef<{x:number,y:number} | null>(null)
  const pair = encounter?.pair
  const seat = encounter?.seat
  const peer = encounter?.partner
  const live = Boolean(pair && peer?.accepted && encounter?.accepted)
  const [unavailable,setUnavailable] = useState(false)
  useEffect(()=>{setUnavailable(false)},[pair])
  const partnerName = displayMemberName(peer?.name)
  const clearMedia = useCallback(() => {
    connection.current?.stop()
    connection.current=null
    setMicro(false)
    setFrame(false)
    setClear(false)
  },[])
  const stop = useCallback((message='') => {
    generation.current++
    clearMedia()
    const previous = seatRef.current
    seatRef.current = null
    if (previous) void liveRequest('leave',{seat:previous},true).catch(()=>{})
    stopCamera(camera.current)
    camera.current=null
    setStream(null)
    void audio.current?.close().catch(()=>{})
    audio.current=null
    setEncounter(null)
    setNotice(message)
    setBusy(false)
    setAsking(false)
  },[clearMedia])
  useEffect(() => {
    function hide(){if (document.hidden && (seatRef.current || camera.current)) stop('Échange arrêté. Caméra et micro coupés.')}
    const exit = () => stop()
    document.addEventListener('visibilitychange',hide)
    window.addEventListener('pagehide',exit)
    return () => {
      document.removeEventListener('visibilitychange',hide)
      window.removeEventListener('pagehide',exit)
      stop()
    }
  },[stop])

  useEffect(() => {
    let dead=false, timer=0
    async function refresh() {
      const current = generation.current
      try {
        if (seat && busy) return
        if (seat) {
          const value = await liveRequest<Encounter|null>('pulse',{seat})
          if (dead || current!==generation.current) return
          if (!value) {
            setLobby(undefined)
            return stop('Session terminée. Caméra et micro coupés.')
          }
          setEncounter(value)
        } else if (!document.hidden) {
          const info = await liveRequest<Lobby>('list')
          if (dead || current!==generation.current) return
          setLobby(info)
          if (!info.canParticipate) {
            setAcceptedRules(false)
            if (camera.current || busy) stop()
          }
        }
      } catch {
        if (dead || current!==generation.current) return
        if (seat) return stop('Connexion interrompue. Caméra et micro coupés.')
        setLobby(undefined)
        if (camera.current || busy) stop()
        setNotice('Vérifiez votre connexion, votre adresse e-mail et votre majorité déclarée.')
      }
      if (!dead) timer = window.setTimeout(refresh,seat ? 1500 : 8000)
    }
    void refresh()
    return () => { dead=true;window.clearTimeout(timer) }
  },[seat,stop,busy])

  useEffect(() => {
    clearMedia()
    if (!live || !pair || !seat || !lobby) return
    const media = linkPartner({pair,seat,relay:lobby.relay,
      camera:stream ? self.current?.querySelector('video') || null : null,
      screen:peer?.camera ? screen.current : null, audio:audio.current,
      onFrame:()=>{
        setFrame(true)
        void liveRequest('frame',{seat,pair}).catch(()=>{})
      },
      onError:()=>{connection.current=null;setMicro(false);setFrame(false);setUnavailable(true)}
    })
    connection.current=media
    return () => media.stop()
  },[pair,seat,live,lobby,stream,peer?.camera,clearMedia])

  async function preview() {
    if (busy || seat || !lobby?.canParticipate) return
    if (camera.current) {stopCamera(camera.current);camera.current=null;setStream(null);return}
    const request = ++generation.current
    setBusy(true)
    setNotice('')
    try {
      const media=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:640},height:{ideal:480}},audio:false})
      if (request!==generation.current || document.hidden) {stopCamera(media);return}
      camera.current=media
      media.getVideoTracks()[0].onended=()=>stop('La caméra a été déconnectée.')
      setStream(media)
    } catch {setNotice('Caméra indisponible. Vous pouvez participer par écrit.')}
    finally {if (request===generation.current) setBusy(false)}
  }
  async function move(action:'start'|'accept'|'next') {
    if (busy || !lobby?.canParticipate || !acceptedRules || (action!=='start' && !pair)) return
    if (action==='accept' && lobby.voice && (peer?.camera || stream) && !audio.current) audio.current=openVoice()
    if (action==='next') {
      clearMedia()
      setEncounter(value=>value && {...value,pair:null,partner:null,accepted:false,messages:[]})
    }
    const current=++generation.current
    setNotice('')
    setBusy(true)
    try {
      const data = action==='start' ? {rules:true,camera:Boolean(stream)} : {seat,pair}
      const value=await liveRequest<Encounter|null>(action,data)
      if (current!==generation.current) {
        if (action==='start' && value) void liveRequest('leave',{seat:value.seat},true).catch(()=>{})
        return
      }
      if (!value) return stop('Votre session a expiré.')
      if (action==='start' || action==='next') window.scrollTo({top:0,behavior:'instant'})
      seatRef.current=value.seat
      setEncounter(value)
    } catch(e) {if (current===generation.current) stop(e instanceof Error ? e.message : 'Connexion impossible.')}
    finally {if (current===generation.current) setBusy(false)}
  }
  async function toggleMic() {
    const link=connection.current
    if (!link || asking) return
    if (micro) {link.mute();setMicro(false);return}
    setAsking(true)
    try {await link.unmute(); if (link===connection.current) setMicro(true)}
    catch {setNotice('Micro indisponible. Vérifiez l’autorisation du navigateur.')}
    finally {setAsking(false)}
  }
  useEffect(() => {
    function key(e:KeyboardEvent) {
      if (e.key==='F8' && (seat || stream)) {e.preventDefault(); stop()}
      if (e.key==='F9' && pair) {e.preventDefault();void move('next')}
    }
    window.addEventListener('keydown',key)
    return () => window.removeEventListener('keydown',key)
  })
  const heading = <header className={s.heading}>
    <div><p><Radio size={15}/> Le cercle · en tête-à-tête</p><h1>Chatroulette</h1></div>
    <Link href='/discover' onClick={() => stop()} className={s.back}><X size={16}/> Fermer</Link>
  </header>
  if (!safety && lobby && !lobby.canParticipate) return <div className={s.page}>
    {heading}
    <section className={s.gate} aria-labelledby="roulette-gate">
      <div className={s.age}><LockKeyhole size={21} aria-hidden /></div>
      <h2 id="roulette-gate">Vérification photo requise</h2>
      <p>Pour chercher un partenaire, même par écrit, votre profil doit être visible et votre photo vérifiée. Cette règle s’applique aussi aux administrateurs et aux modérateurs.</p>
      <p>La photo de vérification reste privée. Une fois votre profil vérifié, vous pourrez choisir de participer avec ou sans caméra.</p>
      <Link className={s.primary} href='/profile#photo-verification'>Faire vérifier ma photo <ChevronRight size={17}/></Link>
      <div className={s.links}><Link href='/terms#directs'>Règles</Link><Link href='/privacy#directs'>Confidentialité</Link></div>
    </section>
  </div>
  return <div className={s.page}>
    {heading}
    <div className={s.controls}>
      <button className={s.primary} disabled={!pair || busy} onClick={()=>move('next')}><SkipForward size={17}/> Suivant <kbd>F9</kbd></button>
      <button className={s.danger} disabled={!seat && !stream && !busy} onClick={()=>stop('Échange arrêté. Caméra et micro coupés.')}><Square size={14}/> Arrêter <kbd>F8</kbd></button>
      <button className={s.quiet} disabled={!peer} onClick={()=>{if(peer){stop();setSafety(peer)}}}><Flag size={16}/> Signaler<span> ou bloquer</span></button>
      <span className={s.status}><i/> {live ? 'À deux' : pair ? 'Partenaire trouvé' : seat ? 'Recherche en cours' : lobby ? lobby.available+' en attente · '+lobby.cameras+' en vidéo' : 'Connexion…'}</span>
    </div>
    {live && unavailable && <p role='status' className={s.notice}>Vidéo interrompue. Vous pouvez continuer par écrit ou changer de partenaire.</p>}
    {notice && <p role='status' className={s.notice}>{notice}</p>}
    {safety ? <Safety member={safety} done={msg=>{setSafety(null);setNotice(msg)}}/> :
    <div className={s.duo}>
      <div className={s.cameras}>
        <div className={s.stage} data-member-photo
          onTouchStart={e=>{touch.current=e.touches.length===1 ? {x:e.touches[0].clientX,y:e.touches[0].clientY}:null}}
          onTouchCancel={()=>{touch.current=null}}
          onTouchEnd={e=>{
            if (!touch.current) return
            const t=e.changedTouches[0]
            if (pair && swipeStep(t.clientX-touch.current.x,t.clientY-touch.current.y)) void move('next')
            touch.current=null
          }}>
          {live && peer?.camera && <canvas key={pair} ref={screen} className={clear?'':s.blur} aria-label={'Vidéo de '+partnerName}/>}
          <div className={s.top}><span className={s.badge}><i/>{peer ? partnerName : 'Votre partenaire'}</span></div>
          {(!frame || !live) && <div className={s.center}>
            <UserRound size={32} strokeWidth={1.4}/>
            <strong>{!seat ? 'Qui allez-vous rencontrer ?' : !pair ? 'Recherche d’un partenaire…' :
              live ? unavailable ? 'Vidéo interrompue' : peer?.camera ? 'Connexion vidéo…' : 'Votre partenaire participe par écrit' :
              encounter?.accepted ? 'En attente de son accord…' : partnerName}</strong>
            {pair && !live && <p>{peer?.camera ? 'Avec caméra' : 'Par écrit'} · {peer?.accepted ? 'A accepté' : 'Accord mutuel requis'}</p>}
            {seat && !pair && <p>Gardez cet écran ouvert. Personne ne vous voit pendant l’attente.</p>}
            {pair && !encounter?.accepted && <button className={s.primary} disabled={busy} onClick={()=>move('accept')}>Accepter l’échange</button>}
          </div>}
          {live && frame && !clear && <button className={s.reveal} onClick={()=>setClear(true)}><Eye size={16}/> Afficher la vidéo</button>}
          {pair && <>
            <button className={s.prev} aria-label='Changer à gauche' disabled={busy} onClick={()=>move('next')}><ChevronLeft/></button>
            <button className={s.next} aria-label='Changer à droite' disabled={busy} onClick={()=>move('next')}><ChevronRight/></button>
          </>}
        </div>
        <div className={s.stage} ref={self} data-member-photo>
          {stream ? <Camera stream={stream} preview={!live}/> : <div className={s.center}><VideoOff size={28}/><strong>Caméra éteinte</strong></div>}
          <div className={s.top}><span className={s.badge}>Vous · {live && stream && !unavailable ? 'En vidéo' : stream ? 'Aperçu privé' : 'Par écrit'}</span></div>
          <div className={s.bottom}>
            {!seat && lobby?.canParticipate && <button disabled={busy} onClick={preview}><Video size={16}/>{stream?'Éteindre':'Préparer ma caméra'}</button>}
            {live && stream && !unavailable && lobby?.voice && <button disabled={asking} onClick={toggleMic}>{micro?<Mic size={16}/>:<MicOff size={16}/>}{micro?'Couper le micro':'Activer le micro'}</button>}
          </div>
        </div>
      </div>
      {!seat ? <div className={s.panel}>
        <div className={s.age}>18+</div>
        <h2>Une rencontre à deux</h2>
        <p>Discutez par écrit ou en vidéo après accord mutuel. La rencontre reste à deux. Glissez à gauche ou à droite pour passer à quelqu’un d’autre.</p>
        <p>{rules}</p>
        <p>La caméra est facultative. {lobby?.voice ? 'Le micro démarre coupé. Joug n’enregistre ni l’image ni le son.' : 'La vidéo est sans son pour le moment. Joug ne l’enregistre pas.'}</p>
        <label className={s.consent}><input type='checkbox' checked={acceptedRules} onChange={e=>setAcceptedRules(e.target.checked)}/> J’ai au moins 18 ans et j’accepte les règles de la Chatroulette.</label>
        <button className={s.primary} disabled={busy || !lobby?.canParticipate || !acceptedRules} onClick={()=>move('start')}>
          {stream ? 'Chercher avec ma caméra' : 'Chercher sans caméra'} <ChevronRight size={17}/>
        </button>
        <div className={s.links}><Link href='/terms#directs'>Règles</Link><Link href='/privacy#directs'>Confidentialité</Link></div>
      </div> : <Chat key={pair || 'waiting'} encounter={encounter} active={live} voice={Boolean(!unavailable && lobby?.voice)}/>}
    </div>}
  </div>
}
