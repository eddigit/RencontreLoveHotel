'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Eye, EyeOff, Flag, LockKeyhole, Maximize2, Mic, MicOff, Minimize2, Radio, ShieldCheck, Square, SwitchCamera, UsersRound, Video, Volume2, VolumeX, X } from 'lucide-react'
import { connectMedia, openVoice, stopCamera } from '@/app/chatroulette/video'
import { displayMemberName } from '@/lib/display-member-name'
import type { Broadcast, Directory, LiveEvent, LiveState, Seat } from '@/lib/event-live'
import { describe, request, LiveRequestError } from './client'
import { Avatar, Cover, Heading } from './hub'
import { Discussion, type Panel } from './discussion'

type Props={
  initial:{kind:'host',event:LiveEvent}|{kind:'watch',live:Broadcast}
  directory:Directory
  back:(end?:{title:string,info:string,event?:string})=>void
}
const duration=(started:string)=>{
  const seconds=Math.max(0,Math.floor((Date.now()-Date.parse(started))/1000))
  return [Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
}
export function Studio({initial,directory,back}:Props){
  const host=initial.kind==='host'
  const live=initial.kind==='watch'?initial.live:null
  const [event,setEvent]=useState(initial.kind==='host'?initial.event:initial.live.event)
  const [consent,setConsent]=useState(false)
  const [camera,setCamera]=useState<'user'|'environment'|null>(null)
  const [micro,setMicro]=useState(false)
  const [asking,setAsking]=useState(false)
  const [listening,setListening]=useState(false)
  const [previewing,setPreviewing]=useState(false)
  const [connecting,setConnecting]=useState(false)
  const [closing,setClosing]=useState(false)
  const [frame,setFrame]=useState(false)
  const [state,setState]=useState<LiveState>()
  const [notice,setNotice]=useState('')
  const [wide,setWide]=useState(false)
  const [panel,setPanel]=useState<Panel>()
  const video=useRef<HTMLVideoElement>(null)
  const canvas=useRef<HTMLCanvasElement>(null)
  const audio=useRef<AudioContext|null>(null)
  const stream=useRef<MediaStream|null>(null)
  const seat=useRef<Seat|null>(null)
  const media=useRef<ReturnType<typeof connectMedia>|null>(null)
  const generation=useRef(0)
  const timer=useRef(0)
  const watchdog=useRef(0)
  const sequence=useRef(0)
  const stop=useCallback(()=>{
    generation.current++
    clearTimeout(timer.current)
    clearTimeout(watchdog.current)
    media.current?.stop();media.current=null
    stopCamera(stream.current);stream.current=null
    void audio.current?.close().catch(()=>{});audio.current=null
    const prev=seat.current
    seat.current=null
    return prev?request('leave',prev,true).then(()=>true,()=>false):Promise.resolve(true)
  },[])
  const finish=useCallback((info:string)=>{
    stop()
    back({title:event.title,info,event:host?event.id:undefined})
  },[stop,back,event,host])
  const latestFinish=useRef(finish)
  latestFinish.current=finish
  useEffect(()=>{
    function hide(){
      if(document.hidden&&(stream.current||seat.current))latestFinish.current('Vous avez quitté le direct. Caméra et micro coupés.')
    }
    function key(e:KeyboardEvent){
      if(e.key==='Escape'){setPanel(undefined);setWide(false)}
      if(e.key==='F8'&&seat.current){e.preventDefault();latestFinish.current('Vous avez arrêté le direct. Caméra et micro coupés.')}
    }
    document.addEventListener('visibilitychange',hide)
    window.addEventListener('pagehide',stop)
    window.addEventListener('keydown',key)
    return ()=>{
      document.removeEventListener('visibilitychange',hide)
      window.removeEventListener('pagehide',stop)
      window.removeEventListener('keydown',key)
      stop()
    }
  },[stop])

  async function preview(facing:'user'|'environment'){
    if(previewing)return
    const current=generation.current
    setPreviewing(true);setNotice('')
    let next:MediaStream|null=null
    try{
      next=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:facing},width:{ideal:960},height:{ideal:600}},audio:false})
      if(current!==generation.current||document.hidden||!video.current){stopCamera(next);return}
      const old=stream.current
      const track=next.getVideoTracks()[0]
      stream.current=next
      video.current.srcObject=next
      stopCamera(old)
      track.addEventListener('ended',()=>{
        if(stream.current===next)latestFinish.current('La caméra s’est arrêtée. La diffusion est coupée.')
      },{once:true})
      setCamera(track.getSettings().facingMode==='user'?'user':track.getSettings().facingMode==='environment'?'environment':facing)
      await video.current.play()
    }catch{
      stopCamera(next)
      if(current!==generation.current)return
      if(next&&stream.current===next){stream.current=null;setCamera(null);if(seat.current)return finish('Vidéo interrompue. Caméra et micro coupés.')}
      setNotice('Caméra indisponible. Vérifiez son autorisation ou essayez une autre caméra.')
    }finally{if(current===generation.current)setPreviewing(false)}
  }
  async function refresh(){
    const at=seat.current
    if(!at)return
    const seq=++sequence.current
    clearTimeout(timer.current)
    try{
      const data=await request<LiveState>('pulse',at)
      if(seat.current!==at||seq!==sequence.current)return
      if(!data.mic&&!host){media.current?.listen(false);setListening(false)}
      setState(data);setConnecting(false)
      timer.current=window.setTimeout(refresh,900)
    }catch(e){
      if(seat.current===at&&seq===sequence.current)finish(describe(e))
    }
  }
  async function microphone(enabled:boolean,initialSound=false){
    const link=media.current,at=seat.current
    if(!link||!at)return
    setAsking(true);setNotice('')
    try{
      if(enabled)await link.unmute()
      else link.mute()
      if(seat.current!==at)return
      await request('sound',{...at,mic:enabled})
      if(seat.current===at)setMicro(enabled)
    }catch{
      if(seat.current!==at)return
      link.mute();setMicro(false)
      setNotice('Micro coupé. Vérifiez son autorisation dans votre navigateur.')
      try{await request('sound',{...at,mic:false})}
      catch{if(seat.current===at)finish('Connexion interrompue. Caméra et micro coupés.');return}
    }finally{if(seat.current===at)setAsking(false)}
    if(seat.current===at&&!initialSound)void refresh()
  }
  async function start(){
    if(connecting||seat.current||host&&(!stream.current||!consent||!camera))return
    const current=generation.current
    setConnecting(true);setNotice('')
    if(directory.voice)audio.current=openVoice()
    try{
      const at=await request<Seat>(host?'start':'join',host?{event:event.id,consent:true}:{room:live!.room,consent:true})
      if(current!==generation.current||document.hidden){
        void request('leave',at,true).catch(()=>{})
        if(current===generation.current)finish('Vous avez quitté le direct.')
        return
      }
      seat.current=at
      watchdog.current=window.setTimeout(()=>{
        if(seat.current===at)finish('Connexion vidéo impossible. Réessayez dans quelques instants.')
      },15000)
      media.current=connectMedia({
        relay:directory.relay,camera:host?video.current:null,screen:host?null:canvas.current,
        audio:audio.current,listen:false,
        bind:challenge=>request('bind',{...at,challenge}),
        onFrame:()=>{clearTimeout(watchdog.current);setFrame(true)},
        onMicEnded:()=>{if(seat.current===at)void microphone(false)},
        onError:()=>{if(seat.current===at)finish(host?'Le relais a interrompu la diffusion. Caméra et micro coupés.':'L’hôte a mis fin au live ou la connexion a été interrompue.')},
        onReady:async()=>{
          if(seat.current!==at)return
          if(host){
            clearTimeout(watchdog.current)
            // Confirm the broadcaster socket before publishing the directory entry.
            try{await request('sound',{...at,mic:false})}
            catch{if(seat.current===at)finish('Diffusion indisponible. Caméra et micro coupés.');return}
            if(seat.current!==at)return
            if(micro)void microphone(true,true)
          }
          void refresh()
        }
      })
    }catch(e){
      if(current!==generation.current)return
      if(seat.current)return finish('Connexion au relais impossible. Caméra et micro coupés.')
      void audio.current?.close().catch(()=>{});audio.current=null
      setConnecting(false);setNotice(describe(e))
    }
  }
  async function listen(){
    if(listening){media.current?.listen(false);setListening(false);return}
    try{
      if(!audio.current)throw Error()
      await audio.current.resume()
      media.current?.listen(true);setListening(true);setNotice('')
    }catch{setNotice('Lecture audio indisponible sur cet appareil.')}
  }
  function exit(){
    if(host&&state){setPanel({kind:'end'});return}
    stop();back()
  }
  async function ended(){
    setClosing(true)
    const confirmed=await stop()
    back({title:event.title,event:event.id,info:confirmed?
      'Caméra et micro coupés. La discussion est fermée et aucun replay n’est disponible.':
      'Caméra et micro coupés. La fermeture du salon n’a pas été confirmée. L’accès expire automatiquement après vingt secondes.'})
  }
  if(closing)return <div role="status" className="jl-end">Fermeture de la discussion…</div>
  const title=host&&!state?'Préparer le live':event.title
  const switching=<button aria-label="Retourner la caméra" className={'jl-btn icon '+(state?'':'trans')} disabled={previewing||connecting}
    onClick={()=>preview(camera==='user'?'environment':'user')}><SwitchCamera/>{state&&<span className="jl-desk">Retourner</span>}</button>
  return <>
    <Heading hint={host?state?'Vous diffusez':'Votre événement':'Le cercle · live'} title={title}>
      <button className={'jl-btn '+(host&&state?'stop':'')} onClick={exit}>
        {host&&state?<><Square/>Terminer</>:<><X/>{state?'Quitter':'Annuler'}</>}
      </button>
    </Heading>
    {notice&&<p role="status" className="jl-notice">{notice}</p>}
    <div className={wide?'jl-theatre':'jl-cols'}>
      <div className="jl-left">
        <div className={'jl-stage '+(!host&&!state?'jl-blurred':'')} data-member-photo>
          {host?<video ref={video} autoPlay muted playsInline aria-label="Votre caméra" hidden={!camera} className={camera==='user'?'jl-mirror':''}/>:
            <canvas ref={canvas} hidden={!frame||!state} aria-label="Vidéo en direct"/>}
          {!state&&!host&&<Cover event={event}/>}
          <div className="jl-topline">
            {state?<><div className="jl-tags"><span className="jl-live">En direct</span><span className="jl-time">{duration(state.started)}</span></div>
              <span className="jl-tag"><Eye/>{state.viewers} <span className="jl-desk">spectateur{state.viewers===1?'':'s'}</span></span></>:
              host?<><span className="jl-tag"><LockKeyhole/>Aperçu privé</span><span className="jl-tag">{micro?<><Mic/>Son prévu</>:<><MicOff/>Micro coupé</>}</span></>:
              <><span className="jl-live">En direct</span><span className="jl-tag"><Eye/>{live!.viewers}</span></>}
          </div>
          {connecting?<div className="jl-gate" role="status">Connexion au relais…</div>:!state?
            host?!camera?<div className="jl-gate"><Video size={30}/><h2>Caméra éteinte</h2>
              <button className="jl-btn primary" disabled={previewing} onClick={()=>preview('environment')}>{previewing?'Ouverture…':'Préparer ma caméra'}</button></div>:null:
            <div className="jl-gate"><span className="jl-seal">18+</span><h2>Rejoindre le live ?</h2>
              <p>Votre caméra et votre micro resteront éteints. Les membres présents verront vos commentaires.</p>
              <button className="jl-btn primary" onClick={start}><Eye/>Afficher le live</button></div>:
            !host&&!frame?<div className="jl-gate" role="status">Réception de la vidéo…</div>:null}
          <div className="jl-bottom">
            {!state?host?<>{camera&&<><span className="jl-tag">{camera==='user'?'Caméra avant':'Caméra arrière'}</span>{switching}</>}</>:
              <div className="jl-ident"><Avatar name={live!.host.name}/>{displayMemberName(live!.host.name)}</div>:<>
              {host?<span className="jl-tag">{micro?<><Mic/>Son diffusé</>:<><MicOff/>Micro coupé</>}</span>:
                directory.voice&&state.mic?<button className="jl-btn trans" onClick={listen}>
                  {listening?<><Volume2/>Couper le son</>:<><VolumeX/>Activer le son</>}</button>:
                <span className="jl-tag"><MicOff/>Micro de l’hôte coupé</span>}
              <button aria-label={wide?'Afficher la discussion':'Agrandir la vidéo'} className="jl-btn trans icon" onClick={()=>setWide(!wide)}>{wide?<Minimize2/>:<Maximize2/>}</button></>}
          </div>
        </div>
        {state?host?<div className="jl-controls">
          {directory.voice?<button disabled={asking} className={'jl-btn '+(micro?'active':'primary')} onClick={()=>microphone(!micro)}>
            {micro?<><Mic/>Couper le micro</>:<><MicOff/>Activer le micro</>}</button>:<span className="jl-tag">Vidéo sans son</span>}
          {switching}<button className="jl-btn" onClick={()=>setPanel({kind:'audience'})}><UsersRound/>Public</button>
        </div>:<div className="jl-meta"><div className="jl-row"><Avatar name={live!.host.name}/><div>
          <div className="jl-name">{displayMemberName(live!.host.name)}</div><span className="jl-sub">Hôte du live · Membres du cercle</span>
        </div></div><button className="jl-plain" onClick={()=>setPanel({kind:'report',member:live!.host})}><Flag/>Signaler</button></div>:
          host&&<div className="jl-foot"><EyeOff/>Vous seul voyez cet aperçu. Rien n’est encore diffusé.</div>}
        {state&&<div className="jl-foot minor"><ShieldCheck/>{host?'Filmez uniquement les adultes qui vous ont donné leur accord.':'Entre membres uniquement. Les captures sont interdites.'}</div>}
      </div>
      {state&&seat.current?<Discussion state={state} at={seat.current} mine={directory.me} hostId={live?.host.id||directory.me}
        panel={panel} setPanel={setPanel} refresh={refresh} wide={wide} finish={ended}/>:host?
        <div className="jl-panel jl-setup">
          <h2>Votre diffusion</h2>
          <label className="jl-field">Mon événement
            <select value={event.id} disabled={connecting} onChange={e=>{setEvent(directory.events.find(x=>x.id===e.target.value)!);setConsent(false)}}>
              {directory.events.map(x=><option key={x.id} value={x.id}>{x.title} · {x.date.split('-').reverse().join('/')}</option>)}
            </select>
          </label>
          <div className="jl-row"><UsersRound/><div><strong>Membres du cercle</strong><span className="jl-sub">Ils verront votre pseudo, même si votre profil est masqué, et pourront commenter.</span></div></div>
          {directory.voice?<button className="jl-switch" role="switch" aria-label="Diffuser le son" aria-checked={micro} disabled={connecting} onClick={()=>setMicro(!micro)}>
            <span className="jl-row">{micro?<Mic/>:<MicOff/>}<span><strong>Diffuser le son</strong><span className="jl-sub">{micro?'Le micro sera demandé au démarrage.':'Le micro restera coupé.'}</span></span></span><i className="jl-knob"/>
          </button>:<p>Le relais vidéo est disponible sans son pour le moment.</p>}
          <label className="jl-check"><input type="checkbox" checked={consent} disabled={connecting} onChange={e=>setConsent(e.target.checked)}/>
            Je suis majeur et j’ai l’accord de chaque personne filmée. Aucun mineur à l’écran, aucune prestation payante.</label>
          <button className="jl-btn full primary" disabled={connecting||!camera||!consent||previewing} onClick={start}><Radio/>Démarrer le live</button>
        </div>:<div className="jl-panel jl-setup"><h2>Entre membres</h2>
          <p>En rejoignant ce live, vous confirmez avoir au moins 18 ans et respecter les règles du cercle.</p>
          <div className="jl-foot"><EyeOff/>Aucune capture ni rediffusion.</div><div className="jl-foot"><Check/>Respectez les personnes à l’écran et dans la discussion.</div>
          <div className="jl-foot"><ShieldCheck/>Vous pouvez quitter le live ou signaler un problème à tout moment.</div>
          <Link className="jl-gold" href="/terms#lives">Règles du live</Link>
        </div>}
    </div>
  </>
}
