'use client'

import type React from 'react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ExternalLink, Mail, Plus, Save, Trash2, Wand2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  addPartnerInteraction,
  createPartnerOffer,
  deletePartner,
  deletePartnerInteraction,
  deletePartnerOffer,
  getPartnerDetail,
  sendPartnerEmail,
  updatePartner,
  updatePartnerOffer,
  updatePartnerShowcase,
  upsertPartnerVenue,
  type PartnerDetail,
  type PartnerMailStatus
} from '@/actions/partner-actions'
import {
  AMBIANCE_LABELS,
  CONTACT_CHANNEL_LABELS,
  EMAIL_SKIP_LABELS,
  EMAIL_STATUS_LABELS,
  OFFER_STATUS_LABELS,
  PARTNER_AMBIANCES,
  PARTNER_CONTACT_CHANNELS,
  PARTNER_LOST_STATUSES,
  PARTNER_OFFER_STATUSES,
  PARTNER_POSSIBLE_OFFERS,
  PARTNER_PRIORITIES,
  PARTNER_SCOPES,
  PARTNER_SCOPE_LABELS,
  PARTNER_STATUSES,
  PARTNER_STATUS_LABELS,
  POSSIBLE_OFFER_LABELS,
  PRIORITY_LABELS,
  PARTNER_VENUE_STATUSES,
  PARTNER_VENUE_TYPES,
  VENUE_STATUS_LABELS,
  VENUE_TYPE_LABELS,
  PARTNER_FEATURED_RANK_MAX,
  PARTNER_SHOWCASE_PATH,
  PARTNER_SLUG_MAX,
  isOfferVisibleToMembers,
  isValidPartnerSlug,
  optOutFooterText,
  parisDate,
  safePhotoUrl,
  slugifyPartnerName,
  partnerTemplateValues,
  renderPartnerTemplate,
  type PartnerEmailTemplate,
  type PartnerOffer,
  type PartnerStatus
} from '@/lib/partners'
import { PartnerCard } from '@/components/partner-showcase/partner-cards'
import { PhotoUploadButton } from './photo-upload-button'
import { PartnerReportForm } from './partner-report'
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
      <ShowcaseForm key={`showcase-${version}`} detail={detail} onSaved={reload} />
      <PartnerReportForm key={`report-${version}`} partnerId={detail.partner.id} detail={detail} />
      <InteractionsSection key={`interactions-${version}`} detail={detail} onSaved={refreshAll} />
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
  const [status, setStatus] = useState<PartnerStatus>(p.status)
  const lost = PARTNER_LOST_STATUSES.includes(status)
  const concluded = status === 'partner'

  async function save (event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const values = formValues(form)
    values.possibleOffers = new FormData(form).getAll('possibleOffers').map(String).join(',')
    setBusy(true)
    try {
      const result = await updatePartner(p.id, values)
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
    <form onSubmit={save} className={`${cardClass} space-y-5`} aria-labelledby='partner-info-heading'>
      <h4 id='partner-info-heading' className='text-lg font-bold text-[#d6bc87]'>Fiche</h4>

      <fieldset className='space-y-3'>
        <legend className='mb-2 font-semibold'>Établissement</legend>
        <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-3'>
          <Field label='Nom du lieu'><input name='venueName' required maxLength={160} defaultValue={p.venueName} className={controlClass} /></Field>
          <Field label='Type de lieu'>
            <select name='venueType' defaultValue={p.venueType} className={controlClass}>
              {PARTNER_VENUE_TYPES.map(type => <option key={type} value={type}>{VENUE_TYPE_LABELS[type]}</option>)}
            </select></Field>
          <Field label='Catégorie' hint='Libellé libre, par exemple « Club libertin ».'><input name='category' maxLength={160} defaultValue={p.category ?? ''} className={controlClass} /></Field>
          <Field label='Sous-catégorie'><input name='subcategory' maxLength={160} defaultValue={p.subcategory ?? ''} className={controlClass} /></Field>
          <Field label='Enseigne / groupe'><input name='brandGroup' maxLength={120} defaultValue={p.brandGroup ?? ''} className={controlClass} /></Field>
          <Field label='Site distinct'><input name='siteLabel' maxLength={120} defaultValue={p.siteLabel ?? ''} className={controlClass} /></Field>
          <Field label='Adresse'><input name='address' maxLength={300} defaultValue={p.address ?? ''} className={controlClass} /></Field>
          <Field label='Code postal' hint={p.arrondissement ? `Arrondissement : ${formatArrondissement(p.arrondissement)}` : 'L’arrondissement se déduit d’un code 750xx.'}>
            <input name='postalCode' inputMode='numeric' pattern='[0-9]{5}' maxLength={5} defaultValue={p.postalCode ?? ''} className={controlClass} /></Field>
          <Field label='Ville'><input name='city' maxLength={120} defaultValue={p.city ?? ''} className={controlClass} /></Field>
          <Field label='Quartier'><input name='district' maxLength={120} defaultValue={p.district ?? ''} className={controlClass} /></Field>
          <Field label='Périmètre'>
            <select name='scope' defaultValue={p.scope ?? ''} className={controlClass}>
              <option value=''>Non renseigné</option>
              {PARTNER_SCOPES.map(scope => <option key={scope} value={scope}>{PARTNER_SCOPE_LABELS[scope]}</option>)}
            </select></Field>
          <Field label='Priorité'>
            <select name='priority' defaultValue={p.priority ? String(p.priority) : ''} className={controlClass}>
              <option value=''>Non renseignée</option>
              {PARTNER_PRIORITIES.map(value => <option key={value} value={value}>{PRIORITY_LABELS[value]}</option>)}
            </select></Field>
        </div>
        <fieldset>
          <legend className='mb-1 text-sm font-semibold'>Offre envisageable</legend>
          <div className='flex flex-wrap gap-x-4'>
            {PARTNER_POSSIBLE_OFFERS.map(offer => <label key={offer} className='flex min-h-11 items-center gap-2 text-sm'>
              <input type='checkbox' name='possibleOffers' value={offer} defaultChecked={p.possibleOffers.includes(offer)} className='h-5 w-5 accent-[#d6bc87]' />
              {POSSIBLE_OFFER_LABELS[offer]}
            </label>)}
          </div>
        </fieldset>
      </fieldset>

      <fieldset className='space-y-3'>
        <legend className='mb-2 font-semibold'>Contacts et sources</legend>
        <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-3'>
          <Field label='Contact'><input name='contactName' maxLength={120} defaultValue={p.contactName ?? ''} className={controlClass} /></Field>
          <Field label='Service ou interlocuteur à demander'><input name='contactRole' maxLength={160} defaultValue={p.contactRole ?? ''} className={controlClass} /></Field>
          <Field label='Email' hint={p.optedOut ? 'Cette adresse a demandé à ne plus être contactée.' : undefined}>
            <input name='email' type='email' maxLength={254} defaultValue={p.email ?? ''} className={controlClass} /></Field>
          <Field label='Téléphone'><input name='phone' type='tel' maxLength={40} defaultValue={p.phone ?? ''} className={controlClass} /></Field>
          <Field label='Site web'><input name='website' maxLength={500} defaultValue={p.website ?? ''} className={controlClass} /></Field>
          <Field label='Formulaire de contact'><input name='contactFormUrl' maxLength={500} defaultValue={p.contactFormUrl ?? ''} className={controlClass} /></Field>
          <Field label='Source principale'><input name='sourceUrl' maxLength={500} defaultValue={p.sourceUrl ?? ''} className={controlClass} /></Field>
          <Field label='Niveau de source'><input name='sourceLevel' maxLength={120} defaultValue={p.sourceLevel ?? ''} className={controlClass} /></Field>
          <Field label='Vérifié le'><input name='verifiedOn' type='date' defaultValue={p.verifiedOn ?? ''} className={controlClass} /></Field>
        </div>
        {p.sourceNote && <div className='rounded-xl border border-white/10 bg-black/20 p-3 text-sm'>
          <p className='font-semibold'>Note du fichier importé</p>
          <p className='mt-1 whitespace-pre-wrap break-words text-white/75'>{p.sourceNote}</p>
          <p className='mt-1 text-xs text-white/55'>Mise à jour par l’import ; vos propres notes restent dans le champ Notes.</p>
        </div>}
      </fieldset>

      <fieldset className='space-y-3'>
        <legend className='mb-2 font-semibold'>Suivi de prospection</legend>
        <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-3'>
          <Field label='Responsable'><input name='owner' maxLength={120} defaultValue={p.owner ?? ''} className={controlClass} /></Field>
          <Field label='Statut'>
            <select name='status' value={status} onChange={event => setStatus(event.target.value as PartnerStatus)} className={controlClass}>
              {PARTNER_STATUSES.map(value => <option key={value} value={value}>{PARTNER_STATUS_LABELS[value]}</option>)}
            </select></Field>
          <Field label='Prochaine action'><input name='nextAction' maxLength={300} defaultValue={p.nextAction ?? ''} className={controlClass} /></Field>
          <Field label='Échéance de relance'><input name='nextFollowUpOn' type='date' defaultValue={p.nextFollowUpOn ?? ''} className={controlClass} /></Field>
          <Field label='Date du RDV'><input name='meetingOn' type='date' defaultValue={p.meetingOn ?? ''} className={controlClass} /></Field>
          <p className='self-end text-sm text-white/65'>
            Dernier contact : {formatDateTime(p.lastContactedAt)}{p.lastContactChannel ? ` (${CONTACT_CHANNEL_LABELS[p.lastContactChannel]})` : ''}
          </p>
        </div>
        <Field label='Compte rendu du RDV'><textarea name='meetingReport' maxLength={5000} defaultValue={p.meetingReport ?? ''} className={textareaClass} /></Field>
        {lost && <Field label='Motif de refus ou de perte' hint='Obligatoire pour « Non intéressé » et « Sans suite ».'>
          <textarea name='lossReason' required maxLength={1000} defaultValue={p.lossReason ?? ''} className={textareaClass} /></Field>}
        {!lost && p.lossReason && <input type='hidden' name='lossReason' value={p.lossReason} />}
        {concluded
          ? <fieldset className='rounded-xl border border-[#d6bc87]/40 p-3'>
              <legend className='px-1 text-sm font-semibold text-[#d6bc87]'>Partenariat conclu</legend>
              <div className='grid gap-3 sm:grid-cols-2'>
                <Field label='Date d’accord'><input name='agreementOn' type='date' required defaultValue={p.agreementOn ?? ''} className={controlClass} /></Field>
                <Field label='Formule retenue'><input name='agreementFormula' required maxLength={300} defaultValue={p.agreementFormula ?? ''} className={controlClass} /></Field>
                <Field label='Référent du partenaire'><input name='partnerReferent' maxLength={160} defaultValue={p.partnerReferent ?? ''} className={controlClass} /></Field>
                <Field label='Date de revue'><input name='reviewOn' type='date' defaultValue={p.reviewOn ?? ''} className={controlClass} /></Field>
              </div>
            </fieldset>
          : <>
              {/* Kept when the status moves away from « Partenariat conclu ». */}
              {p.agreementOn && <input type='hidden' name='agreementOn' value={p.agreementOn} />}
              {p.agreementFormula && <input type='hidden' name='agreementFormula' value={p.agreementFormula} />}
              {p.partnerReferent && <input type='hidden' name='partnerReferent' value={p.partnerReferent} />}
              {p.reviewOn && <input type='hidden' name='reviewOn' value={p.reviewOn} />}
            </>}
        <label className='flex min-h-11 items-center gap-3 text-sm font-semibold'>
          <input type='checkbox' name='contactOpposed' defaultChecked={p.contactOpposed} className='h-5 w-5 accent-[#d6bc87]' />
          Opposition au contact : ne plus écrire à cet établissement
        </label>
      </fieldset>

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

function InteractionsSection ({ detail, onSaved }: { detail: PartnerDetail; onSaved: () => void }) {
  const [message, setMessage] = useState<FeedbackMessage>(null)
  const [busy, setBusy] = useState(false)

  async function add (event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    setBusy(true)
    try {
      const result = await addPartnerInteraction(detail.partner.id, formValues(form))
      if (result.ok) { form.reset(); setMessage({ kind: 'success', text: 'Échange ajouté à l’historique.' }); onSaved() } else setMessage({ kind: 'error', text: result.error })
    } catch { setMessage({ kind: 'error', text: FAILURE }) } finally { setBusy(false) }
  }

  async function remove (id: string) {
    setBusy(true)
    try {
      const result = await deletePartnerInteraction(id)
      if (result.ok) onSaved(); else setMessage({ kind: 'error', text: result.error })
    } catch { setMessage({ kind: 'error', text: FAILURE }) } finally { setBusy(false) }
  }

  return (
    <section className={`${cardClass} space-y-4`} aria-labelledby='partner-interactions-heading'>
      <h4 id='partner-interactions-heading' className='text-lg font-bold text-[#d6bc87]'>Historique des échanges</h4>
      <form onSubmit={add} aria-label='Ajouter un échange' className='space-y-3'>
        <div className='grid gap-3 sm:grid-cols-2'>
          <Field label='Date et heure' hint='Laissez vide pour maintenant.'><input name='occurredAt' type='datetime-local' className={controlClass} /></Field>
          <Field label='Canal'>
            <select name='channel' defaultValue='phone' className={controlClass}>
              {PARTNER_CONTACT_CHANNELS.map(channel => <option key={channel} value={channel}>{CONTACT_CHANNEL_LABELS[channel]}</option>)}
            </select></Field>
        </div>
        <Field label='Résumé'><textarea name='summary' required maxLength={4000} className={textareaClass} /></Field>
        <Feedback message={message} />
        <Button type='submit' disabled={busy} className='min-h-11'><Plus aria-hidden='true' />Ajouter l’échange</Button>
      </form>
      {detail.interactions.length === 0
        ? <p className='text-sm text-white/65'>Aucun échange consigné pour l’instant.</p>
        : <ul className='space-y-2 text-sm'>
            {detail.interactions.map(entry => <li key={entry.id} className='flex flex-wrap items-start gap-3 rounded-xl border border-white/10 px-3 py-2'>
              <div className='min-w-0 flex-1'>
                <p className='font-semibold'>{formatDateTime(entry.occurredAt)} · {CONTACT_CHANNEL_LABELS[entry.channel]}</p>
                <p className='whitespace-pre-wrap break-words text-white/75'>{entry.summary}</p>
              </div>
              <Button type='button' variant='ghost' disabled={busy} className='min-h-11 text-rose-200' onClick={() => remove(entry.id)} aria-label={`Supprimer l’échange du ${formatDateTime(entry.occurredAt)}`}>
                <Trash2 aria-hidden='true' />
              </Button>
            </li>)}
          </ul>}
    </section>
  )
}

export function formatArrondissement (value: number | null) {
  if (!value) return '—'
  return value === 1 ? '1er' : `${value}e`
}

function VenueForm ({ detail, onSaved }: { detail: PartnerDetail; onSaved: () => void }) {
  const venue = detail.venue
  const [message, setMessage] = useState<FeedbackMessage>(null)
  const [busy, setBusy] = useState(false)
  const [photos, setPhotos] = useState((venue?.photoUrls ?? []).join('\n'))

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
        <Field label='Photos' hint='Envoyez des photos ou collez une adresse https par ligne, 12 au plus. Pensez à enregistrer le lieu.'>
          <span className='flex flex-col gap-2'>
            <textarea name='photoUrls' value={photos} onChange={event => setPhotos(event.target.value)} className={textareaClass} />
            <PhotoUploadButton multiple label='Envoyer des photos' onUploaded={urls => setPhotos(current => [...current.split('\n').map(line => line.trim()).filter(Boolean), ...urls].slice(0, 12).join('\n'))} />
          </span></Field>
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

/** « Vitrine membres »: what signed-in members see on /partenaires. */
function ShowcaseForm ({ detail, onSaved }: { detail: PartnerDetail; onSaved: () => void }) {
  const p = detail.partner
  const saved = detail.showcase
  const [message, setMessage] = useState<FeedbackMessage>(null)
  const [busy, setBusy] = useState(false)
  const [featured, setFeatured] = useState(saved.featured)
  const [slug, setSlug] = useState(saved.publicSlug ?? slugifyPartnerName(p.venueName))
  const [headline, setHeadline] = useState(saved.headline ?? '')
  const [cover, setCover] = useState(saved.coverPhotoUrl ?? '')

  const published = detail.venue?.status === 'published'
  const today = parisDate()
  const visibleOffers = detail.offers.filter(offer => isOfferVisibleToMembers(offer, today))
  const slugOk = isValidPartnerSlug(slug)
  const savedSlug = saved.publicSlug
  const visible = published && Boolean(savedSlug)

  async function save (event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    try {
      const result = await updatePartnerShowcase(p.id, formValues(event.currentTarget))
      if (result.ok) { setMessage({ kind: 'success', text: 'Vitrine enregistrée.' }); onSaved() } else setMessage({ kind: 'error', text: result.error })
    } catch { setMessage({ kind: 'error', text: FAILURE }) } finally { setBusy(false) }
  }

  const preview = {
    slug: slugOk ? slug : 'apercu',
    name: p.venueName,
    category: p.category || VENUE_TYPE_LABELS[p.venueType],
    headline: headline.trim() || null,
    coverPhotoUrl: safePhotoUrl(cover) ?? (detail.venue?.photoUrls ?? []).map(safePhotoUrl).find(Boolean) ?? null,
    arrondissement: p.arrondissement,
    city: p.city,
    featured,
    dealTitle: visibleOffers[0]?.title ?? null
  }

  return (
    <form onSubmit={save} className={`${cardClass} space-y-4`} aria-labelledby='partner-showcase-heading'>
      <h4 id='partner-showcase-heading' className='text-lg font-bold text-[#d6bc87]'>Vitrine membres</h4>
      <p className='text-sm text-white/70'>
        Ce que les membres connectés voient sur la page « Nos partenaires ». Le lieu n’y apparaît qu’une fois sa présentation
        publiée et son adresse publique enregistrée ; seules les offres actives et en cours de validité sont montrées.
      </p>
      <div className='grid gap-3 sm:grid-cols-2'>
        <label className='flex min-h-11 items-center gap-3 text-sm font-semibold'>
          <input type='checkbox' name='featured' checked={featured} onChange={event => setFeatured(event.target.checked)} className='h-5 w-5 accent-[#d6bc87]' />
          À la une
        </label>
        <Field label='Rang à la une' hint={`1 en premier, jusqu’à ${PARTNER_FEATURED_RANK_MAX}.`}>
          <input name='featuredRank' type='number' min={1} max={PARTNER_FEATURED_RANK_MAX} step={1} disabled={!featured}
            defaultValue={saved.featuredRank ?? ''} className={controlClass} /></Field>
        <Field label='Adresse publique' hint={`${PARTNER_SHOWCASE_PATH}/${slug || '…'} — minuscules sans accent, chiffres et tirets.`}>
          <span className='flex gap-2'>
            <input name='publicSlug' maxLength={PARTNER_SLUG_MAX} value={slug} onChange={event => setSlug(event.target.value.toLowerCase())}
              aria-invalid={slug !== '' && !slugOk} className={controlClass} />
            <Button type='button' variant='ghost' className='min-h-11 shrink-0' onClick={() => setSlug(slugifyPartnerName(p.venueName))}
              aria-label='Proposer une adresse à partir du nom'><Wand2 aria-hidden='true' /></Button>
          </span></Field>
        <Field label='Accroche' hint='Une ligne, 160 caractères au plus.'>
          <input name='headline' maxLength={160} value={headline} onChange={event => setHeadline(event.target.value)} className={controlClass} /></Field>
        <Field label='Photo de couverture' hint='Adresse https. Sans couverture, la première photo du lieu est utilisée.' className='sm:col-span-2'>
          <span className='flex flex-col gap-2'>
            <input name='coverPhotoUrl' type='url' maxLength={500} value={cover} onChange={event => setCover(event.target.value)} className={controlClass} />
            <PhotoUploadButton label='Envoyer la photo de couverture' onUploaded={urls => setCover(urls[0])} />
          </span></Field>
      </div>

      <div className='space-y-2 rounded-xl border border-white/10 bg-black/20 p-3 text-sm' aria-label='État de la vitrine'>
        <p>{visible ? 'Visible par les membres.' : 'Non visible par les membres pour l’instant.'}</p>
        {!published && <p className='text-amber-100'>La présentation du lieu est en brouillon : publiez-la pour l’afficher.</p>}
        {!savedSlug && <p className='text-amber-100'>Enregistrez une adresse publique pour créer la fiche membre.</p>}
        <p className='text-white/70'>
          {visibleOffers.length === 0
            ? 'Aucune offre active et en cours de validité : la fiche n’affichera pas d’avantage.'
            : `${visibleOffers.length} offre${visibleOffers.length > 1 ? 's' : ''} visible${visibleOffers.length > 1 ? 's' : ''} aujourd’hui.`}
        </p>
        {savedSlug && <a href={`${PARTNER_SHOWCASE_PATH}/${savedSlug}`} target='_blank' rel='noopener noreferrer'
          className='inline-flex min-h-11 items-center gap-2 font-semibold text-[#d6bc87] underline-offset-4 hover:underline'>
          Ouvrir la fiche membre <ExternalLink className='h-4 w-4' aria-hidden='true' /><span className='sr-only'>(nouvel onglet)</span>
        </a>}
      </div>

      <div className='max-w-sm' aria-label='Aperçu de la carte membre'>
        <p className='mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-white/55'>Aperçu</p>
        <div inert>
          <PartnerCard card={preview} prominent={featured} />
        </div>
      </div>

      <Feedback message={message} />
      <Button type='submit' disabled={busy} className='min-h-11'><Save aria-hidden='true' />Enregistrer la vitrine</Button>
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
    ?? (p.contactOpposed ? 'Opposition au contact enregistrée : aucun email ne sera envoyé.' : null)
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
