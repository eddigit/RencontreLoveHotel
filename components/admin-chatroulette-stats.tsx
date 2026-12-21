'use client'

import { useEffect, useState } from 'react'
import { RefreshCw, Video } from 'lucide-react'
import { getChatrouletteStats } from '@/actions/admin-chatroulette-stats'
import s from './admin-chatroulette-stats.module.css'

type Report = Awaited<ReturnType<typeof getChatrouletteStats>>
const number = (n: number) => n.toLocaleString('fr-FR')
const dayLabel = (day: string) => new Date(day+'T12:00:00Z').toLocaleDateString('fr-FR',{day:'numeric', month:'short',timeZone:'Europe/Paris'})
function seconds(value: number|null) {
  if (value === null) return '—'
  if (value < 1) return '< 1 s'
  const n = Math.round(value)
  return n < 60 ? n+' s' : Math.floor(n/60)+' min '+String(n%60).padStart(2,'0')+' s'
}

function Figures({report, audience}: {report: Report, audience: string}) {
  const {presence:p, history, totals:t} = report
  const peak = Math.max(1,...history.map(day=>day.proposals))
  const metrics = [
    ['Recherches lancées',number(t.searches),'Entrées dans la file'],
    ['Duos proposés',number(t.proposals),'Chaque duo compte une fois'],
    ['Rencontres acceptées',number(t.accepted),'Accord des deux membres'],
    ['Taux d’accord',t.acceptanceRate===null ? '—' : t.acceptanceRate.toLocaleString('fr-FR',{style:'percent',maximumFractionDigits:1}),'Sur les duos proposés'],
    ['Attente moyenne',seconds(t.averageWaitSeconds),'Par personne avant une proposition'],
    ['Duos en vidéo',number(t.video),'Au moins une image reçue'],
    ['Messages envoyés',number(t.messages),'Messages acceptés dans le chat'],
    ['Passages au suivant',number(t.skips),'Glissement, bouton ou raccourci']
  ]
  return <>
    <div className={s.now}>
      <strong><i/> En ce moment · tous les comptes</strong>
      <span><b>{number(p.waiting)}</b> en recherche</span>
      <span><b>{number(p.pending)}</b> duo{p.pending>1?'s':''} en attente d’accord</span>
      <span><b>{number(p.active)}</b> duo{p.active>1?'s':''} en échange</span>
      <span><b>{number(p.video)}</b> avec caméra activée</span>
    </div>
    <div className={s.range}>
      <strong>{audience==='members' ? 'Membres hors équipe' : audience==='team' ? 'Activité de l’équipe' : 'Tous les comptes'}</strong>
      <span>{dayLabel(history[0].day)}{history.length>1 ? ' – '+dayLabel(history[history.length-1].day) : ''} · Paris</span>
    </div>
    <dl className={s.metrics}>
      {metrics.map(([label,value,detail])=><div key={label}>
        <dt>{label}</dt><dd>{value}</dd><dd>{detail}</dd>
      </div>)}
    </dl>
    {history.length>1 && <div className={s.trend}>
      <div className={s.legend}><span>Duos proposés</span><span>Rencontres acceptées</span></div>
      <div className={s.plot} aria-hidden>
        {history.map(d=><div key={d.day} title={dayLabel(d.day)+' · '+d.proposals+' propositions · '+d.accepted+' accords'}>
          <div style={{height:(100*d.proposals/peak)+'%'}}/>
          <div style={{height:(100*d.accepted/peak)+'%'}}/>
        </div>)}
      </div>
      <div className={s.range}><span>{dayLabel(history[0].day)}</span><span>{dayLabel(history[history.length-1].day)}</span></div>
      <details>
        <summary>Détail par jour</summary>
        <div className={s.scroll}><table>
          <thead><tr>{['Jour','Recherches','Propositions','Accords','En vidéo','Messages','Suivant'].map(h=><th key={h}>{h}</th>)}</tr></thead>
          <tbody>{history.slice().reverse().map(d=><tr key={d.day}>
            <th scope='row'>{dayLabel(d.day)}</th>
            {[d.searches,d.proposals,d.accepted,d.video,d.messages,d.skips].map((n,i)=><td key={i}>{number(n)}</td>)}
          </tr>)}</tbody>
        </table></div>
      </details>
    </div>}
    {!t.proposals && !t.searches && <p>Aucune activité enregistrée pour cette sélection.</p>}
    <p>Les recherches sont comptées au démarrage. Chaque duo et ses échanges sont rattachés au jour de la proposition. Un duo avec un administrateur ou un modérateur est classé dans l’équipe.</p>
    <p>Totaux sans identité ni contenu, à partir de la première activité mesurée. Actualisation toutes les 30 secondes.</p>
  </>
}

export function AdminChatrouletteStats() {
  const [days,setDays] = useState(7)
  const [audience,setAudience] = useState('members')
  const [sequence,setSequence] = useState(0)
  const [data,setData] = useState<Report>()
  const [error,setError] = useState(false)
  const [loading,setLoading] = useState(true)
  useEffect(()=>{
    let closed=false
    let timer:number
    async function update(){
      if (document.visibilityState==='visible') {
        setLoading(true)
        try {
          const report=await getChatrouletteStats(days,audience)
          if (closed) return
          setData(report)
          setError(false)
        } catch {
          if (!closed) setError(true)
        } finally { if (!closed) setLoading(false) }
      }
      if (!closed) timer=window.setTimeout(update,30000)
    }
    void update()
    return ()=>{closed=true;window.clearTimeout(timer)}
  },[days,audience,sequence])
  return <section id='chatroulette' aria-label='Utilisation de la Chatroulette' className={s.panel}>
    <div className={s.title}>
      <h2><Video aria-hidden size={22}/> Chatroulette</h2>
      <button onClick={()=>setSequence(n=>n+1)} disabled={loading} aria-label='Actualiser la Chatroulette'>
        <RefreshCw size={15}/>{loading ? 'Actualisation…' : data ? 'À '+new Date(data.updatedAt).toLocaleTimeString('fr-FR',{timeZone:'Europe/Paris'}) : 'Réessayer'}
      </button>
    </div>
    <div className={s.filters}>
      <div>{[1,7,30,90].map(n=><button key={n} aria-pressed={days===n}
        onClick={()=>{if (days!==n) {setData(undefined);setError(false);setDays(n)}}}>{n===1?'Aujourd’hui':n+' j'}</button>)}</div>
      <select aria-label='Comptes à inclure' value={audience}
        onChange={e=>{setData(undefined);setError(false);setAudience(e.target.value)}}>
        <option value='members'>Membres hors équipe</option>
        <option value='team'>Équipe et essais</option>
        <option value='all'>Tous les comptes</option>
      </select>
    </div>
    {error ? <p role='alert'>Statistiques indisponibles. Réessayez dans quelques instants.</p> :
      data ? <Figures report={data} audience={audience}/> : <p role='status'>Chargement des statistiques…</p>}
  </section>
}
