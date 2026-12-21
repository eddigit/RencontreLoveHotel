'use client'

import { useState } from 'react'
import { ArrowUpRight, Play } from 'lucide-react'
import { youtubeVideoId, type PartnerReport } from '@/lib/partner-report'

// Do not fetch a thumbnail, player script or frame from YouTube before consent.
export function ReportPlayer({report,cover}:{report:PartnerReport,cover?:string|null}) {
  const id = youtubeVideoId(report.url)
  const [accepted,setAccepted] = useState('')
  if (!id) return null
  return <div className="space-y-3">
    <div className="relative aspect-video min-h-[200px] overflow-hidden rounded-xl bg-black">
      {accepted===id ?
        <iframe title={report.title} className="absolute inset-0 h-full w-full" allowFullScreen
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin"
          src={'https://www.youtube-nocookie.com/embed/'+id+'?playsinline=1&autoplay=1&rel=0'} />
        : <div className="absolute inset-0 grid place-items-center">
          {cover&&<img src={cover} referrerPolicy="no-referrer" alt="" className="absolute inset-0 h-full w-full object-cover opacity-50"/>}
          <button type="button" className="jl-btn primary relative inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#e4c992] px-4 font-semibold text-black"
            onClick={()=>setAccepted(id)}><Play className="size-4" aria-hidden/>Lire avec YouTube</button>
        </div>}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-white/75">
      {accepted!==id?<span>En lançant la vidéo, vous autorisez la connexion à YouTube.</span>:
        <button type="button" className="jl-gold min-h-11 underline" onClick={()=>setAccepted('')}>Fermer le lecteur</button>}
      <a href={'https://www.youtube.com/watch?v='+id} target="_blank" rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center gap-1 text-[#e4c992]">Voir sur YouTube <ArrowUpRight className="size-4" aria-hidden/></a>
    </div>
  </div>
}
