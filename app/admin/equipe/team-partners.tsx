'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { decidePartner, proposePartner } from '@/actions/team-partners'
import { VENUE_TYPE_LABELS, type PartnerVenueType } from '@/lib/partners'
import type { Proposal, TeamBoard } from '@/lib/team'

const panel = 'space-y-4 rounded-2xl border border-white/10 bg-[#15171b] p-5 text-sm'
const field = 'mt-1 block min-h-11 w-full rounded-xl border border-white/15 bg-[#1c1d20] px-3 py-2 text-white'
const labels = { pending: 'À valider', accepted: 'Acceptée', declined: 'Refusée' }

export function TeamPartners({ board, rows, open }: { board: TeamBoard; rows: Proposal[]; open: (id: string) => void }) {
  const [creating, setCreating] = useState(!rows.length)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const router = useRouter()
  return <section className='space-y-4'>
    <div className='flex flex-wrap items-center justify-between gap-3'>
      <h3 className='text-lg font-bold'>Propositions de partenaires</h3>
      <Button variant='outline' onClick={() => setCreating(!creating)}>{creating ? 'Fermer' : 'Proposer un partenaire'}</Button>
    </div>
    {creating && <form className={panel} onSubmit={async e => {
      e.preventDefault()
      if (busy) return
      const data = new FormData(e.currentTarget)
      const get = (key: string) => String(data.get(key) || '').trim()
      setBusy(true)
      setMessage('')
      try {
        const result = await proposePartner({ name: get('name'), kind: get('kind') as PartnerVenueType, city: get('city'),
          website: get('website'), contact: get('contact'), pitch: get('pitch') })
        if (result.error) return setMessage(result.error)
        setCreating(false)
        setMessage('Proposition partagée avec l’équipe et soumise à l’administrateur.')
        router.refresh()
      } catch { setMessage('Vérifiez les champs. La proposition n’a pas pu être enregistrée.') }
      finally { setBusy(false) }
    }}>
      <p className='text-zinc-300'>Proposez un lieu et un avantage pour les membres. Seul l’administrateur peut valider. Aucun message ne sera envoyé au lieu.</p>
      <div className='grid gap-3 sm:grid-cols-2'>
        <label>Établissement<input className={field} name='name' required minLength={2} maxLength={100} /></label>
        <label>Ville<input className={field} name='city' required minLength={2} maxLength={80} /></label>
        <label>Type de lieu<select className={field} name='kind' defaultValue='other'>
          {Object.entries(VENUE_TYPE_LABELS).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select></label>
        <label>Site public (facultatif)<input type='url' className={field} placeholder='https://…' name='website' maxLength={512} /></label>
      </div>
      <label className='block'>E-mail professionnel (facultatif, réservé à l’administrateur)<input type='email' className={field} name='contact' maxLength={254}/></label>
      <label className='block'>Que proposez-vous pour le cercle ?<textarea className={field} rows={3} name='pitch' required minLength={10} maxLength={3000} placeholder='Une soirée, un avantage, un atelier…' /></label>
      <Button disabled={busy}>Soumettre à validation</Button>
    </form>}
    {message && <p role='status' className='text-sm text-[#e2cd9e]'>{message}</p>}
    {rows.map(p => <PartnerCard key={p.topic} item={p} board={board} open={open} />)}
  </section>
}

function PartnerCard({ item, board, open }: {item: Proposal; board: TeamBoard; open: (id: string) => void}) {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const topic = board.topics.find(t => t.id === item.topic)
  const router = useRouter()
  const author = (id?: string | null) => board.members.find(m => m.id === id)?.name || 'Ancien membre de l’équipe'
  async function review(choice: 'accepted' | 'declined') {
    if (busy) return
    if (choice === 'declined' && note.trim().length < 3) return setError('Expliquez votre refus à l’équipe.')
    if (!window.confirm(choice === 'accepted' ? 'Ajouter « ' + item.name + ' » au registre privé sans publication ni envoi ?' : 'Refuser « ' + item.name + ' » et partager le motif ?')) return
    setBusy(true)
    setError('')
    try {
      const result = await decidePartner(item.topic, choice, note)
      setError(result.error)
      router.refresh()
    } catch { setError('Décision non confirmée. Actualisez avant de réessayer.') }
    finally { setBusy(false) }
  }
  return <article className={panel + ' [overflow-wrap:anywhere]'}>
    <p className='text-xs text-[#e2cd9e]'>{labels[item.decision]} · Proposition de {author(topic?.authorId)}</p>
    <h4 className='text-lg font-semibold'>{item.name} · {item.city}</h4>
    <p>{VENUE_TYPE_LABELS[item.kind as PartnerVenueType]} {item.website && <> · <a className='underline' href={item.website} target='_blank' rel='noopener noreferrer'>{new URL(item.website).hostname} ↗</a></>}</p>
    <p className='whitespace-pre-wrap'>{topic?.body}</p>
    {board.isAdmin && item.contact && <p>Contact professionnel · {item.contact}</p>}
    <button className='text-[#e2cd9e] underline' onClick={() => open(item.topic)}>Discuter en équipe ({topic?.replies || 0})</button>
    {item.decision !== 'pending' && <p>Décision de {author(item.reviewer)} {item.date && 'le ' + new Date(item.date).toLocaleDateString('fr-FR')}{item.reason && ' · ' + item.reason}</p>}
    {board.isAdmin && item.decision === 'pending' && <div className='space-y-3 border-t border-white/10 pt-3'>
      <label>Retour à l’équipe (obligatoire en cas de refus)<textarea className={field} rows={2} value={note} onChange={e => setNote(e.target.value)} maxLength={1000}/></label>
      <div className='flex flex-wrap gap-2'>
        <Button disabled={busy} onClick={() => review('accepted')}>Valider et intégrer</Button>
        <Button disabled={busy} variant='outline' onClick={() => review('declined')}>Refuser</Button>
      </div>
      {error && <p role='alert'>{error}</p>}
    </div>}
    {board.isAdmin && <Link className='block underline' href='/admin/partenaires'>Ouvrir le registre Partenaires</Link>}
  </article>
}
