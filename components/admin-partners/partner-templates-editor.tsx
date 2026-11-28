'use client'

import type React from 'react'
import { useState } from 'react'
import { Save } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { updatePartnerTemplate } from '@/actions/partner-actions'
import type { PartnerEmailTemplate } from '@/lib/partners'
import { Feedback, Field, cardClass, controlClass, formValues, textareaClass, type FeedbackMessage } from './partner-fields'

export function PartnerTemplatesEditor ({ templates, onSaved }: { templates: PartnerEmailTemplate[]; onSaved: (template: PartnerEmailTemplate) => void }) {
  const [key, setKey] = useState(templates[0]?.key ?? '')
  const template = templates.find(t => t.key === key) ?? templates[0]
  const [message, setMessage] = useState<FeedbackMessage>(null)
  const [busy, setBusy] = useState(false)

  async function save (event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!template) return
    setBusy(true)
    try {
      const result = await updatePartnerTemplate(template.key, formValues(event.currentTarget))
      if (result.ok) { setMessage({ kind: 'success', text: 'Modèle enregistré.' }); onSaved(result.value) } else setMessage({ kind: 'error', text: result.error })
    } catch {
      setMessage({ kind: 'error', text: 'Le modèle n’a pas pu être enregistré.' })
    } finally { setBusy(false) }
  }

  return (
    <section aria-labelledby='partner-templates-heading' className={`${cardClass} space-y-4`}>
      <h3 id='partner-templates-heading' className='text-xl font-bold'>Modèles d’email</h3>
      <p className='text-sm text-white/70'>
        Variables disponibles : {'{{venue_name}}'}, {'{{contact_name}}'}, {'{{unsubscribe_url}}'}. Une variable inconnue reste vide.
        La ligne de désinscription est ajoutée automatiquement à la fin de chaque email.
      </p>
      {!template ? <p role='status'>Chargement des modèles…</p> : <>
        <Field label='Modèle à modifier'>
          <select value={template.key} onChange={event => { setKey(event.target.value); setMessage(null) }} className={controlClass}>
            {templates.map(t => <option key={t.key} value={t.key}>{t.name}</option>)}
          </select></Field>
        <form key={`${template.key}-${template.updatedAt ?? ''}`} onSubmit={save} className='space-y-3'>
          <Field label='Nom'><input name='name' required maxLength={120} defaultValue={template.name} className={controlClass} /></Field>
          <Field label='Objet'><input name='subject' required maxLength={200} defaultValue={template.subject} className={controlClass} /></Field>
          <Field label='Message'><textarea name='body' required maxLength={10000} rows={14} defaultValue={template.body} className={textareaClass} /></Field>
          <Feedback message={message} />
          <Button type='submit' disabled={busy} className='min-h-11'><Save aria-hidden='true' />Enregistrer le modèle</Button>
        </form>
      </>}
    </section>
  )
}
