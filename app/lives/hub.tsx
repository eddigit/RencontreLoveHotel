'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { BadgeCheck, Check, ChevronRight, Eye, Play, Radio, Video, X } from 'lucide-react'
import { displayMemberName } from '@/lib/display-member-name'
import type { Broadcast, Directory, LiveEvent } from '@/lib/event-live'
import { describe, request } from './client'
import { Studio } from './studio'

export function Heading({hint,title,children}:{hint:string,title:string,children?:ReactNode}){
  return <header className="jl-heading"><div><div className="jl-kicker"><Radio/>{hint}</div><h1>{title}</h1></div>{children}</header>
}
export function Avatar({name}:{name:string}){
  return <span className="jl-ava" aria-hidden>{displayMemberName(name).slice(0,1)}</span>
}
export function Cover({event}:{event:LiveEvent}){
  const fallback='/soiree-masquee.webp'
  const image=event.image && /^(\/(?!\/)|https:\/\/[a-z0-9.-]+\.public\.blob\.vercel-storage\.com\/)/i.test(event.image)?event.image:fallback
  return <img alt="" className="jl-photo" src={image} referrerPolicy="no-referrer"
    onError={e=>{if(e.currentTarget.getAttribute('src')!==fallback)e.currentTarget.src=fallback}}/>
}
type View={kind:'host',event:LiveEvent}|{kind:'watch',live:Broadcast}
type End={title:string,info:string,event?:string}
function Tile({live,large,open,mine}:{live:Broadcast,large:boolean,open:()=>void,mine:boolean}){
  const title=live.event.title
  const badges=<div className="jl-tags"><span className="jl-live">En direct</span>
    <span className="jl-tag"><Eye/>{live.viewers}</span></div>
  const name=displayMemberName(live.host.name)
  if(large)return <section className="jl-hero"><Cover event={live.event}/>{badges}
    <div><h2>{title}</h2><div className="jl-ident"><Avatar name={name}/><strong>{name}</strong><BadgeCheck/>
      {live.mic?'Avec son':'Sans son'}</div>
      <button className="jl-btn primary" disabled={mine} onClick={open}><Play/>{mine?'Votre live est déjà ouvert':'Rejoindre le live'}</button>
    </div></section>
  return <button className="jl-mini" aria-label={'Rejoindre '+title+' · '+name} onClick={open} disabled={mine}><Cover event={live.event}/>{badges}
    <span className="jl-between"><span className="jl-caption"><strong>{title}</strong>
      <small>{name} · {live.mic?'Avec son':'Sans son'}</small></span><ChevronRight/></span></button>
}

export function LiveHub({eventId}:{eventId?:string}){
  const [directory,setDirectory]=useState<Directory>()
  const [view,setView]=useState<View>()
  const [end,setEnd]=useState<End>()
  const [error,setError]=useState('')
  const [explain,setExplain]=useState(false)
  const routed=useRef(false)
  useEffect(()=>{
    if(view||end)return
    let disposed=false,timer=0
    async function refresh(){
      try{
        const data=await request<Directory>('list')
        if(disposed)return
        setDirectory(data);setError('')
        if(eventId&&!routed.current){
          routed.current=true
          const live=data.lives.find(l=>l.event.id===eventId)
          const event=data.events.find(e=>e.id===eventId)
          if(live&&live.host.id!==data.me)setView({kind:'watch',live})
          else if(event&&!live&&data.canBroadcast)setView({kind:'host',event})
          else setExplain(true)
        }
      }catch(e){if(!disposed){setError(describe(e));setDirectory(undefined)}}
      finally{if(!disposed)timer=window.setTimeout(refresh,6000)}
    }
    void refresh()
    return ()=>{disposed=true;clearTimeout(timer)}
  },[view,end,eventId])
  function back(result?:End){
    setDirectory(undefined);setView(undefined);setEnd(result);setExplain(false)
  }
  function prepare(){
    if(!directory?.canBroadcast||!directory.events.length||directory.lives.some(l=>l.host.id===directory.me))return setExplain(true)
    setView({kind:'host',event:directory.events[0]})
  }
  function tile(live:Broadcast,large=false){
    return <Tile key={live.room} live={live} large={large} mine={live.host.id===directory?.me} open={()=>setView({kind:'watch',live})}/>
  }
  const [first,...others]=directory?.lives||[]
  return <div id="joug-live">
    {view&&directory?<Studio directory={directory} initial={view} back={back}/>:
      end?<><Heading hint="Le cercle · lives" title={end.title}><button className="jl-btn" onClick={()=>back()}><X/>Fermer</button></Heading>
      <div className="jl-end"><img src="/soiree-masquee.webp" alt="" className="jl-photo"/><div className="jl-gate">
        <span className="jl-seal"><Check/></span><h2>Le live est terminé</h2><p>{end.info}</p>
        <button className="jl-btn primary" onClick={()=>back()}><Radio/>Retour aux lives</button>
        {end.event&&<Link className="jl-gold" href={'/events/'+end.event}>Voir mon événement</Link>}
      </div></div></>:<>
      <Heading hint={others.length?`Le cercle · ${others.length+1} en direct`:'Le cercle · entre membres'} title="Les lives">
        <button className="jl-btn primary" disabled={!directory} onClick={prepare}><Video/>Lancer un live</button>
      </Heading>
      {error?<p role="alert">{error}</p>:!directory?<p role="status">Recherche des lives…</p>:<>
        {explain&&<div className="jl-panel jl-notice" role="status">
          {eventId&&!directory.events.some(e=>e.id===eventId)&&<p>Aucun live disponible pour cet événement.</p>}
          {!directory.canBroadcast&&<p>Pour diffuser votre événement, rendez votre profil visible et <Link href="/profile#photo-verification">faites vérifier votre photo</Link>.</p>}
          {!directory.events.length&&<p>Vous pouvez lancer un live depuis un de vos événements publiés. <Link href="/events">Voir les événements</Link></p>}
          {directory.lives.some(l=>l.host.id===directory.me)&&<p>Votre live est déjà ouvert sur un autre écran.</p>}
        </div>}
        {first?<>{tile(first,true)}
          {others.length>0&&<><div className="jl-more"><h2>{others.length===1?'Aussi en direct':'Autres lives en cours'}</h2></div>
          <div className="jl-minis">{others.map(l=>tile(l))}</div></>}</>:
          <div className="jl-end"><img className="jl-photo" src="/soiree-masquee.webp" alt=""/><div className="jl-gate">
            <span className="jl-seal"><Radio/></span><h2>Aucun live en cours</h2><p>Votre soirée commence ? Partagez l’ambiance avec les membres du cercle.</p>
            <button className="jl-btn primary" onClick={prepare}><Video/>Préparer mon live</button></div></div>}
        <div className="jl-more"><Link className="jl-gold" href="/terms#lives">Règles des lives</Link>
          <Link className="jl-gold" href="/privacy#lives">Confidentialité</Link></div>
      </>}
    </>}
  </div>
}
