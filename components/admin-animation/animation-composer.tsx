'use client'

import { RENEWAL_FLYER } from '@/lib/renewal-flyer'
import { AdminFlyer, uploadFlyer } from '@/components/admin-flyer'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Mail, MessageSquare, Send, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  previewAnimationAudience,
  sendAnimationMessage,
  type AnimationPreview,
  type AnimationSendResult
} from '@/actions/animation-actions'
import {
  ANIMATION_AUDIENCES,
  ANIMATION_EMAIL_CAP,
  ANIMATION_TEMPLATES,
  EMAIL_EXCLUSION_LABELS,
  findAnimationTemplate,
  type AnimationAudience,
  type AnimationChannel
} from '@/lib/animation-templates'

const fieldClass = 'block min-h-11 w-full rounded-xl border border-white/20 bg-[#1c1d20] px-3 py-2 text-base text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d6bc87]'
const panelClass = 'rounded-2xl border border-white/10 bg-white/[.04] p-5'
const optionClass = 'flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-white/10 p-3 has-[:checked]:border-[#d6bc87]/60 has-[:checked]:bg-white/[.06]'

const formatCount = (value: number) => value.toLocaleString('fr-FR')
const plural = (value: number, one: string, many: string) => `${formatCount(value)} ${value > 1 ? many : one}`

export function AnimationComposer () {
  const router = useRouter()
  const firstTemplate = ANIMATION_TEMPLATES[0]
  const [audience, setAudience] = useState<AnimationAudience>('all')
  const [templateId, setTemplateId] = useState(firstTemplate.id)
  const [title, setTitle] = useState(firstTemplate.title)
  const [body, setBody] = useState(firstTemplate.body)
  const [flyer, setFlyer] = useState<File | null>(null)
  const [channels, setChannels] = useState<Record<AnimationChannel, boolean>>({ internal: true, email: false })
  const [preview, setPreview] = useState<AnimationPreview | null>(null)
  const [previewError, setPreviewError] = useState(false)
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState<AnimationSendResult | null>(null)

  const template = findAnimationTemplate(templateId) ?? firstTemplate
  const emailAllowed = template.channels.includes('email')
  const smtpAvailable = preview?.smtpAvailable !== false
  const emailPossible = emailAllowed && smtpAvailable
  const wantsInternal = channels.internal
  const wantsEmail = channels.email && emailPossible
  const textValid = title.trim().length >= 3 && body.trim().length >= 8

  useEffect(() => {
    let cancelled = false
    setLoadingPreview(true)
    setPreviewError(false)
    previewAnimationAudience({ audience, templateId })
      .then(next => { if (!cancelled) setPreview(next) })
      .catch(() => { if (!cancelled) { setPreview(null); setPreviewError(true) } })
      .finally(() => { if (!cancelled) setLoadingPreview(false) })
    return () => { cancelled = true }
  }, [audience, templateId])

  function chooseTemplate (id: string) {
    const next = findAnimationTemplate(id)
    if (!next) return
    setTemplateId(next.id)
    setTitle(next.title)
    setBody(next.body)
    if (!next.channels.includes('email')) setChannels(current => ({ ...current, email: false }))
    setConfirming(false)
  }

  function chooseAudience (id: AnimationAudience) {
    setAudience(id)
    setConfirming(false)
  }

  function toggleChannel (channel: AnimationChannel, checked: boolean) {
    setChannels(current => ({ ...current, [channel]: checked }))
    setConfirming(false)
  }

  async function confirmSend () {
    const selected: AnimationChannel[] = []
    if (wantsInternal) selected.push('internal')
    if (wantsEmail) selected.push('email')
    setSending(true)
    setResult(null)
    try {
      const outcome = await sendAnimationMessage({ audience, templateId, title, body, flyer: wantsInternal ? await uploadFlyer(flyer) : undefined, channels: selected })
      setResult(outcome)
      if (outcome.status === 'done') {
        setFlyer(null)
        setConfirming(false)
        router.refresh()
        previewAnimationAudience({ audience, templateId }).then(setPreview).catch(() => {})
      }
    } catch {
      setResult({ status: 'error', message: 'L’envoi n’a pas pu être lancé. Rien n’a été envoyé.' })
    } finally {
      setSending(false)
    }
  }

  const audienceLabel = ANIMATION_AUDIENCES.find(item => item.id === audience)?.label ?? ''
  const internalCount = preview?.internalCount ?? 0
  const emailCount = preview?.email.willSend ?? 0
  const emailExcluded = preview?.email.excluded ?? 0
  const canReview = Boolean(preview) && !loadingPreview && textValid && (wantsInternal || wantsEmail) &&
    ((wantsInternal && internalCount > 0) || (wantsEmail && emailCount > 0))

  return (
    <div className='space-y-6'>
      <section aria-labelledby='animation-step-audience' className={panelClass}>
        <h3 id='animation-step-audience' className='mb-1 flex items-center gap-2 text-lg font-bold'>
          <Users aria-hidden='true' className='h-5 w-5 text-[#d6bc87]' /> 1. À qui écrire
        </h3>
        <p className='mb-4 text-sm text-white/70'>Les comptes bannis ou désactivés ne reçoivent jamais rien.</p>
        <fieldset>
          <legend className='sr-only'>Public</legend>
          <div className='grid gap-2 sm:grid-cols-2 lg:grid-cols-3'>
            {ANIMATION_AUDIENCES.map(item => (
              <label key={item.id} className={optionClass}>
                <input
                  type='radio'
                  name='animation-audience'
                  value={item.id}
                  checked={audience === item.id}
                  onChange={() => chooseAudience(item.id)}
                  className='mt-1 h-5 w-5 accent-[#d6bc87]'
                />
                <span>
                  <span className='block font-semibold'>{item.label}</span>
                  <span className='block text-sm text-white/65'>{item.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </section>

      <section aria-labelledby='animation-step-template' className={panelClass}>
        <h3 id='animation-step-template' className='mb-4 flex items-center gap-2 text-lg font-bold'>
          <MessageSquare aria-hidden='true' className='h-5 w-5 text-[#d6bc87]' /> 2. Le message
        </h3>
        <div className='space-y-4'>
          <label className='block space-y-1 text-sm font-semibold'>
            <span>Modèle</span>
            <select value={templateId} onChange={event => chooseTemplate(event.target.value)} className={fieldClass}>
              {ANIMATION_TEMPLATES.map(item => (
                <option key={item.id} value={item.id}>
                  {item.label}{item.channels.includes('email') ? '' : ' (message interne uniquement)'}
                </option>
              ))}
            </select>
          </label>
          <label className='block space-y-1 text-sm font-semibold'>
            <span>Titre (objet de l’e-mail)</span>
            <input
              value={title}
              maxLength={180}
              onChange={event => { setTitle(event.target.value); setConfirming(false) }}
              className={fieldClass}
              required
            />
          </label>
          <label className='block space-y-1 text-sm font-semibold'>
            <span>Texte</span>
            <textarea
              value={body}
              maxLength={2000}
              rows={12}
              onChange={event => { setBody(event.target.value); setConfirming(false) }}
              className={fieldClass}
              required
            />
            <span className='block font-normal text-white/60'>{body.length} / 2000 caractères. Le texte est modifiable avant l’envoi.</span>
          </label>
          {template.id === 'renewal' && (wantsEmail || (wantsInternal && !flyer)) && <img src={RENEWAL_FLYER.url} alt="Flyer Love Hotel Rencontre devient Joug Rencontre" className="w-full max-w-sm rounded-lg" />}
          {wantsInternal && <AdminFlyer file={flyer} onChange={value => { setFlyer(value); setConfirming(false) }} />}
          {!textValid && <p role='alert' className='text-sm text-rose-200'>Le titre et le texte sont requis.</p>}
        </div>
      </section>

      <section aria-labelledby='animation-step-channel' className={panelClass}>
        <h3 id='animation-step-channel' className='mb-4 flex items-center gap-2 text-lg font-bold'>
          <Mail aria-hidden='true' className='h-5 w-5 text-[#d6bc87]' /> 3. Par quel canal
        </h3>
        <fieldset className='grid gap-2 sm:grid-cols-2'>
          <legend className='sr-only'>Canaux</legend>
          <label className={optionClass}>
            <input
              type='checkbox'
              checked={channels.internal}
              onChange={event => toggleChannel('internal', event.target.checked)}
              className='mt-1 h-5 w-5 accent-[#d6bc87]'
            />
            <span>
              <span className='block font-semibold'>Message interne</span>
              <span className='block text-sm text-white/65'>Dans la messagerie du site, avec une notification.</span>
            </span>
          </label>
          <label className={`${optionClass} ${emailPossible ? '' : 'cursor-not-allowed opacity-60'}`}>
            <input
              type='checkbox'
              checked={wantsEmail}
              disabled={!emailPossible}
              onChange={event => toggleChannel('email', event.target.checked)}
              className='mt-1 h-5 w-5 accent-[#d6bc87]'
            />
            <span>
              <span className='block font-semibold'>E-mail</span>
              <span className='block text-sm text-white/65'>
                {!emailAllowed
                  ? 'Ce modèle demande l’accord : il ne part pas par e-mail.'
                  : !smtpAvailable
                      ? 'L’envoi d’e-mails n’est pas configuré sur ce serveur.'
                      : 'Seulement aux membres qui ont accepté les actualités par e-mail.'}
              </span>
            </span>
          </label>
        </fieldset>

        <div className='mt-5' aria-live='polite'>
          {loadingPreview && <p role='status' className='text-sm text-white/70'>Calcul des destinataires…</p>}
          {previewError && <p role='alert' className='text-sm text-rose-200'>Le nombre de destinataires n’a pas pu être calculé. Réessayez dans un instant.</p>}
          {preview && !loadingPreview && (
            <div className='grid gap-3 md:grid-cols-2'>
              <div className='rounded-xl border border-white/10 p-4'>
                <p className='text-2xl font-bold text-[#d6bc87]'>{formatCount(preview.internalCount)}</p>
                <p className='text-sm text-white/70'>{preview.internalCount > 1 ? 'membres recevront' : 'membre recevra'} le message interne</p>
              </div>
              <div className='rounded-xl border border-white/10 p-4'>
                <p className='text-2xl font-bold text-[#d6bc87]'>{preview.emailAllowedForTemplate ? formatCount(preview.email.willSend) : '0'}</p>
                <p className='text-sm text-white/70'>{preview.email.willSend > 1 ? 'membres recevront' : 'membre recevra'} l’e-mail s’il est choisi</p>
                {preview.emailAllowedForTemplate && preview.email.excluded > 0 && (
                  <div className='mt-3 text-sm'>
                    <p className='font-semibold'>{plural(preview.email.excluded, 'membre exclu', 'membres exclus')} de l’e-mail :</p>
                    <ul className='mt-1 list-disc space-y-0.5 pl-5 text-white/75'>
                      {Object.entries(preview.email.reasons).map(([reason, count]) => (
                        <li key={reason}>{formatCount(count)} : {EMAIL_EXCLUSION_LABELS[reason] ?? reason}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {preview.email.reasons.over_cap ? (
                  <p className='mt-2 text-sm text-white/70'>Un envoi est limité à {ANIMATION_EMAIL_CAP} e-mails. Relancez le même modèle plus tard pour écrire aux suivants : ceux déjà servis sont sautés.</p>
                ) : null}
              </div>
            </div>
          )}
        </div>
      </section>

      <section aria-labelledby='animation-step-confirm' className={panelClass}>
        <h3 id='animation-step-confirm' className='mb-4 flex items-center gap-2 text-lg font-bold'>
          <Send aria-hidden='true' className='h-5 w-5 text-[#d6bc87]' /> 4. Vérifier et envoyer
        </h3>
        {!confirming ? (
          <Button type='button' size='lg' disabled={!canReview} onClick={() => { setResult(null); setConfirming(true) }}>
            Vérifier l’envoi
          </Button>
        ) : (
          <div className='space-y-4'>
            <div role='alert' className='rounded-xl border border-[#d6bc87]/40 p-4 text-base'>
              <p className='font-semibold'>Vous allez envoyer « {title.trim()} » à : {audienceLabel.toLowerCase()}.</p>
              <ul className='mt-2 list-disc space-y-1 pl-5'>
                {wantsInternal && <li>{plural(internalCount, 'message interne', 'messages internes')}</li>}
                {wantsEmail && <li>{plural(emailCount, 'e-mail', 'e-mails')} ; {plural(emailExcluded, 'membre ne recevra', 'membres ne recevront')} pas d’e-mail</li>}
              </ul>
              <p className='mt-2 text-sm text-white/70'>Un envoi ne peut pas être annulé.</p>
            </div>
            <div className='flex flex-wrap gap-3'>
              <Button type='button' size='lg' disabled={sending} onClick={confirmSend}>
                {sending ? 'Envoi en cours…' : 'Confirmer l’envoi'}
              </Button>
              <Button type='button' size='lg' variant='outline' disabled={sending} onClick={() => setConfirming(false)}>
                Modifier
              </Button>
            </div>
          </div>
        )}
        {result && <AnimationResult result={result} />}
      </section>
    </div>
  )
}

function AnimationResult ({ result }: { result: AnimationSendResult }) {
  if (result.status === 'smtp_unavailable') {
    return <p role='alert' className='mt-4 rounded-xl border border-rose-300/30 p-4'>L’envoi d’e-mails n’est pas configuré sur ce serveur (SMTP). Rien n’a été envoyé : choisissez le message interne seul, ou faites configurer l’envoi d’e-mails.</p>
  }
  if (result.status === 'invalid' || result.status === 'error') {
    return <p role='alert' className='mt-4 rounded-xl border border-rose-300/30 p-4'>{result.message}</p>
  }
  const problems = result.internal.failed || result.email.failed > 0
  return (
    <div role='status' className='mt-4 rounded-xl border border-white/15 p-4'>
      <p className='font-semibold'>{problems ? 'Envoi terminé, avec des erreurs.' : 'Envoi terminé.'}</p>
      <ul className='mt-2 list-disc space-y-1 pl-5'>
        {result.internal.requested && <li>{plural(result.internal.sent, 'message interne envoyé', 'messages internes envoyés')}{result.internal.failed ? ' ; une partie n’a pas pu être envoyée' : ''}</li>}
        {result.email.requested && <li>{plural(result.email.sent, 'e-mail envoyé', 'e-mails envoyés')}, {plural(result.email.failed, 'échec', 'échecs')}, {plural(result.email.skipped, 'membre écarté', 'membres écartés')}</li>}
      </ul>
      {!result.historyRecorded && <p className='mt-2 text-sm text-white/70'>L’historique n’a pas pu être enregistré.</p>}
    </div>
  )
}
