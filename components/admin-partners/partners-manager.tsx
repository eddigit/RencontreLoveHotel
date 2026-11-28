'use client'

import type React from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Handshake, Mail, Plus, Search, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  createPartner,
  getPartnerMailStatus,
  getPartnerOverview,
  importPartners,
  listPartnerTemplates,
  listPartners,
  sendPartnerEmailToSelection,
  type PartnerMailStatus,
  type PartnerOverview
} from '@/actions/partner-actions'
import {
  PARTNER_BULK_MAX_RECIPIENTS,
  PARTNER_SCOPES,
  PARTNER_SCOPE_LABELS,
  PARTNER_STATUSES,
  PARTNER_STATUS_LABELS,
  PARTNER_VENUE_TYPES,
  VENUE_TYPE_LABELS,
  type Partner,
  type PartnerEmailTemplate
} from '@/lib/partners'
import { Feedback, Field, cardClass, controlClass, formValues, formatDate, formatDateTime, textareaClass, type FeedbackMessage } from './partner-fields'
import { PartnerPanel, describeSendOutcome, formatArrondissement, sendBlockReason } from './partner-panel'
import { ProspectImport } from './partner-import'
import { PartnerTemplatesEditor } from './partner-templates-editor'

const FAILURE = 'L’opération n’a pas abouti. Réessayez dans un instant.'
type Filters = { status: string; type: string; category: string; arrondissement: string; owner: string; due: boolean; search: string }
const NO_FILTERS: Filters = { status: '', type: '', category: '', arrondissement: '', owner: '', due: false, search: '' }
const ARRONDISSEMENTS = Array.from({ length: 20 }, (_, index) => index + 1)

export function PartnersManager () {
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const [filterVersion, setFilterVersion] = useState(0)
  const [overview, setOverview] = useState<PartnerOverview | null>(null)
  const [partners, setPartners] = useState<Partner[]>([])
  const [loading, setLoading] = useState(true)
  const [listError, setListError] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [openId, setOpenId] = useState<string | null>(null)
  const [templates, setTemplates] = useState<PartnerEmailTemplate[]>([])
  const [mailStatus, setMailStatus] = useState<PartnerMailStatus | null>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  const loadList = useCallback(async (current: Filters) => {
    setLoading(true)
    try {
      setPartners(await listPartners(current))
      setListError(null)
    } catch {
      setListError('La liste des partenaires n’a pas pu être chargée.')
    } finally { setLoading(false) }
  }, [])

  const loadMailStatus = useCallback(async () => {
    try { setMailStatus(await getPartnerMailStatus()) } catch { setMailStatus(null) }
  }, [])

  const loadOverview = useCallback(async () => {
    try { setOverview(await getPartnerOverview()) } catch { setOverview(null) }
  }, [])

  useEffect(() => {
    loadList(filters)
    loadMailStatus()
    loadOverview()
    listPartnerTemplates().then(setTemplates).catch(() => setTemplates([]))
    // Initial load only; later loads follow the filter form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const refresh = useCallback(() => { loadList(filters); loadMailStatus(); loadOverview() }, [filters, loadList, loadMailStatus, loadOverview])

  function showFilters (next: Filters) {
    setFilters(next)
    setSelected(new Set())
    loadList(next)
  }

  function applyFilters (event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = formValues(event.currentTarget)
    showFilters({
      status: values.status ?? '',
      type: values.type ?? '',
      category: values.category ?? '',
      arrondissement: values.arrondissement ?? '',
      owner: values.owner ?? '',
      due: values.due === 'on',
      search: values.search ?? ''
    })
  }

  /** Shortcut buttons (counts, due follow-ups) also redraw the filter form. */
  function quickFilter (patch: Partial<Filters>) {
    showFilters({ ...NO_FILTERS, ...patch })
    setFilterVersion(v => v + 1)
  }

  const categories = Array.from(new Set([...(overview?.categories ?? []), ...(filters.category ? [filters.category] : [])]))
  const owners = Array.from(new Set([...(overview?.owners ?? []), ...(filters.owner ? [filters.owner] : [])]))
  const filtered = Object.entries(filters).some(([, value]) => Boolean(value))

  function toggle (id: string) {
    setSelected(previous => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }

  const allSelected = partners.length > 0 && partners.every(p => selected.has(p.id))
  function toggleAll () {
    setSelected(allSelected ? new Set() : new Set(partners.map(p => p.id)))
  }

  function open (id: string) {
    setOpenId(id)
    requestAnimationFrame(() => panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  return (
    <div className='mx-auto max-w-6xl space-y-6'>
      <header className='flex flex-wrap items-center gap-4'>
        <Handshake aria-hidden='true' className='h-9 w-9 shrink-0 text-[#d6bc87]' />
        <div className='min-w-0 flex-1'>
          <h2 id='partners-heading' className='text-3xl font-bold tracking-tight sm:text-4xl'>Partenaires</h2>
          <p className='mt-1 text-sm text-white/70'>Clubs, love rooms, hôtels, théâtres, saunas, restaurants et autres lieux à démarcher puis à suivre jusqu’au partenariat.</p>
        </div>
        <MailStatusBadge status={mailStatus} />
      </header>

      <StatusCounts overview={overview} active={filters.status} due={filters.due} onPick={quickFilter} />

      <form key={filterVersion} onSubmit={applyFilters} role='search' aria-label='Filtrer les partenaires' className={`${cardClass} space-y-3`}>
        <div className='grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4'>
          <Field label='Statut'>
            <select name='status' defaultValue={filters.status} className={controlClass}>
              <option value=''>Tous les statuts</option>
              {PARTNER_STATUSES.map(s => <option key={s} value={s}>{PARTNER_STATUS_LABELS[s]}</option>)}
            </select></Field>
          <Field label='Catégorie'>
            <select name='category' defaultValue={filters.category} className={controlClass}>
              <option value=''>Toutes les catégories</option>
              {categories.map(category => <option key={category} value={category}>{category}</option>)}
            </select></Field>
          <Field label='Arrondissement'>
            <select name='arrondissement' defaultValue={filters.arrondissement} className={controlClass}>
              <option value=''>Tous les arrondissements</option>
              {ARRONDISSEMENTS.map(value => <option key={value} value={value}>{formatArrondissement(value)}</option>)}
            </select></Field>
          <Field label='Responsable'>
            <select name='owner' defaultValue={filters.owner} className={controlClass}>
              <option value=''>Tous les responsables</option>
              {owners.map(owner => <option key={owner} value={owner}>{owner}</option>)}
            </select></Field>
          <Field label='Type de lieu'>
            <select name='type' defaultValue={filters.type} className={controlClass}>
              <option value=''>Tous les types</option>
              {PARTNER_VENUE_TYPES.map(t => <option key={t} value={t}>{VENUE_TYPE_LABELS[t]}</option>)}
            </select></Field>
          <Field label='Recherche' className='lg:col-span-2'>
            <input name='search' type='search' defaultValue={filters.search} placeholder='Nom, email, adresse, catégorie, responsable' maxLength={120} className={controlClass} /></Field>
          <label className='flex min-h-11 items-center gap-2 text-sm font-semibold'>
            <input type='checkbox' name='due' defaultChecked={filters.due} className='h-5 w-5 accent-[#d6bc87]' />
            Relances dues (échéance passée ou aujourd’hui)
          </label>
        </div>
        <div className='flex flex-wrap gap-2'>
          <Button type='submit' className='min-h-11'><Search aria-hidden='true' />Filtrer</Button>
          {filtered && <Button type='button' variant='ghost' className='min-h-11' onClick={() => quickFilter({})}>Effacer les filtres</Button>}
        </div>
      </form>

      <section aria-labelledby='partners-list-heading' className='space-y-3'>
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <h3 id='partners-list-heading' className='text-xl font-bold'>
            {loading ? 'Chargement…' : `${partners.length} partenaire${partners.length > 1 ? 's' : ''}`}
          </h3>
          {partners.length > 0 && <label className='flex min-h-11 items-center gap-2 text-sm'>
            <input type='checkbox' checked={allSelected} onChange={toggleAll} className='h-5 w-5 accent-[#d6bc87]' />
            Tout sélectionner
          </label>}
        </div>
        {listError && <p role='alert' className='rounded-xl border border-rose-300/30 p-4'>{listError}</p>}
        {!loading && !listError && partners.length === 0 && <p className='rounded-2xl border border-dashed border-white/20 p-6 text-sm'>
          Aucun partenaire ne correspond. Ajoutez-en un ou importez une liste ci-dessous.
        </p>}
        <ul className='space-y-2'>
          {partners.map(partner => (
            <li key={partner.id} className={`flex flex-wrap items-center gap-3 rounded-2xl border p-3 ${openId === partner.id ? 'border-[#d6bc87]/60 bg-white/[.06]' : 'border-white/10 bg-white/[.04]'}`}>
              <label className='flex h-11 w-11 items-center justify-center'>
                <input type='checkbox' checked={selected.has(partner.id)} onChange={() => toggle(partner.id)} className='h-5 w-5 accent-[#d6bc87]' />
                <span className='sr-only'>Sélectionner {partner.venueName}</span>
              </label>
              <div className='min-w-0 flex-1'>
                <p className='font-semibold'>{partner.venueName}
                  <span className='font-normal text-white/65'>
                    {' · '}{partner.category ?? VENUE_TYPE_LABELS[partner.venueType]}
                    {partner.arrondissement ? ` · Paris ${formatArrondissement(partner.arrondissement)}` : partner.city ? ` · ${partner.city}` : ''}
                    {partner.scope ? ` · ${PARTNER_SCOPE_LABELS[partner.scope]}` : ''}
                  </span></p>
                <p className='text-sm text-white/65'>
                  {partner.email ?? 'Pas d’email'}{partner.optedOut ? ' (désinscrit)' : ''}{partner.contactOpposed ? ' · Opposition au contact' : ''}
                  {partner.owner ? ` · Responsable : ${partner.owner}` : ''}
                  {' · '}Dernier contact : {formatDateTime(partner.lastContactedAt)}
                  {partner.nextFollowUpOn ? ` · Relance : ${formatDate(partner.nextFollowUpOn)}` : ''}
                </p>
                {partner.nextAction && <p className='text-sm text-white/75'>Prochaine action : {partner.nextAction}</p>}
              </div>
              <span className='rounded-full border border-[#d6bc87]/40 px-3 py-1 text-xs font-semibold text-[#d6bc87]'>{PARTNER_STATUS_LABELS[partner.status]}</span>
              <Button type='button' variant='ghost' className='min-h-11' onClick={() => open(partner.id)} aria-label={`Ouvrir la fiche de ${partner.venueName}`}>Ouvrir</Button>
            </li>
          ))}
        </ul>
      </section>

      <BulkSend selectedIds={Array.from(selected)} templates={templates} mailStatus={mailStatus} onSent={refresh} />

      <div ref={panelRef} className='scroll-mt-6'>
        {openId && <PartnerPanel
          partnerId={openId}
          templates={templates}
          mailStatus={mailStatus}
          onChanged={refresh}
          onDeleted={() => { setOpenId(null); setSelected(prev => { const next = new Set(prev); next.delete(openId); return next }); refresh() }}
          onClose={() => setOpenId(null)}
        />}
      </div>

      <ProspectImport onImported={refresh} />

      <div className='grid gap-6 lg:grid-cols-2'>
        <AddPartnerForm onCreated={partner => { refresh(); open(partner.id) }} />
        <ImportForm onImported={refresh} />
      </div>

      <PartnerTemplatesEditor templates={templates} onSaved={template => setTemplates(prev => prev.map(t => t.key === template.key ? template : t))} />
    </div>
  )
}

function StatusCounts ({ overview, active, due, onPick }: { overview: PartnerOverview | null; active: string; due: boolean; onPick: (patch: Partial<Filters>) => void }) {
  if (!overview) return null
  const chip = (selected: boolean) => `inline-flex min-h-11 items-center gap-2 rounded-full border px-3 text-sm ${selected ? 'border-[#d6bc87]/70 bg-white/[.08] text-[#d6bc87]' : 'border-white/15 text-white/80 hover:bg-white/[.06]'}`
  return (
    <nav aria-label='Fiches par statut' className='space-y-2'>
      <ul className='flex flex-wrap gap-2'>
        <li><button type='button' className={chip(!active && !due)} aria-pressed={!active && !due} onClick={() => onPick({})}>
          Toutes <span className='font-semibold tabular-nums'>{overview.total}</span></button></li>
        {PARTNER_STATUSES.map(status => <li key={status}>
          <button type='button' className={chip(active === status)} aria-pressed={active === status} onClick={() => onPick({ status })}>
            {PARTNER_STATUS_LABELS[status]} <span className='font-semibold tabular-nums'>{overview.counts[status]}</span>
          </button></li>)}
        <li><button type='button' className={chip(due)} aria-pressed={due} onClick={() => onPick({ due: true })}>
          Relances dues <span className='font-semibold tabular-nums'>{overview.due}</span></button></li>
      </ul>
    </nav>
  )
}

function MailStatusBadge ({ status }: { status: PartnerMailStatus | null }) {
  if (!status) return null
  return (
    <p role='status' className='rounded-full border border-white/15 px-3 py-1 text-sm text-white/80'>
      {status.configured
        ? `${status.sentToday} / ${status.dailyCap} emails envoyés aujourd’hui`
        : 'Envoi d’emails non configuré'}
    </p>
  )
}

function BulkSend ({ selectedIds, templates, mailStatus, onSent }: { selectedIds: string[]; templates: PartnerEmailTemplate[]; mailStatus: PartnerMailStatus | null; onSent: () => void }) {
  const [templateKey, setTemplateKey] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<FeedbackMessage>(null)
  const key = templateKey || templates[0]?.key || ''
  const count = selectedIds.length
  const blocked = sendBlockReason(mailStatus)
    ?? (count === 0 ? 'Cochez des partenaires dans la liste pour leur écrire.' : null)
    ?? (count > PARTNER_BULK_MAX_RECIPIENTS ? `${PARTNER_BULK_MAX_RECIPIENTS} destinataires au plus par envoi : réduisez la sélection.` : null)
    ?? (!key ? 'Aucun modèle disponible.' : null)

  async function send () {
    setBusy(true)
    try {
      const result = await sendPartnerEmailToSelection(selectedIds, key)
      setMessage(result.ok ? describeSendOutcome(result.value) : { kind: 'error', text: result.error })
      onSent()
    } catch { setMessage({ kind: 'error', text: FAILURE }) } finally { setBusy(false); setConfirming(false) }
  }

  return (
    <section aria-labelledby='bulk-send-heading' className={`${cardClass} space-y-3`}>
      <h3 id='bulk-send-heading' className='text-xl font-bold'>Envoyer à la sélection</h3>
      <p className='text-sm text-white/70'>
        {count} partenaire{count > 1 ? 's' : ''} sélectionné{count > 1 ? 's' : ''}. Les adresses désinscrites et les fiches sans email sont ignorées.
        {mailStatus?.configured ? ` Il reste ${mailStatus.remainingToday} envoi${mailStatus.remainingToday > 1 ? 's' : ''} possible${mailStatus.remainingToday > 1 ? 's' : ''} aujourd’hui.` : ''}
      </p>
      <div className='grid items-end gap-3 sm:grid-cols-[1fr_auto]'>
        <Field label='Modèle'>
          <select value={key} onChange={event => { setTemplateKey(event.target.value); setConfirming(false) }} className={controlClass}>
            {templates.map(t => <option key={t.key} value={t.key}>{t.name}</option>)}
          </select></Field>
        {!confirming
          ? <Button type='button' disabled={Boolean(blocked) || busy} className='min-h-11' onClick={() => { setMessage(null); setConfirming(true) }}><Mail aria-hidden='true' />Envoyer à la sélection</Button>
          : <div className='flex flex-wrap gap-2'>
              <Button type='button' disabled={busy} className='min-h-11' onClick={send}>{busy ? 'Envoi…' : `Confirmer l’envoi à ${count}`}</Button>
              <Button type='button' variant='ghost' disabled={busy} className='min-h-11' onClick={() => setConfirming(false)}>Annuler</Button>
            </div>}
      </div>
      {blocked && <p role='status' className='text-sm text-amber-100'>{blocked}</p>}
      <Feedback message={message} />
    </section>
  )
}

function AddPartnerForm ({ onCreated }: { onCreated: (partner: Partner) => void }) {
  const [message, setMessage] = useState<FeedbackMessage>(null)
  const [busy, setBusy] = useState(false)

  async function submit (event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    setBusy(true)
    try {
      const result = await createPartner(formValues(form))
      if (result.ok) { form.reset(); setMessage({ kind: 'success', text: `${result.value.venueName} ajouté.` }); onCreated(result.value) } else setMessage({ kind: 'error', text: result.error })
    } catch { setMessage({ kind: 'error', text: FAILURE }) } finally { setBusy(false) }
  }

  return (
    <form onSubmit={submit} aria-labelledby='add-partner-heading' className={`${cardClass} space-y-3`}>
      <h3 id='add-partner-heading' className='text-xl font-bold'>Ajouter un partenaire</h3>
      <div className='grid gap-3 sm:grid-cols-2'>
        <Field label='Nom du lieu'><input name='venueName' required maxLength={160} className={controlClass} /></Field>
        <Field label='Type de lieu'>
          <select name='venueType' defaultValue='restaurant' className={controlClass}>
            {PARTNER_VENUE_TYPES.map(t => <option key={t} value={t}>{VENUE_TYPE_LABELS[t]}</option>)}
          </select></Field>
        <Field label='Contact'><input name='contactName' maxLength={120} className={controlClass} /></Field>
        <Field label='Email'><input name='email' type='email' maxLength={254} className={controlClass} /></Field>
        <Field label='Téléphone'><input name='phone' type='tel' maxLength={40} className={controlClass} /></Field>
        <Field label='Ville'><input name='city' maxLength={120} defaultValue='Paris' className={controlClass} /></Field>
        <Field label='Catégorie'><input name='category' maxLength={160} placeholder='Club libertin, love room…' className={controlClass} /></Field>
        <Field label='Adresse'><input name='address' maxLength={300} className={controlClass} /></Field>
        <Field label='Code postal'><input name='postalCode' inputMode='numeric' pattern='[0-9]{5}' maxLength={5} className={controlClass} /></Field>
        <Field label='Périmètre'>
          <select name='scope' defaultValue='' className={controlClass}>
            <option value=''>Non renseigné</option>
            {PARTNER_SCOPES.map(scope => <option key={scope} value={scope}>{PARTNER_SCOPE_LABELS[scope]}</option>)}
          </select></Field>
        <Field label='Statut'>
          <select name='status' defaultValue='to_contact' className={controlClass}>
            {PARTNER_STATUSES.filter(status => !['partner', 'declined', 'no_follow_up'].includes(status)).map(status => <option key={status} value={status}>{PARTNER_STATUS_LABELS[status]}</option>)}
          </select></Field>
        <Field label='Responsable'><input name='owner' maxLength={120} className={controlClass} /></Field>
        <Field label='Site web'><input name='website' maxLength={500} className={controlClass} /></Field>
        <Field label='Prochaine relance'><input name='nextFollowUpOn' type='date' className={controlClass} /></Field>
      </div>
      <Field label='Notes'><textarea name='notes' maxLength={5000} className={textareaClass} /></Field>
      <Feedback message={message} />
      <Button type='submit' disabled={busy} className='min-h-11'><Plus aria-hidden='true' />Ajouter</Button>
    </form>
  )
}

function ImportForm ({ onImported }: { onImported: () => void }) {
  const [message, setMessage] = useState<FeedbackMessage>(null)
  const [lineErrors, setLineErrors] = useState<Array<{ line: number; message: string }>>([])
  const [busy, setBusy] = useState(false)

  async function submit (event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    setBusy(true)
    try {
      const result = await importPartners(formValues(form).lines ?? '')
      if (!result.ok) { setMessage({ kind: 'error', text: result.error }); setLineErrors([]); return }
      const { created, duplicates, errors } = result.value
      const parts = [`${created} partenaire${created > 1 ? 's' : ''} ajouté${created > 1 ? 's' : ''}`]
      if (duplicates) parts.push(`${duplicates} déjà connu${duplicates > 1 ? 's' : ''} (même email)`)
      if (errors.length) parts.push(`${errors.length} ligne${errors.length > 1 ? 's' : ''} ignorée${errors.length > 1 ? 's' : ''}`)
      setMessage({ kind: errors.length ? 'error' : 'success', text: parts.join(' · ') + '.' })
      setLineErrors(errors)
      if (!errors.length) form.reset()
      if (created) onImported()
    } catch { setMessage({ kind: 'error', text: FAILURE }) } finally { setBusy(false) }
  }

  return (
    <form onSubmit={submit} aria-labelledby='import-heading' className={`${cardClass} space-y-3`}>
      <h3 id='import-heading' className='text-xl font-bold'>Import rapide</h3>
      <Field label='Une ligne par lieu' hint='Format : nom ; email ; type ; ville. Types : restaurant, love room, club, bar, spa, hôtel, théâtre, sauna, autre. Seul le nom est obligatoire.'>
        <textarea name='lines' required rows={8} placeholder={'Le Bar Doré ; contact@bardore.fr ; bar ; Paris\nSpa Lumière ; ; spa ; Paris'} className={`${textareaClass} font-mono`} />
      </Field>
      <Feedback message={message} />
      {lineErrors.length > 0 && <ul className='space-y-1 text-sm text-rose-100'>
        {lineErrors.slice(0, 20).map(error => <li key={`${error.line}-${error.message}`}>Ligne {error.line} : {error.message}</li>)}
        {lineErrors.length > 20 && <li>… et {lineErrors.length - 20} autre{lineErrors.length - 20 > 1 ? 's' : ''}.</li>}
      </ul>}
      <Button type='submit' disabled={busy} className='min-h-11'><Upload aria-hidden='true' />{busy ? 'Import…' : 'Importer'}</Button>
    </form>
  )
}
