'use client'

import type React from 'react'
import { useRef, useState } from 'react'
import { Check, FileSearch, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { applyPartnerImport, previewPartnerImport, type PartnerImportReport } from '@/actions/partner-actions'
import {
  IMPORT_OUTCOME_LABELS,
  PARTNER_IMPORT_OUTCOMES,
  PARTNER_STATUS_LABELS,
  type PartnerImportOutcome
} from '@/lib/partners'
import { Feedback, Field, cardClass, textareaClass, type FeedbackMessage } from './partner-fields'

const FAILURE = 'L’opération n’a pas abouti. Réessayez dans un instant.'
const MAX_FILE_BYTES = 1_000_000

const OUTCOME_CLASS: Record<PartnerImportOutcome, string> = {
  new: 'border-emerald-300/40 text-emerald-100',
  update: 'border-[#d6bc87]/50 text-[#d6bc87]',
  unchanged: 'border-white/20 text-white/70',
  duplicate_in_file: 'border-amber-300/40 text-amber-100',
  ambiguous: 'border-amber-300/40 text-amber-100',
  error: 'border-rose-300/40 text-rose-100'
}

function plural (count: number, word: string) {
  return `${count} ${word}${count > 1 ? 's' : ''}`
}

/**
 * Prospect file import: choose or paste the CSV, preview what each line
 * would do, then confirm. Nothing is written before the confirmation, and
 * the import never sends a message.
 */
export function ProspectImport ({ onImported }: { onImported: () => void }) {
  const [csv, setCsv] = useState('')
  const [fileName, setFileName] = useState<string | null>(null)
  const [preview, setPreview] = useState<PartnerImportReport | null>(null)
  const [result, setResult] = useState<PartnerImportReport | null>(null)
  const [message, setMessage] = useState<FeedbackMessage>(null)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  function changed (next: string) {
    setCsv(next)
    setPreview(null)
    setResult(null)
    setMessage(null)
  }

  async function readFile (event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    if (file.size > MAX_FILE_BYTES) { setMessage({ kind: 'error', text: 'Fichier trop volumineux (1 Mo au plus).' }); return }
    try {
      changed(await file.text())
      setFileName(file.name)
    } catch { setMessage({ kind: 'error', text: 'Le fichier n’a pas pu être lu.' }) }
  }

  async function runPreview (event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true); setResult(null)
    try {
      const response = await previewPartnerImport(csv)
      if (!response.ok) { setPreview(null); setMessage({ kind: 'error', text: response.error }); return }
      setPreview(response.value)
      setMessage(response.value.fatal ? { kind: 'error', text: response.value.fatal } : null)
    } catch { setMessage({ kind: 'error', text: FAILURE }) } finally { setBusy(false) }
  }

  async function confirm () {
    setBusy(true)
    try {
      const response = await applyPartnerImport(csv)
      if (!response.ok) { setMessage({ kind: 'error', text: response.error }); return }
      const report = response.value
      if (report.fatal) { setMessage({ kind: 'error', text: report.fatal }); return }
      setResult(report)
      setPreview(null)
      const { totals } = report
      const parts = [
        totals.new > 1 ? `${totals.new} fiches créées` : `${totals.new} fiche créée`,
        totals.update > 1 ? `${totals.update} fiches mises à jour` : `${totals.update} fiche mise à jour`,
        `${totals.unchanged} inchangée${totals.unchanged > 1 ? 's' : ''}`
      ]
      const toFix = totals.ambiguous + totals.error + totals.duplicate_in_file
      if (toFix) parts.push(`${toFix} à corriger ou revoir`)
      setMessage({ kind: toFix ? 'error' : 'success', text: `Import terminé : ${parts.join(' · ')}. Aucun message n’a été envoyé.` })
      if (totals.new || totals.update) onImported()
    } catch { setMessage({ kind: 'error', text: FAILURE }) } finally { setBusy(false) }
  }

  const shown = result ?? preview
  const writable = preview ? preview.totals.new + preview.totals.update : 0

  return (
    <section aria-labelledby='prospect-import-heading' className={`${cardClass} space-y-4`}>
      <div>
        <h3 id='prospect-import-heading' className='text-xl font-bold'>Importer un fichier de prospects</h3>
        <p className='mt-1 text-sm text-white/70'>
          CSV UTF-8, séparateur point-virgule, première ligne d’en-têtes (« Établissement », « Catégorie », « Adresse », « Code postal »…).
          L’import crée les nouvelles fiches et met à jour les informations de maillage des fiches connues, sans toucher au suivi
          (statut, responsable, dates, historique, opposition). Il n’envoie aucun message.
        </p>
      </div>
      <form onSubmit={runPreview} className='space-y-3' aria-label='Prévisualiser un fichier de prospects'>
        <Field label='Fichier CSV' hint={fileName ? `Fichier chargé : ${fileName}` : undefined}>
          <input ref={fileRef} type='file' accept='.csv,text/csv,text/plain' onChange={readFile}
            className='block min-h-11 w-full rounded-xl border border-white/20 bg-[#1c1d20] px-3 py-2 text-sm text-white file:mr-3 file:min-h-9 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d6bc87]' />
        </Field>
        <Field label='Ou collez le contenu du fichier'>
          <textarea value={csv} onChange={event => { setFileName(null); if (fileRef.current) fileRef.current.value = ''; changed(event.target.value) }}
            rows={6} spellCheck={false} placeholder={'"Établissement";"Catégorie";"Adresse";"Code postal";…'} className={`${textareaClass} font-mono`} />
        </Field>
        <Button type='submit' disabled={busy || !csv.trim()} className='min-h-11'><FileSearch aria-hidden='true' />{busy && !preview ? 'Lecture…' : 'Prévisualiser'}</Button>
      </form>

      <Feedback message={message} />

      {shown && !shown.fatal && <div className='space-y-3'>
        <p role='status' className='text-sm'>
          {result ? 'Résultat de l’import' : 'Aperçu, rien n’est encore enregistré'} :{' '}
          {PARTNER_IMPORT_OUTCOMES.filter(outcome => shown.totals[outcome] > 0).map(outcome => `${IMPORT_OUTCOME_LABELS[outcome]} ${shown.totals[outcome]}`).join(' · ') || 'aucune ligne'}
          {` (${plural(shown.totals.lines, 'ligne')})`}
        </p>
        {shown.ignoredColumns.length > 0 && <p className='text-sm text-amber-100'>Colonnes ignorées : {shown.ignoredColumns.join(', ')}.</p>}
        <div className='overflow-x-auto rounded-xl border border-white/10'>
          <table className='w-full min-w-[40rem] text-left text-sm'>
            <caption className='sr-only'>{result ? 'Résultat de l’import, ligne par ligne' : 'Aperçu de l’import, ligne par ligne'}</caption>
            <thead className='bg-white/[.06] text-white/80'>
              <tr>
                <th scope='col' className='px-3 py-2'>Ligne</th>
                <th scope='col' className='px-3 py-2'>Établissement</th>
                <th scope='col' className='px-3 py-2'>Résultat</th>
                <th scope='col' className='px-3 py-2'>Détail</th>
              </tr>
            </thead>
            <tbody>
              {shown.lines.map(line => <tr key={line.line} className='border-t border-white/10 align-top'>
                <td className='px-3 py-2 tabular-nums'>{line.line}</td>
                <td className='px-3 py-2 font-semibold'>{line.venueName || '—'}</td>
                <td className='px-3 py-2'>
                  <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-semibold ${OUTCOME_CLASS[line.outcome]}`}>{IMPORT_OUTCOME_LABELS[line.outcome]}</span>
                </td>
                <td className='px-3 py-2 text-white/75'>
                  {line.reason && <span className='block'>{line.reason}</span>}
                  {line.outcome === 'new' && line.initialStatus && <span className='block'>Statut initial : {PARTNER_STATUS_LABELS[line.initialStatus]}</span>}
                  {line.changes && line.changes.length > 0 && <span className='block'>Champs mis à jour : {line.changes.join(', ')}</span>}
                  {line.warnings?.map(warning => <span key={warning} className='block text-amber-100'>{warning}</span>)}
                </td>
              </tr>)}
            </tbody>
          </table>
        </div>
        {preview && <div className='flex flex-wrap items-center gap-3'>
          <Button type='button' disabled={busy || writable === 0} className='min-h-11' onClick={confirm}>
            <Check aria-hidden='true' />{busy ? 'Import…' : writable === 0 ? 'Rien à enregistrer' : `Confirmer l’import (${writable})`}
          </Button>
          {(preview.totals.ambiguous + preview.totals.error + preview.totals.duplicate_in_file) > 0 &&
            <p className='text-sm text-amber-100'>Les lignes en erreur, en doublon ou à revoir ne seront pas enregistrées.</p>}
        </div>}
        {result && <Button type='button' variant='ghost' className='min-h-11' onClick={() => { setResult(null); setMessage(null) }}><Upload aria-hidden='true' />Nouvel import</Button>}
      </div>}
    </section>
  )
}
