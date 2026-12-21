'use client'

import { TeamChat } from './team-chat'
import { TeamPartners } from './team-partners'
import { ReferralPanel, useLiveTeam } from './team-tools'
import { MemberContact } from '@/components/moderation/member-contact'
import type { Entry, Pulse, Proposal } from '@/lib/team'
import { useEffect, useRef, useState, useTransition, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { CalendarDays, ChevronDown, LockKeyhole, MessageSquare, Plus, RefreshCw, Users, X } from 'lucide-react'
import { assignTeamTopic, createTeamTopic, getTeamReplies, replyToTeamTopic, setTeamStatus } from '@/actions/team-actions'
import { categories, statuses, type Category, type Reply, type Status, type TeamBoard, type TeamMember, type Topic } from '@/lib/team'
import { Button } from '@/components/ui/button'

const field = 'mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-white/15 bg-[#1c1d20] px-3 py-2 text-sm text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d6bc87]'
const panel = 'rounded-2xl border border-white/10 bg-[#15171b] p-5'
const gold = 'text-[#e2cd9e]'
const date = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Paris' })
const stamp = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Paris' })
const day = (value: string) => date.format(new Date(value + 'T12:00:00Z'))
const value = (form: FormData, key: string) => String(form.get(key) || '').trim()
const memberName = (board: TeamBoard, id: string | null) => board.members.find(m => m.id === id)?.name || 'Ancien membre de l’équipe'

function useTeamAction() {
  const router = useRouter()
  const [busy, start] = useTransition()
  const [error, setError] = useState('')
  function run(action: () => Promise<void>) {
    if (busy) return
    setError('')
    start(async () => {
      try {
        await action()
        router.refresh()
      } catch {
        setError('Enregistrement impossible. Vérifiez vos droits et les champs saisis, puis réessayez.')
      }
    })
  }
  return { busy, run, error }
}

function Assignment({ members, topic }: { members: TeamMember[]; topic?: Topic }) {
  return (
    <div className='grid gap-3 sm:grid-cols-2'>
      <label className='min-w-0 text-sm'>Responsable
        <select className={field} name='assignee' defaultValue={topic?.assigneeId || ''}>
          <option value=''>À attribuer</option>
          {members.map(m => <option key={m.id} value={m.id}>{m.name} · {m.role === 'admin' ? 'Admin' : 'Modération'}</option>)}
        </select>
      </label>
      <label className='min-w-0 text-sm'>Échéance
        <input type='date' name='due' className={field} defaultValue={topic?.dueOn || ''} />
      </label>
    </div>
  )
}

function NewTopic({ board, eventId, close, created, initial }: {
  initial: string;
  board: TeamBoard; eventId: string; close: () => void; created: (id: string) => void
}) {
  const { busy, run, error } = useTeamAction()
  const event = board.events.find(e => e.id === eventId)
  const [kind, setKind] = useState(event ? 'event' : initial)
  const formRef = useRef<HTMLFormElement>(null)
  useEffect(() => { formRef.current?.scrollIntoView({ block: 'nearest' }) }, [])
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    run(async () => {
      const id = await createTeamTopic({
        category: value(data, 'category') as Category, title: value(data, 'title'), body: value(data, 'body'),
        assigneeId: value(data, 'assignee') || null, dueOn: value(data, 'due') || null, eventId: value(data, 'event') || null
      })
      created(id)
    })
  }
  return (
    <form ref={formRef} onSubmit={submit} className={panel + ' space-y-4'}>
      <div className='flex items-center justify-between'>
        <h3 className='text-lg font-bold'>Nouveau sujet</h3>
        <Button type='button' variant='ghost' size='icon' aria-label='Fermer le formulaire' disabled={busy} onClick={close}><X size={18} /></Button>
      </div>
      <label className='block text-sm'>Rubrique
        <select className={field} name='category' value={kind} onChange={e => setKind(e.target.value)}>
          {Object.entries(categories).filter(([k]) => k !== 'partner' && (k !== 'request' || board.isAdmin)).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      {kind === 'suspicion' && <p className='text-sm text-[#e2cd9e]'>Réservez les identités au signalement officiel. Dans cette discussion, indiquez seulement la référence anonymisée et les faits à vérifier.</p>}
      <label className='block text-sm'>Titre
        <input className={field} name='title' required minLength={3} maxLength={150} defaultValue={event ? ('Préparer ' + event.title).slice(0, 150) : ''} placeholder={kind === 'bug' ? 'Ex. Photo qui ne se charge pas' : kind === 'suspicion' ? 'Ex. Membre-12345678 · profil à vérifier' : 'Ex. Organiser l’accueil de la prochaine soirée'} />
      </label>
      <label className='block text-sm'>Message à l’équipe
        <textarea className={field} rows={4} name='body' required maxLength={5000} placeholder={kind === 'bug' ? 'Page, appareil, étapes pour reproduire, résultat attendu et problème constaté…' : 'Que souhaitez-vous proposer ou décider ensemble ?'} />
      </label>
      <Assignment members={board.members} />
      {board.events.length > 0 && <label className='block text-sm'>Événement associé
        <select className={field} name='event' defaultValue={eventId}>
          <option value=''>Aucun</option>
          {board.events.map(e => <option key={e.id} value={e.id}>{day(e.day)} · {e.title}</option>)}
        </select>
      </label>}
      <p className='text-sm text-zinc-400'>Visible uniquement par l’équipe. Aucun événement ne sera publié.</p>
      {error && <p role='alert'>{error}</p>}
      <div className='flex flex-wrap gap-2'>
        <Button disabled={busy}>{busy ? 'Enregistrement…' : 'Partager avec l’équipe'}</Button>
        <Button type='button' variant='outline' disabled={busy} onClick={close}>Annuler</Button>
      </div>
    </form>
  )
}

function Thread({ board, topic }: { board: TeamBoard; topic: Topic }) {
  const [replies, setReplies] = useState<Reply[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const { run, busy, error } = useTeamAction()
  const canAssign = topic.category !== 'partner' && (board.isAdmin || board.viewerId === topic.authorId)
  const canSetStatus = topic.category !== 'partner' && (canAssign || board.viewerId === topic.assigneeId)
  useEffect(() => {
    let active = true
    setFailed(false)
    getTeamReplies(topic.id).then(rows => {
      if (active) setReplies(rows)
    }).catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [topic.id, topic.replies, retry])
  return (
    <div className='mt-4 space-y-4 border-t border-white/10 pt-4'>
      <p className='whitespace-pre-wrap break-words text-sm leading-6'>{topic.body}</p>
      {topic.eventTitle && <p className={gold + ' text-sm'}>Événement associé · {topic.eventTitle}</p>}
      {canSetStatus && <label className='block text-sm'>Avancement
        <select className={field} value={topic.status} disabled={busy} onChange={event => {
          const next = event.target.value as Status
          run(async () => { await setTeamStatus(topic.id, next) })
        }}>
          {Object.entries(statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>}
      {canAssign && <details>
        <summary className={'cursor-pointer text-sm font-medium ' + gold}>Modifier le responsable ou l’échéance</summary>
        <form className='mt-3 space-y-3' key={String(topic.assigneeId) + topic.dueOn} onSubmit={e => {
          e.preventDefault()
          const form = e.currentTarget
          const data = new FormData(form)
          run(async () => {
            await assignTeamTopic(topic.id, { assigneeId: value(data, 'assignee') || null, dueOn: value(data, 'due') || null })
            form.closest('details')?.removeAttribute('open')
          })
        }}>
          <Assignment members={board.members} topic={topic} />
          <Button variant='outline' disabled={busy}>Enregistrer</Button>
        </form>
      </details>}
      <h4 className='border-t border-white/10 pt-4 font-semibold'>Réponses de l’équipe</h4>
      {failed ? <button className='text-sm underline' onClick={() => setRetry(n => n + 1)}>Réessayer le chargement</button>
        : !replies ? <p role='status'>Chargement…</p>
        : !replies.length ? <p className='text-sm text-zinc-400'>Aucune réponse pour le moment.</p>
        : replies.map(r => <div key={r.id} className='rounded-xl bg-white/[0.04] p-4'>
          <div className='flex flex-wrap justify-between gap-2 text-sm'><strong>{memberName(board, r.authorId)}</strong><time className='text-zinc-400'>{stamp.format(r.createdAt)}</time></div>
          <p className='mt-2 whitespace-pre-wrap break-words text-sm leading-6'>{r.body}</p>
        </div>)}
      <form className='space-y-2' onSubmit={e => {
        e.preventDefault()
        const form = e.currentTarget
        const text = value(new FormData(form), 'reply')
        run(async () => { await replyToTeamTopic(topic.id, text); form.reset() })
      }}>
        <textarea className={field} rows={3} name='reply' aria-label='Votre réponse' placeholder='Répondre à l’équipe…' required maxLength={5000} disabled={busy} />
        <Button disabled={busy}>Répondre</Button>
      </form>
      {error && <p role='alert' className='text-sm'>{error}</p>}
    </div>
  )
}

export function TeamWorkspace({ board, pulse, latest, proposals, view }: {
  board: TeamBoard; pulse: Pulse; latest: Entry[]; proposals: Proposal[]; view: string
}) {
  const quick = ['idea', 'bug', 'improvement', 'suspicion'].includes(view)
  const [tab, setTab] = useState(quick || view === 'demandes' ? 'sujets' : ['inviter','partenaires','sujets'].includes(view) ? view : 'discussion')
  const [initial, setInitial] = useState(quick ? view : 'idea')
  const [read, setRead] = useState(pulse.seen)
  const unread = Number(read) >= Number(pulse.last) ? 0 : pulse.unread
  const offline = useLiveTeam(pulse)
  const top = useRef<HTMLDivElement>(null)
  function changeTab(next: string) {
    setTab(next)
    top.current?.scrollIntoView({block:'start'})
  }
  function open(id: string) {
    reset()
    setCompose(null)
    setSelected(id)
    changeTab('sujets')
    requestAnimationFrame(() => document.getElementById('topic-' + id)?.scrollIntoView({block:'nearest'}))
  }
  const router = useRouter()
  const [pending, refresh] = useTransition()
  const [category, setCategory] = useState(view === 'demandes' ? 'request' : '')
  const [status, setStatus] = useState('')
  const [mine, setMine] = useState(false)
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState('')
  const [compose, setCompose] = useState<string | null>(quick ? '' : null)
  const items = board.topics.filter(t => (!category || category === t.category) && (!status || status === t.status)
    && (!mine || t.assigneeId === board.viewerId)
    && (t.title + ' ' + t.body).toLocaleLowerCase('fr').includes(search.trim().toLocaleLowerCase('fr')))
  const openCount = board.topics.filter(t => t.status !== 'done').length
  function reset() { setCategory(''); setStatus(''); setMine(false); setSearch('') }
  function startTopic(id = '', type = 'idea') {
    changeTab('sujets')
    setInitial(type)
    setCompose(id)
    setSelected('')
  }
  return (
    <section className='space-y-5' aria-labelledby='team-heading'>
      <header className='flex flex-wrap items-center justify-between gap-4'>
        <div>
          <p className={'mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-widest ' + gold}><LockKeyhole size={14} /> Espace privé</p>
          <h2 id='team-heading' className='text-3xl font-bold'>Équipe Joug</h2>
          <p className='mt-1 text-sm text-zinc-300'>{openCount} sujet{openCount === 1 ? '' : 's'} à suivre · {board.topics.length - openCount} terminé{board.topics.length - openCount === 1 ? '' : 's'}</p>
        </div>
        <div className='flex gap-2'>
          <Button variant='outline' size='icon' aria-label='Actualiser les échanges' disabled={pending} onClick={() => refresh(() => router.refresh())}><RefreshCw className={pending ? 'animate-spin' : ''} size={16} /></Button>
          <Button disabled={compose !== null && tab === 'sujets'} onClick={() => compose !== null ? changeTab('sujets') : startTopic('', category && category !== 'partner' && (category !== 'request' || board.isAdmin) ? category : 'idea')}><Plus size={17} className='mr-1' /> Nouveau sujet</Button>
        </div>
      </header>
      <div ref={top} className='scroll-mt-4'>
        <nav className='grid grid-cols-2 gap-2 sm:grid-cols-4' aria-label='Outils de l’équipe'>
          {[
            ['discussion', 'Discussion', unread], ['sujets', 'Sujets', openCount],
            ['partenaires', 'Partenaires', pulse.pending], ['inviter', 'Inviter', pulse.referrals]
          ].map(([key,label,count]) => <button key={key} type='button' aria-pressed={tab === key}
            onClick={() => changeTab(String(key))} className='flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] text-sm font-bold aria-pressed:border-[#d6bc87] aria-pressed:bg-[#d6bc87]/10 aria-pressed:text-[#e2cd9e]'>
            {label}{!!count && <span className='rounded-full bg-white/10 px-2 py-0.5 text-xs'>{count}</span>}
          </button>)}
        </nav>
        {offline && <p role='alert' className='mt-2 text-sm text-rose-300'>Actualisation interrompue. Nouvelle tentative automatique.</p>}
      </div>
      <div className='grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]'>
        <div className='min-w-0 space-y-4'>
          <div hidden={tab !== 'discussion'}>
            <TeamChat active={tab === 'discussion'} board={board} latest={latest} seen={pulse.seen} open={open} onRead={setRead} />
          </div>
          {tab === 'inviter' && <ReferralPanel pulse={pulse} />}
          <div hidden={tab !== 'partenaires'}><TeamPartners board={board} rows={proposals} open={open}/></div>
          <div hidden={tab !== 'sujets'} className='space-y-4'>
          {compose !== null && <NewTopic key={compose + initial} initial={initial} board={board} eventId={compose} close={() => setCompose(null)}
            created={id => { reset(); setCompose(null); setSelected(id) }} />}
          {(category === 'suspicion' || (compose !== null && initial === 'suspicion')) && <details className={panel} open>
            <summary className='cursor-pointer font-semibold'>Signaler un profil à la modération</summary>
            <p className='mt-2 text-sm text-zinc-300'>Recherchez le pseudo pour ouvrir un signalement officiel. Dans le fil partagé, utilisez uniquement une référence anonymisée et des faits, sans coordonnées ni messages privés.</p>
            <MemberContact reportOnly />
          </details>}
          <div className='flex flex-wrap gap-2' aria-label='Rubriques'>
            {[['', 'Tout'], ...Object.entries(categories)].map(([key, label]) =>
              <button key={key} className='rounded-full border border-white/15 px-3 py-2 text-sm aria-pressed:border-[#d6bc87] aria-pressed:bg-[#d6bc87]/10 aria-pressed:text-[#e2cd9e]' aria-pressed={category === key} onClick={() => setCategory(key)}>{label}</button>)}
          </div>
          <div className='flex flex-wrap items-center gap-3'>
            <input type='search' aria-label='Rechercher un sujet' placeholder='Rechercher un sujet…' className={field + ' mt-0 flex-1 basis-44'} value={search} onChange={e => setSearch(e.target.value)} />
            <select className='min-h-11 rounded-xl border border-white/15 bg-[#1c1d20] px-3 text-sm' aria-label='Filtrer par avancement' value={status} onChange={e => setStatus(e.target.value)}>
              <option value=''>Tous les statuts</option>
              {Object.entries(statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
            <label className='flex items-center gap-2 text-sm'><input type='checkbox' checked={mine} onChange={e => setMine(e.target.checked)} />Mes sujets attribués</label>
          </div>
          {!items.length && <div className={panel + ' py-10 text-center'}>
            <MessageSquare className={'mx-auto mb-4 ' + gold} />
            <h3 className='text-lg font-bold'>{board.topics.length ? 'Aucun sujet avec ces filtres' : 'De quoi souhaitez-vous discuter ?'}</h3>
            {board.topics.length ? <button className='mt-3 text-sm underline' onClick={reset}>Effacer les filtres</button>
              : <p className='mx-auto mt-2 max-w-md text-sm leading-6 text-zinc-300'>Ouvrez un sujet pour partager une idée, répartir les tâches ou préparer une soirée avec les administrateurs et les modérateurs.</p>}
          </div>}
          {items.map(t => <article id={'topic-' + t.id} key={t.id} className={panel}>
            <button type='button' className='block w-full text-left' aria-expanded={selected === t.id} onClick={() => setSelected(selected === t.id ? '' : t.id)}>
              <span className='flex flex-wrap items-center gap-2 text-xs'>
                <span className={gold}>{categories[t.category]}</span>
                <span className='rounded-full bg-white/10 px-2.5 py-1'>{statuses[t.status]}</span>
                <span className='ml-auto inline-flex items-center gap-1'><MessageSquare size={14} /> {t.replies}</span>
                <ChevronDown size={16} className={selected === t.id ? 'rotate-180' : ''} />
              </span>
              <strong className='my-2 block break-words text-lg'>{t.title}</strong>
              <span className='block break-words text-sm text-zinc-300'>Par {memberName(board, t.authorId)} · {stamp.format(t.createdAt)}</span>
              <span className='mt-2 block text-sm'>Responsable · {t.assigneeId ? memberName(board, t.assigneeId) : 'À attribuer'}{t.dueOn && ' · Échéance le ' + day(t.dueOn)}</span>
            </button>
            {selected === t.id && t.category === 'partner' && <button className='mt-3 underline' onClick={() => changeTab('partenaires')}>Voir les propositions et décisions</button>}
            {selected === t.id && <Thread board={board} topic={t} />}
          </article>)}
          </div>
        </div>
        <aside className='min-w-0 space-y-4'>
          <section className={panel + ' space-y-3'}>
            <h3 className='text-lg font-bold'>À suivre aujourd’hui</h3>
            <button className='block text-left text-sm underline' onClick={() => {reset(); setMine(true); changeTab('sujets')}}>Mes sujets attribués ({pulse.assigned} en cours)</button>
            <button className='block text-left text-sm underline' onClick={() => {reset(); setCategory('request'); changeTab('sujets')}}>Demandes de l’admin ({pulse.requests} ouvertes)</button>
            {board.topics.filter(t => t.status !== 'done' && (t.assigneeId === board.viewerId || t.category === 'request')).slice(0,4).map(t =>
              <button key={t.id} className='block w-full break-words rounded-xl bg-white/[0.04] p-3 text-left text-sm' onClick={() => open(t.id)}>
                <span className='block text-xs text-[#e2cd9e]'>{categories[t.category]}{t.dueOn && ' · ' + day(t.dueOn)}</span>{t.title}
              </button>)}
            <div className='flex flex-wrap gap-2'>
              {['idea','bug','improvement','suspicion', ...(board.isAdmin ? ['request'] : [])].map(type =>
                <button key={type} className='rounded-lg border border-white/15 px-3 py-2 text-xs' onClick={() => startTopic('',type)}>
                  + {type === 'request' ? 'Nouvelle demande' : categories[type as Category]}
                </button>)}
            </div>
          </section>
          <section className={panel}>
            <h3 className='flex items-center gap-2 text-lg font-bold'><Users size={19} className={gold} /> L’équipe ({board.members.length})</h3>
            <ul className='mt-3 divide-y divide-white/10'>{board.members.map(m =>
              <li key={m.id} className='flex items-center gap-3 py-3'>
                <span aria-hidden className={'grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#d6bc87]/10 font-semibold ' + gold}>{Array.from(m.name)[0]?.toLocaleUpperCase('fr')}</span>
                <div className='min-w-0 break-words text-sm'><strong>{m.name}{board.viewerId === m.id && ' · Vous'}</strong>
                  <p className='text-xs text-zinc-400'>{m.role === 'admin' ? 'Administrateur' : 'Modérateur'}</p></div>
              </li>)}</ul>
          </section>
          <section className={panel}>
            <h3 className='flex items-center gap-2 text-lg font-bold'><CalendarDays size={19} className={gold} /> Événements à venir</h3>
            {!board.events.length && <p className='mt-3 text-sm leading-6 text-zinc-300'>Aucun événement publié à venir. Vous pouvez déjà en préparer un dans la rubrique Événements.</p>}
            {board.events.map(e => <div key={e.id} className='mt-4 border-t border-white/10 pt-4 text-sm'>
              <time className={gold}>{day(e.day)}{e.time && ' à ' + e.time}</time>
              <strong className='mt-1 block break-words'>{e.title}</strong>
              <button disabled={compose !== null} className='mt-2 underline underline-offset-4 disabled:opacity-50' onClick={() => startTopic(e.id)}>Préparer en équipe</button>
            </div>)}
          </section>
        </aside>
      </div>
    </section>
  )
}
