'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { BadgeCheck, CalendarDays, CalendarPlus, ChevronRight, Eye, Film, MapPin, Mic, MicOff, Play, Radio, Video, X } from 'lucide-react'
import { ReportPlayer } from '@/components/partner-showcase/report-player'
import { displayMemberName } from '@/lib/display-member-name'
import type { Broadcast, Directory } from '@/lib/event-live'
import type { Channel, ChannelVenue } from '@/lib/joug-channel'
import { describe, request } from './client'
import { Avatar, Cover } from './hub'

const sections = {home:'Accueil',live:'En direct',reports:'Reportages',agenda:'Agenda'}
type Section = keyof typeof sections
type Props = {
  directory?: Directory, reports: boolean, prepare:()=>void, watch:(live:Broadcast)=>void, children:ReactNode
}

function Modal({title,close,children}:{title:string,close:()=>void,children:ReactNode}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const dialog=ref.current!
    dialog.showModal()
    return ()=>dialog.close()
  },[])
  return <dialog className="jc-dialog" ref={ref} aria-labelledby="jc-dialog-title"
    onCancel={e=>{e.preventDefault();close()}}>
    <div className="jl-between"><h2 id="jc-dialog-title">{title}</h2>
      <button className="jl-btn icon" aria-label="Fermer" onClick={close}><X/></button></div>
    {children}
  </dialog>
}

function Schedule({verified,close}:{verified:boolean,close:()=>void}) {
  const router=useRouter()
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  return <Modal title="Programmer un live thématique" close={close}>
    {!verified?<div className="jl-notice"><p>Pour organiser un live, votre profil doit être visible et votre photo vérifiée.</p>
      <Link href="/profile#photo-verification">Faire vérifier ma photo</Link></div>:
      <form className="jc-schedule" onSubmit={async e=>{
        e.preventDefault()
        if(busy)return
        const data=new FormData(e.currentTarget)
        setBusy(true);setError('')
        try {
          const result=await request<{id:string}>('schedule',Object.fromEntries(data))
          router.push('/events/'+result.id)
        }catch(e){setError(describe(e));setBusy(false)}
      }}>
        <label>Sujet du live<input required name="title" minLength={3} maxLength={100} placeholder="Par exemple, réussir sa première soirée à deux"/></label>
        <label>Date et heure de Paris<input required name="date" type="datetime-local"/></label>
        <label>Présentation du sujet<textarea name="description" rows={3} maxLength={600} placeholder="Qu’aimeriez-vous partager avec les membres ?"/></label>
        <p>Le rendez-vous sera publié dans l’agenda. Le jour venu, ouvrez sa fiche pour démarrer la caméra.</p>
        {error&&<p role="alert">{error}</p>}
        <button className="jl-btn primary" disabled={busy}><CalendarPlus/>{busy?'Publication…':'Publier le rendez-vous'}</button>
      </form>}
  </Modal>
}

function LiveTile({live,watch,mine}:{live:Broadcast,watch:()=>void,mine:boolean}){
  const name=displayMemberName(live.host.name)
  return <button className="jc-card" onClick={watch} disabled={mine}
    aria-label={mine?'Votre live en cours':`Rejoindre le live · ${live.event.title} · ${name}`}>
    <span className="jc-poster">
      <Cover event={live.event}/>
      <span className="jl-live">En direct</span>
      <span className="jl-tag"><Eye/>{live.viewers}</span>
      <span className="jc-play"><Play/></span>
    </span>
    <span className="jc-details"><Avatar name={name}/><span><strong>{live.event.title}</strong>
      <small>{mine?'Votre live':name}<BadgeCheck/><i/>{live.mic?<Mic/>:<MicOff/>}{live.mic?'Avec son':'Sans son'}</small></span></span>
  </button>
}

function VenueTile({venue,show}:{venue:ChannelVenue,show:()=>void}){
  const {name,slug,image,city,report}=venue
  const body=<>
    <span className="jc-poster">
      <img className="jl-photo" src={image||'/soiree-brasserie-paris.webp'} referrerPolicy="no-referrer" alt="" loading="lazy"
        onError={e=>{e.currentTarget.hidden=true}}/>
      <span className="jl-tag">{report?<><Film/>Reportage</>:<><MapPin/>Lieu partenaire</>}</span>
      {report&&<span className="jc-play"><Play/></span>}
    </span>
    <span className="jc-details"><span><strong>{report?.title||name}</strong>
      <small>{[report?name:venue.headline,city].filter(Boolean).join(' · ')||'Découvrir le lieu'}</small>
    </span></span>
  </>
  return report?<button className="jc-card" onClick={show}>{body}</button>:
    <Link href={'/partenaires/'+slug} className="jc-card">{body}</Link>
}

export function ChannelHome({directory,reports,prepare,watch,children}:Props){
  const [section,setSection]=useState<Section>(reports?'reports':'home')
  const [catalogue,setCatalogue]=useState<Channel>()
  const [problem,setProblem]=useState('')
  const [modal,setModal]=useState<'schedule'|ChannelVenue>()
  const me=directory?.me
  useEffect(()=>{
    if(!me)return
    let disposed=false,timer=0
    async function refresh(){
      try{
        const data=await request<Channel>('channel')
        if(!disposed){setCatalogue(data);setProblem('')}
      }catch{if(!disposed)setProblem('Agenda et reportages temporairement indisponibles.')}
      finally{if(!disposed)timer=window.setTimeout(refresh,60000)}
    }
    void refresh()
    return ()=>{disposed=true;clearTimeout(timer)}
  },[me])
  const lives=directory?.lives||[]
  const events=catalogue?.events.filter(e=>!lives.some(l=>l.event.id===e.id))||[]
  const films=catalogue?.venues.filter(v=>v.report)||[]
  const places=catalogue?.venues.filter(v=>!v.report)||[]
  const home=section==='home'
  const close=()=>setModal(undefined)
  return <>
    <header className="jc-banner">
      <div className="jl-kicker"><Radio/>Entre membres</div>
      <h1>La chaîne Joug</h1>
      <p>Les directs du cercle et les reportages chez nos partenaires.</p>
      <div className="jc-actions">
        <button className="jl-btn primary" disabled={!directory} onClick={prepare}><Video/>Lancer un live</button>
        <button className="jl-btn trans" disabled={!directory} onClick={()=>setModal('schedule')}><CalendarPlus/>Programmer<span> un live</span></button>
      </div>
    </header>
    <nav className="jc-nav" aria-label="Rubriques de la chaîne">
      {(Object.keys(sections) as Section[]).map(key=><button key={key} aria-pressed={section===key} onClick={()=>setSection(key)}>
        {sections[key]}{key==='live'&&lives.length>0&&<b>{lives.length}</b>}
      </button>)}
    </nav>
    {children}
    {directory&&<>
      {(home||section==='live')&&(lives.length?<section>
        <div className="jl-more"><h2>En direct maintenant</h2></div>
        <div className="jc-grid">{lives.map(live=><LiveTile key={live.room} live={live} mine={live.host.id===me} watch={()=>watch(live)}/>)}</div>
      </section>:<div className="jc-off"><Radio/><span>Aucun live en cours</span>
        <button className="jl-gold" onClick={()=>setSection('agenda')}>Voir l’agenda <ChevronRight/></button></div>)}
      {problem&&section!=='live'&&<p role="status">{problem}</p>}
      {!problem&&!catalogue&&section!=='live'&&<p role="status">Chargement de la chaîne…</p>}
      {catalogue&&(section==='reports'||home&&films.length>0)&&<section>
        <div className="jl-more"><h2>Reportages</h2>
          {home&&films.length>3&&<button className="jl-gold" onClick={()=>setSection('reports')}>Tout voir <ChevronRight/></button>}</div>
        {films.length?<div className="jc-grid">{films.slice(0,home?3:undefined).map(v=>
          <VenueTile key={v.slug} venue={v} show={()=>setModal(v)}/>)}</div>:
          <p>Les reportages de la chaîne YouTube Joug apparaîtront ici dès leur publication.</p>}
      </section>}
      {catalogue&&(section==='agenda'||home&&events.length>0)&&<section>
        <div className="jl-more"><h2>À l’agenda</h2><Link className="jl-gold" href="/events">Tous les événements <ChevronRight/></Link></div>
        {events.length?<div className="jc-grid">{events.slice(0,home?3:undefined).map(event=>
          <Link className="jc-card" key={event.id} href={'/events/'+event.id}>
            <span className="jc-poster"><Cover event={event}/><span className="jl-tag">
              {event.topic?<><Radio/>Live thématique</>:<><CalendarDays/>Événement</>}</span></span>
            <span className="jc-details"><span><strong>{event.title}</strong><small>{event.when}</small></span></span>
          </Link>)}</div>:<p>Aucun rendez-vous à venir.</p>}
      </section>}
      {catalogue&&(home||section==='reports')&&<section>
        <div className="jl-more"><h2>Lieux partenaires</h2><Link className="jl-gold" href="/partenaires">Tous les lieux <ChevronRight/></Link></div>
        {places.length?<div className="jc-grid">{places.slice(0,3).map(v=><VenueTile key={v.slug} venue={v} show={()=>setModal(v)}/>)}</div>:
          <Link className="jc-guide" href="/lieux"><MapPin/>Découvrir le guide des lieux<ChevronRight/></Link>}
      </section>}
      <nav aria-label="Informations sur les lives" className="jl-more jc-footer"><Link href="/terms#lives">Règles des lives</Link><Link href="/privacy#lives">Confidentialité</Link></nav>
      {modal==='schedule'?<Schedule verified={directory.canBroadcast} close={close}/>:modal?.report&&
        <Modal title={modal.report.title} close={close}><ReportPlayer report={modal.report} cover={modal.image}/>
          <Link className="jl-gold" href={'/partenaires/'+modal.slug}>Découvrir {modal.name} <ChevronRight/></Link>
        </Modal>}
    </>}
  </>
}
