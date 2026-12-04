'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'

const questions = [
  'Qu’aimeriez-vous vivre avec quelqu’un ?',
  'Qu’est-ce qui vous met à l’aise lors d’une première rencontre ?',
  'Y a-t-il un rythme ou une limite que vous souhaitez préciser ?'
]
const french = { expectedInputs: [{ type: 'text', languages: ['fr'] }], expectedOutputs: [{ type: 'text', languages: ['fr'] }] }
type LocalModel = {
  availability(options: typeof french): Promise<string>
  create(options: typeof french): Promise<{ prompt(text: string): Promise<string>; destroy(): void }>
}

async function askLocalCoach(prompt: string) {
  const model = (window as Window & { LanguageModel?: LocalModel }).LanguageModel
  if (!model || await model.availability(french) !== 'available') return ''
  const session = await model.create(french)
  try {
    return (await session.prompt(prompt)).trim()
  } finally { session.destroy() }
}

export function ProfileCoach({ onApply }: { onApply: (draft: string) => void }) {
  const [answers, setAnswers] = useState(['', '', ''])
  const [step, setStep] = useState(0)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')

  const [prompts, setPrompts] = useState([...questions])

  async function nextQuestion() {
    setBusy(true)
    const next = step + 1
    let question = questions[next]
    try {
      if (answers[step].trim() && !answers[next].trim()) {
        const reply = await askLocalCoach('Pose en français une seule question courte pour aider un adulte à écrire son profil de rencontre, en rebondissant sur ses mots. Ne déduis aucun goût ni aucune identité. Sujet suivant : ' + question + '\nÉchange : ' + JSON.stringify(answers.slice(0, next).map((answer, i) => [prompts[i], answer])))
        if (reply && reply.length < 240) question = reply
      }
      if (!answers[next].trim()) setPrompts(current => current.map((p, i) => i === next ? question : p))
    } catch { /* Continue with the guided question. */ }
    setStep(next)
    setBusy(false)
  }

  async function prepare() {
    const text = answers.map(a => a.trim()).filter(Boolean).join('\n')
    if (!text) return
    setBusy(true)
    let result = text
    try {
      const suggestion = await askLocalCoach('Rédige une courte présentation en français à la première personne à partir des réponses du membre. Préserve toutes les limites et négations. N’invente aucun goût ni caractéristique. Retourne uniquement la présentation.\n' + JSON.stringify(answers.map((answer, i) => [prompts[i], answer])))
      if (suggestion) result = suggestion
    } catch { /* The member can still review their original words. */ }
    setDraft(result)
    setNotice(result === text ? 'Voici vos propres mots, prêts à être retouchés.' : 'Voici la reformulation proposée par l’IA de votre appareil.')
    setStep(questions.length)
    setBusy(false)
  }

  return <details className="member-profile-wide rounded-2xl border border-white/10 p-4">
    <summary className="cursor-pointer font-bold">Le coach du cercle · Trouver mes mots</summary>
    {step < questions.length ? <div className="mt-3 space-y-3">
      <label htmlFor="coach-answer">{prompts[step]}</label>
      <Textarea id="coach-answer" value={answers[step]} disabled={busy} maxLength={500}
        placeholder="Écrivez ou utilisez le micro de votre clavier."
        onChange={event => setAnswers(answers.map((value, i) => i === step ? event.target.value : value))} />
      <div className="flex flex-wrap gap-2">
        {step > 0 && <Button type="button" variant="outline" disabled={busy} onClick={() => setStep(step - 1)}>Retour</Button>}
        {step < questions.length - 1 && <Button type="button" variant="outline" onClick={nextQuestion} disabled={busy}>Question suivante</Button>}
        <Button type="button" disabled={busy || !answers.some(a => a.trim())} onClick={prepare}>{busy ? 'Préparation…' : 'Préparer mon texte'}</Button>
      </div>
    </div> : <div className="mt-3 space-y-3">
      <p role="status">{notice}</p>
      <Textarea aria-label="Ma proposition de présentation" value={draft} onChange={event => setDraft(event.target.value)} />
      <Button type="button" variant="outline" onClick={() => setStep(0)}>Revoir mes réponses</Button>
      <Button type="button" disabled={!draft.trim()} onClick={() => { onApply(draft.trim()); setDraft(''); setNotice('Texte ajouté au formulaire. Cliquez sur Enregistrer pour le publier.') }}>Ajouter à ma présentation</Button>
    </div>}
  </details>
}
