'use client'

import { useEffect, useState } from 'react'
import { Save, Trash2 } from 'lucide-react'
import { readPartnerReport, savePartnerReport } from '@/actions/partner-report'
import { youtubeVideoId } from '@/lib/partner-report'
import { isValidPartnerSlug } from '@/lib/partners'
import { Button } from '@/components/ui/button'
import { Feedback, Field, cardClass, controlClass, type FeedbackMessage } from './partner-fields'
import type { PartnerDetail } from '@/actions/partner-actions'

type Props = {
  partnerId: string
  detail: PartnerDetail
}

type Report = { title: string; url: string }

export function PartnerReportForm ({ partnerId, detail }: Props) {
  const [report, setReport] = useState<Report | null>(null)
  const [title, setTitle] = useState('')
  const [url, setUrl] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [channelConfirmed, setChannelConfirmed] = useState(false)
  const [rightsConfirmed, setRightsConfirmed] = useState(false)
  const [confirmRemoval, setConfirmRemoval] = useState(false)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState<FeedbackMessage>(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    setMessage(null)
    readPartnerReport(partnerId).then(next => {
      if (!active) return
      setReport(next)
      setTitle(next?.title ?? '')
      setUrl(next?.url ?? '')
      setChannelConfirmed(false)
      setRightsConfirmed(false)
      setConfirmRemoval(false)
      setLoaded(true)
    }).catch(() => {
      if (active) setMessage({ kind: 'error', text: 'Le reportage n’a pas pu être chargé.' })
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [partnerId])

  const videoId = youtubeVideoId(url.trim())
  const canSave = Boolean(title.trim()) && Boolean(videoId) && channelConfirmed && rightsConfirmed && !busy
  const published = detail.venue?.status === 'published'
  const slugValid = Boolean(detail.showcase.publicSlug && isValidPartnerSlug(detail.showcase.publicSlug))
  const visible = published && slugValid

  function changeUrl (value: string) {
    setUrl(value)
    setChannelConfirmed(false)
    setRightsConfirmed(false)
    setMessage(null)
  }

  async function save () {
    if (!canSave) return
    setBusy(true)
    setMessage(null)
    try {
      const result = await savePartnerReport(partnerId, { title: title.trim(), url: url.trim() })
      if (result.ok) {
        setReport({ title: title.trim(), url: url.trim() })
        setMessage({ kind: 'success', text: 'Reportage associé à la Chaîne Joug.' })
      } else setMessage({ kind: 'error', text: result.error ?? 'Le reportage n’a pas pu être enregistré.' })
    } catch { setMessage({ kind: 'error', text: 'Le reportage n’a pas pu être enregistré.' }) } finally { setBusy(false) }
  }

  async function remove () {
    if (!report || !confirmRemoval) return
    setBusy(true)
    setMessage(null)
    try {
      const result = await savePartnerReport(partnerId, null)
      if (result.ok) {
        setReport(null)
        setTitle('')
        setUrl('')
        setChannelConfirmed(false)
        setRightsConfirmed(false)
        setConfirmRemoval(false)
        setMessage({ kind: 'success', text: 'Reportage retiré de la Chaîne Joug.' })
      } else setMessage({ kind: 'error', text: result.error ?? 'Le reportage n’a pas pu être retiré.' })
    } catch { setMessage({ kind: 'error', text: 'Le reportage n’a pas pu être retiré.' }) } finally { setBusy(false) }
  }

  return (
    <section className={`${cardClass} space-y-4`} aria-labelledby='partner-report-heading'>
      <div>
        <h4 id='partner-report-heading' className='text-lg font-bold text-[#d6bc87]'>Reportage sur la Chaîne Joug</h4>
        <p className='mt-1 text-sm text-white/70'>Associez une vidéo YouTube déjà publiée sur la Chaîne Joug. La vidéo reste hébergée sur YouTube.</p>
      </div>

      {loading && <p role='status' className='text-sm text-white/70'>Chargement du reportage…</p>}
      {!loading && loaded && <>
        <div className='grid gap-3 sm:grid-cols-2'>
          <Field label='Titre du reportage'><input value={title} onChange={event => setTitle(event.target.value)} maxLength={100} className={controlClass} /></Field>
          <Field label='Lien vidéo YouTube de Joug' hint='Collez le lien YouTube de la vidéo. Aucun autre hébergeur n’est accepté.'>
            <input value={url} onChange={event => changeUrl(event.target.value)} type='url' maxLength={512} className={controlClass} aria-invalid={url !== '' && !videoId} />
          </Field>
        </div>

        {videoId
          ? <a href={'https://www.youtube.com/watch?v='+videoId} target='_blank' rel='noopener noreferrer' className='inline-flex min-h-11 items-center rounded-xl border border-white/20 px-3 text-sm font-semibold text-[#d6bc87] underline-offset-4 hover:underline'>Prévisualiser la vidéo sur YouTube<span className='sr-only'> (nouvel onglet)</span></a>
          : url && <p className='text-sm text-amber-100'>Ce lien n’est pas un lien YouTube admis.</p>}

        <label className='flex min-h-11 items-start gap-3 text-sm'>
          <input type='checkbox' checked={channelConfirmed} onChange={event => setChannelConfirmed(event.target.checked)} disabled={!videoId} className='mt-1 h-5 w-5 accent-[#d6bc87]' />
          <span>Je confirme qu’il s’agit bien d’une vidéo de la Chaîne Joug.</span>
        </label>
        <label className='flex min-h-11 items-start gap-3 text-sm'>
          <input type='checkbox' checked={rightsConfirmed} onChange={event => setRightsConfirmed(event.target.checked)} disabled={!videoId} className='mt-1 h-5 w-5 accent-[#d6bc87]' />
          <span>Je confirme disposer des droits nécessaires pour diffuser ce reportage sur la Chaîne Joug.</span>
        </label>

        <div className='space-y-2 rounded-xl border border-white/10 bg-black/20 p-3 text-sm' aria-label='Visibilité du reportage'>
          {visible
            ? <p>Les membres verront le reportage sur la fiche du lieu et sur la chaîne Joug.</p>
            : <p>Pour afficher le reportage aux membres, publiez la présentation du lieu et renseignez son adresse sur Joug.</p>}
          <p className='text-white/60'>Cette association ne rend pas une vidéo privée publique et ne modifie pas son hébergement.</p>
        </div>

        <Feedback message={message} />
        <div className='flex flex-wrap gap-3'>
          <Button type='button' disabled={!canSave} onClick={save} className='min-h-11'><Save aria-hidden='true' />Associer le reportage</Button>
          {report && <div className='flex flex-wrap items-center gap-2'>
            {!confirmRemoval
              ? <Button type='button' variant='ghost' disabled={busy} onClick={() => setConfirmRemoval(true)} className='min-h-11 text-rose-100'><Trash2 aria-hidden='true' />Retirer l’association</Button>
              : <><span className='text-sm text-rose-100'>Confirmer le retrait ?</span><Button type='button' variant='ghost' disabled={busy} onClick={remove} className='min-h-11 text-rose-100'>Oui, retirer</Button><Button type='button' variant='ghost' disabled={busy} onClick={() => setConfirmRemoval(false)} className='min-h-11'>Annuler</Button></>}
          </div>}
        </div>
      </>}
    </section>
  )
}
