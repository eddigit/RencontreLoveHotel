'use client'

import type React from 'react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Mail, Save, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  createPartnerOffer,
  deletePartner,
  deletePartnerOffer,
  getPartnerDetail,
  sendPartnerEmail,
  updatePartner,
  updatePartnerOffer,
  upsertPartnerVenue,
  type PartnerDetail,
  type PartnerMailStatus
} from '@/actions/partner-actions'
import {
  AMBIANCE_LABELS,
  EMAIL_SKIP_LABELS,
  EMAIL_STATUS_LABELS,
  OFFER_STATUS_LABELS,
  PARTNER_AMBIANCES,
  PARTNER_OFFER_STATUSES,
  PARTNER_STATUSES,
  PARTNER_STATUS_LABELS,
  PARTNER_VENUE_STATUSES,
  PARTNER_VENUE_TYPES,
  VENUE_STATUS_LABELS,
  VENUE_TYPE_LABELS,
  optOutFooterText,
  partnerTemplateValues,
  renderPartnerTemplate,
  type PartnerEmailTemplate,
  type PartnerOffer
} from '@/lib/partners'
import { Feedback, Field, cardClass, controlClass, formValues, formatDate, formatDateTime, textareaClass, type FeedbackMessage } from './partner-fields'

const FAILURE = 'L’opération n’a pas abouti. Réessayez dans un instant.'
const PREVIEW_UNSUBSCRIBE = '(lien personnel de désinscription)'

export function sendBlockReason (status: PartnerMailStatus | null): string | null {
  if (!status) return 'Vérification de la configuration d’envoi…'
  if (!status.configured) return 'L’envoi est désactivé : le compte Gmail d’envoi (PARTNER_SMTP_USER / PARTNER_SMTP_PASS) n’est pas configuré sur le serveur.'
  if (status.remainingToday <= 0) return `Plafond atteint : ${status.dailyCap} emails envoyés aujourd’hui. L’envoi reprendra demain.`
  return null
}

export function describeSendOutcome (outcome: { sent: number; failed: number; skipped: number; reason?: string; details: Array<{ status: string; reason?: string; venueName: string }> }): FeedbackMessage {
  if (outcome.reason === 'smtp_unconfigured') return { kind: 'error', text: 'Envoi impossible : le compte Gmail d’envoi n’est pas configuré.' }
  if (outcome.reason === 'daily_cap') return { kind: 'error', text: 'Plafond quotidien atteint : aucun email envoyé.' }
  if (outcome.reason === 'unknown_template') return { kind: 'error', text: 'Ce modèle n’existe plus.' }
  const parts = [`${outcome.sent} envoyé${outcome.sent > 1 ? 's' : ''}`]
  if (outcome.failed) parts.push(`${outcome.failed} en échec`)
  if (outcome.skipped) {
    const reasons = Array.from(new Set(outcome.details.filter(d => d.status === 'skipped').map(d => EMAIL_SKIP_LABELS[d.reason ?? ''] ?? d.reason)))
    parts.push(`${outcome.skipped} non envoyé${outcome.skipped > 1 ? 's' : ''} (${reasons.join(', ')})`)
  }
  return { kind: outcome.sent > 0 && !outcome.failed ? 'success' : 'error', text: parts.join(' · ') + '.' }
}

type Props = {
  partnerId: string
  templates: PartnerEmailTemplate[]
  mailStatus: PartnerMailStatus | null
  onChanged: () => void
  onDeleted: () => void
  onClose: () => void
}

export function PartnerPanel ({ partnerId, templates, mailStatus, onChanged, onDeleted, onClose }: Props) {
  const [detail, setDetail] = useState<PartnerDetail | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)

  const reload = useCallback(async () => {
    try {
      const next = await getPartnerDetail(partnerId)
      if (!next) { setLoadError('Ce partenaire n’existe plus.'); return }
      setDetail(next)
      setVersion(v => v + 1)
      setLoadError(null)
    } catch {
      setLoadError('La fiche n’a pas pu être chargée.')
    }
  }, [partnerId])

  useEffect(() => { setDetail(null); reload() }, [reload])

  const refreshAll = useCallback(async () => { await reload(); onChanged() }, [reload, onChanged])

  if (loadError) {
    return <section className={cardClass} aria-label='Fiche partenaire'><p role='alert'>{loadError}</p>
      <Button type='button' variant='ghost' className='mt-3 min-h-11' onClick={onClose}>Fermer</Button></section>
  }
  if (!detail) return <section className={cardClass} aria-label='Fiche partenaire'><p role='status'>Chargement de la fiche…</p></section>

  return (
    <section aria-labelledby='partner-panel-heading' className='space-y-4'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <h3 id='partner-panel-heading' className='text-2xl font-bold'>{detail.partner.venueName}</h3>
        <Button type='button' variant='ghost' className='min-h-11' onClick={onClose}><X aria-hidden='true' />Fermer la fiche</Button>
      </div>
      <PartnerInfoForm key={`info-${version}`} detail={detail} onSaved={refreshAll} onDeleted={onDeleted} />
      <VenueForm key={`venue-${version}`} detail={detail} onSaved={reload} />
      <OffersSection key={`offers-${version}`} detail={detail} onSaved={reload} />
      <EmailSection detail={detail} templates={templates} mailStatus={mailStatus} onSent={refreshAll} />
    </section>
  )
}

function PartnerInfoForm ({ detail, onSaved, onDeleted }: { detail: PartnerDetail; onSaved: () => void; onDeleted: () => void }) {
  const p = detail.partner
  const [message, setMessage] = useState<FeedbackMessage>(null)
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  async function save (event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    try {
      const result = await updatePartner(p.id, formValues(event.currentTarget))
      if (result.ok) { setMessage({ kind: 'success', text: 'Fiche enregistrée.' }); onSaved() } else setMessage({ kind: 'error', text: result.error })
    } catch { setMessage({ kind: 'error', text: FAILURE }) } finally { setBusy(false) }
  }

  async function remove () {
    setBusy(true)
    try {
      const result = await deletePartner(p.id)
      if (result.ok) onDeleted(); else setMessage({ kind: 'error', text: result.error })
    } catch { setMessage({ kind: 'error', text: FAILURE }) } finally { setBusy(false) }
  }

  return (
    <form onSubmit={save} className={`${cardClass} space-y-4`} aria-labelledby='partner-info-heading'>
      <h4 id='partner-info-heading' className='text-lg font-bold text-[#d6bc87]'>Fiche</h4>
      <div className='grid gap-3 sm:grid-cols-2'>
        <Field label='Nom du lieu'><input name='venueName' required maxLength={160} defaultValue={p.venueName} className={controlClass} /></Field>
        <Field label='Type de lieu'>
          <select name='venueType' defaultValue={p.venueType} className={controlClass}>
            {PARTNER_VENUE_TYPES.map(type => <option key={type} value={type}>{VENUE_TYPE_LABELS[type]}</option>)}
          </select></Field>
        <Field label='Contact'><input name='contactName' maxLength={120} defaultValue={p.contactName ?? ''} className={controlClass} /></Field>
        <Field label='Email' hint={p.optedOut ? 'Cette adresse a demandé à ne plus être contactée.' : undefined}>
          <input name='email' type='email' maxLength={254} defaultValue={p.email ?? ''} className={controlClass} /></Field>
        <Field label='Téléphone'><input name='phone' type='tel' maxLength={40} defaultValue={p.phone ?? ''} className={controlClass} /></Field>
        <Field label='Ville'><input name='city' maxLength={120} defaultValue={p.city ?? ''} className={controlClass} /></Field>
        <Field label='Site web'><input name='website' maxLength={500} defaultValue={p.website ?? ''} className={controlClass} /></Field>
        <Field label='Statut'>
          <select name='status' defaultValue={p.status} className={controlClass}>
            {PARTNER_STATUSES.map(status => <option key={status} value={status}>{PARTNER_STATUS_LABELS[status]}</option>)}
          </select></Field>
        <Field label='Prochaine relance'><input name='nextFollowUpOn' type='date' defaultValue={p.nextFollowUpOn ?? ''} className={controlClass} /></Field>
        <p className='self-end text-sm text-white/65'>Dernier contact : {formatDateTime(p.lastContactedAt)}</p>
      </div>
      <Field label='Notes'><textarea name='notes' maxLength={5000} defaultValue={p.notes ?? ''} className={textareaClass} /></Field>
      <Feedback message={message} />
      <div className='flex flex-wrap gap-3'>
        <Button type='submit' disabled={busy} className='min-h-11'><Save aria-hidden='true' />Enregistrer la fiche</Button>
        {!confirmDelete
          ? <Button type='button' variant='ghost' disabled={busy} className='min-h-11 text-rose-200' onClick={() => setConfirmDelete(true)}><Trash2 aria-hidden='true' />Supprimer</Button>
          : <span className='flex flex-wrap items-center gap-2 text-sm'>
              <span>Supprimer ce partenaire, son lieu, ses offres et son historique ?</span>
              <Button type='button' disabled={busy} className='min-h-11 border-rose-300/40 text-rose-100' onClick={remove}>Oui, supprimer</Button>
              <Button type='button' variant='ghost' className='min-h-11' onClick={() => setConfirmDelete(false)}>Annuler</Button>
            </span>}
      </div>
    </form>
  )
}

function VenueForm ({ detail, onSaved }: { detail: PartnerDetail; onSaved: () => void }) {
  const venue = detail.venue
  const [message, setMessage] = useState<FeedbackMessage>(null)
  const [busy, setBusy] = useState(false)

  async function save (event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    try {
      const result = await upsertPartnerVenue(detail.partner.id, formValues(event.currentTarget))
      if (result.ok) { setMessage({ kind: 'success', text: 'Lieu enregistré.' }); onSaved() } else setMessage({ kind: 'error', text: result.error })
    } catch { setMessage({ kind: 'error', text: FAILURE }) } finally { setBusy(false) }
  }

  return (
    <form onSubmit={save} className={`${cardClass} space-y-4`} aria-labelledby='partner-venue-heading'>
      <h4 id='partner-venue-heading' className='text-lg font-bold text-[#d6bc87]'>Présentation du lieu</h4>
      <Field label='Description'><textarea name='description' maxLength={4000} defaultValue={venue?.description ?? ''} className={textareaClass} /></Field>
      <div className='grid gap-3 sm:grid-cols-2'>
        <Field label='Adresse'><input name='address' maxLength={300} defaultValue={venue?.address ?? ''} className={controlClass} /></Field>
        <Field label='Ambiance'>
          <select name='ambiance' defaultValue={venue?.ambiance ?? 'both'} className={controlClass}>
            {PARTNER_AMBIANCES.map(value => <option key={value} value={value}>{AMBIANCE_LABELS[value]}</option>)}
          </select></Field>
        <Field label='Horaires'><textarea name='openingHours' maxLength={1000} defaultValue={venue?.openingHours ?? ''} className={textareaClass} /></Field>
        <Field label='Photos' hint='Une adresse https par ligne, 12 au plus.'>
          <textarea name='photoUrls' defaultValue={(venue?.photoUrls ?? []).join('\n')} className={textareaClass} /></Field>
        <Field label='Publication'>
          <select name='status' defaultValue={venue?.status ?? 'draft'} className={controlClass}>
            {PARTNER_VENUE_STATUSES.map(value => <option key={value} value={value}>{VENUE_STATUS_LABELS[value]}</option>)}
          </select></Field>
      </div>
      <Feedback message={message} />
      <Button type='submit' disabled={busy} className='min-h-11'><Save aria-hidden='true' />Enregistrer le lieu</Button>
    </form>
  )
}

function OffersSection ({ detail, onSaved }: { detail: PartnerDetail; onSaved: () => void }) {
  return (
    <section className={`${cardClass} space-y-4`} aria-labelledby='partner-offers-heading'>
      <h4 id='partner-offers-heading' className='text-lg font-bold text-[#d6bc87]'>Offres</h4>
      {detail.offers.length === 0 && <p className='text-sm text-white/65'>Aucune offre pour l’instant.</p>}
      <ul className='space-y-3'>
        {detail.offers.map(offer => <li key={offer.id}><OfferForm partnerId={detail.partner.id} offer={offer} onSaved={onSaved} /></li>)}
      </ul>
      <details className='rounded-xl border border-white/10 p-3'>
        <summary className='flex min-h-11 cursor-pointer items-center font-semibold'>Ajouter une offre</summary>
        <div className='pt-3'><OfferForm partnerId={detail.partner.id} offer={null} onSaved={onSaved} /></div>
      </details>
    </section>
  )
}

function OfferForm ({ partnerId, offer, onSaved }: { partnerId: string; offer: PartnerOffer | null; onSaved: () => void }) {
  const [message, setMessage] = useState<FeedbackMessage>(null)
  const [busy, setBusy] = useState(false)
  const prefix = offer ? `offer-${offer.id}` : `offer-new-${partnerId}`

  async function save (event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    try {
      const values = formValues(event.currentTarget)
      const result = offer ? await updatePartnerOffer(offer.id, values) : await createPartnerOffer(partnerId, values)
      if (result.ok) { setMessage({ kind: 'success', text: offer ? 'Offre enregistrée.' : 'Offre ajoutée.' }); onSaved() } else setMessage({ kind: 'error', text: result.error })
    } catch { setMessage({ kind: 'error', text: FAILURE }) } finally { setBusy(false) }
  }

  async function remove () {
    if (!offer) return
    setBusy(true)
    try {
      const result = await deletePartnerOffer(offer.id)
      if (result.ok) onSaved(); else setMessage({ kind: 'error', text: result.error })
    } catch { setMessage({ kind: 'error', text: FAILURE }) } finally { setBusy(false) }
  }

  return (
    <form onSubmit={save} aria-label={offer ? `Offre ${offer.title}` : 'Nouvelle offre'} className='space-y-3 rounded-xl border border-white/10 p-3'>
      <div className='grid gap-3 sm:grid-cols-2'>
        <Field label='Titre'><input id={`${prefix}-title`} name='title' required maxLength={160} defaultValue={offer?.title ?? ''} className={controlClass} /></Field>
        <Field label='Code promo' hint='Lettres, chiffres, - ou _.'><input name='promoCode' maxLength={40} defaultValue={offer?.promoCode ?? ''} className={controlClass} /></Field>
        <Field label='Valable à partir du'><input name='validFrom' type='date' defaultValue={offer?.validFrom ?? ''} className={controlClass} /></Field>
        <Field label='Valable jusqu’au'><input name='validUntil' type='date' defaultValue={offer?.validUntil ?? ''} className={controlClass} /></Field>
        <Field label='Statut'>
          <select name='status' defaultValue={offer?.status ?? 'draft'} className={controlClass}>
            {PARTNER_OFFER_STATUSES.map(value => <option key={value} value={value}>{OFFER_STATUS_LABELS[value]}</option>)}
          </select></Field>
      </div>
      <Field label='Description'><textarea name='description' maxLength={2000} defaultValue={offer?.description ?? ''} className={textareaClass} /></Field>
      <Feedback message={message} />
      <div className='flex flex-wrap gap-3'>
        <Button type='submit' disabled={busy} className='min-h-11'><Save aria-hidden='true' />{offer ? 'Enregistrer l’offre' : 'Ajouter l’offre'}</Button>
        {offer && <Button type='button' variant='ghost' disabled={busy} className='min-h-11 text-rose-200' onClick={remove}><Trash2 aria-hidden='true' />Supprimer l’offre</Button>}
      </div>
    </form>
  )
}

function EmailSection ({ detail, templates, mailStatus, onSent }: { detail: PartnerDetail; templates: PartnerEmailTemplate[]; mailStatus: PartnerMailStatus | null; onSent: () => void }) {
  const p = detail.partner
  const [templateKey, setTemplateKey] = useState(templates[0]?.key ?? '')
  const [message, setMessage] = useState<FeedbackMessage>(null)
  const [busy, setBusy] = useState(false)
  const template = templates.find(t => t.key === templateKey) ?? templates[0]

  const preview = useMemo(() => {
    if (!template) return null
    const values = partnerTemplateValues(p, PREVIEW_UNSUBSCRIBE)
    return {
      subject: renderPartnerTemplate(template.subject, values),
      body: `${renderPartnerTemplate(template.body, values).trim()}\n\n${optOutFooterText(PREVIEW_UNSUBSCRIBE)}`
    }
  }, [template, p])

  const blocked = sendBlockReason(mailStatus)
    ?? (!p.email ? 'Ce partenaire n’a pas d’adresse email.' : null)
    ?? (p.optedOut ? 'Cette adresse a demandé à ne plus être contactée.' : null)
    ?? (!template ? 'Aucun modèle disponible.' : null)

  async function send () {
    if (!template) return
    setBusy(true)
    try {
      const result = await sendPartnerEmail(p.id, template.key)
      if (result.ok) { setMessage(describeSendOutcome(result.value)); onSent() } else setMessage({ kind: 'error', text: result.error })
    } catch { setMessage({ kind: 'error', text: FAILURE }) } finally { setBusy(false) }
  }

  return (
    <section className={`${cardClass} space-y-4`} aria-labelledby='partner-email-heading'>
      <h4 id='partner-email-heading' className='text-lg font-bold text-[#d6bc87]'>Email</h4>
      <Field label='Modèle'>
        <select value={template?.key ?? ''} onChange={event => setTemplateKey(event.target.value)} className={controlClass}>
          {templates.map(t => <option key={t.key} value={t.key}>{t.name}</option>)}
        </select></Field>
      {preview && <div className='rounded-xl border border-white/10 bg-black/20 p-4' aria-label='Aperçu du message'>
        <p className='text-sm text-white/65'>À : {p.email ?? '—'}</p>
        <p className='mt-1 font-semibold'>Objet : {preview.subject}</p>
        <p className='mt-3 whitespace-pre-wrap break-words text-sm leading-6'>{preview.body}</p>
      </div>}
      {blocked && <p role='status' className='text-sm text-amber-100'>{blocked}</p>}
      <Feedback message={message} />
      <Button type='button' disabled={busy || Boolean(blocked)} className='min-h-11' onClick={send}><Mail aria-hidden='true' />{busy ? 'Envoi…' : 'Envoyer cet email'}</Button>
      <div>
        <h5 className='mb-2 font-semibold'>Historique</h5>
        {detail.emails.length === 0
          ? <p className='text-sm text-white/65'>Aucun email pour l’instant.</p>
          : <ul className='space-y-2 text-sm'>
              {detail.emails.map(entry => <li key={entry.id} className='rounded-xl border border-white/10 px-3 py-2'>
                <span className='font-semibold'>{EMAIL_STATUS_LABELS[entry.status]}</span>
                {' · '}{formatDateTime(entry.sentAt)}{' · '}{templates.find(t => t.key === entry.templateKey)?.name ?? entry.templateKey ?? '—'}
                {entry.subject && <span className='block text-white/70'>{entry.subject}</span>}
                {entry.error && <span className='block text-white/60'>{EMAIL_SKIP_LABELS[entry.error] ?? entry.error}</span>}
              </li>)}
            </ul>}
      </div>
      <p className='text-xs text-white/55'>Relance prévue : {formatDate(p.nextFollowUpOn)}</p>
    </section>
  )
}
