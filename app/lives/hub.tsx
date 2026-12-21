'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Radio, X } from 'lucide-react'
import { displayMemberName } from '@/lib/display-member-name'
import type { Broadcast, Directory, LiveEvent } from '@/lib/event-live'
import { describe, request } from './client'
import { ChannelHome } from './channel'
import { Studio } from './studio'

export function Heading({hint,title,children}:{hint:string,title:string,children?:ReactNode}){
  return <header className="jl-heading"><div><div className="jl-kicker"><Radio/>{hint}</div><h1>{title}</h1></div>{children}</header>
}
export function Avatar({name}:{name:string}){
  return <span className="jl-ava" aria-hidden>{displayMemberName(name).slice(0,1)}</span>
}
export function Cover({event}:{event:{image:string|null}}){
  const fallback='/soiree-masquee.webp'
  const image=event.image && /^(\/(?!\/)|https:\/\/[a-z0-9.-]+\.public\.blob\.vercel-storage\.com\/)/i.test(event.image)?event.image:fallback
  return <img alt="" className="jl-photo" src={image} referrerPolicy="no-referrer"
    onError={e=>{if(e.currentTarget.getAttribute('src')!==fallback)e.currentTarget.src=fallback}}/>
}
type View={kind:'host',event:LiveEvent}|{kind:'watch',live:Broadcast}
type End={title:string,info:string,event?:string}
export function LiveHub({eventId,reports}:{eventId?:string,reports:boolean}){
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
  return <div id="joug-live">
    {view&&directory?<Studio directory={directory} initial={view} back={back}/>:
      end?<><Heading hint="Le cercle · lives" title={end.title}><button className="jl-btn" onClick={()=>back()}><X/>Fermer</button></Heading>
      <div className="jl-end"><img src="/soiree-masquee.webp" alt="" className="jl-photo"/><div className="jl-gate">
        <span className="jl-seal"><Check/></span><h2>Le live est terminé</h2><p>{end.info}</p>
        <button className="jl-btn primary" onClick={()=>back()}><Radio/>Retour aux lives</button>
        {end.event&&<Link className="jl-gold" href={'/events/'+end.event}>Voir mon événement</Link>}
      </div></div></>:<>
      <ChannelHome directory={directory} prepare={prepare} reports={reports} watch={live=>setView({kind:'watch',live})}>
      {error?<p role="alert">{error}</p>:!directory?<p role="status">Recherche des lives…</p>:<>
        {explain&&<div className="jl-panel jl-notice" role="status">
          {eventId&&!directory.events.some(e=>e.id===eventId)&&<p>Aucun live disponible pour cet événement.</p>}
          {!directory.canBroadcast&&<p>Pour diffuser votre événement, rendez votre profil visible et <Link href="/profile#photo-verification">faites vérifier votre photo</Link>.</p>}
          {directory.canBroadcast&&!directory.events.length&&<p>Vous pouvez lancer un live depuis un de vos événements publiés. <Link href="/events">Voir les événements</Link></p>}
          {directory.lives.some(l=>l.host.id===directory.me)&&<p>Votre live est déjà ouvert sur un autre écran.</p>}
        </div>}
      </>}
      </ChannelHome>
    </>}
  </div>
}
