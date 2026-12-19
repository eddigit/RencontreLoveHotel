'use client'

import { useState } from 'react'
import { Bell, CheckCircle2 } from 'lucide-react'
import { sendMemberRelaunch } from '@/actions/member-relaunch'
import { Button } from '@/components/ui/button'
import { confirmationFor, relaunch, type RelaunchPreview } from '@/lib/member-relaunch'

export function MemberRelaunch ({ preview }: { preview: RelaunchPreview }) {
  const [confirming, setConfirming] = useState(false)
  const [phrase, setPhrase] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(preview.sent ? preview.count : null)
  const expected = confirmationFor(preview.count)
  const count = (sent ?? preview.count).toLocaleString('fr-FR')

  async function send () {
    if (!confirming || pending || phrase !== expected || sent !== null || error) return
    setPending(true)
    try {
      const result = await sendMemberRelaunch({ confirmation: phrase, review: preview.review })
      if (result.status === 'changed') setError('Le compte, le public ou le message a changé. Rechargez cet aperçu avant de continuer.')
      else setSent(result.count)
    } catch {
      setError('Envoi non confirmé. Rechargez la page pour vérifier l’historique avant toute nouvelle tentative.')
    } finally {
      setPending(false)
      setPhrase('')
      setConfirming(false)
    }
  }

  return (
    <section className='mx-auto max-w-5xl space-y-5'>
      <div>
        <div className='flex items-center gap-2 text-sm text-[#d6bc87]'><Bell size={17} /> Message privé et alerte dans Joug</div>
        <h2 className='my-2 text-3xl font-bold'>Relance des membres</h2>
        <p className='text-sm text-white/75'>Chaque membre reçoit le message non lu et le flyer. Une alerte dans la cloche ouvre sa conversation. Aucun e-mail, quels que soient les réglages du compte.</p>
        <p className='mt-2 text-sm text-white/75'>Sur les appareils déjà abonnés, l’alerte indique uniquement « Un message de l’équipe Joug vous attend. »</p>
      </div>
      <div className='grid gap-6 rounded-2xl border border-white/10 bg-white/[.04] p-5 md:grid-cols-[2fr_3fr]'>
        <img src={relaunch.flyer} width={1200} height={1200} className='w-full rounded-xl' alt='Flyer Joug · Et si on se retrouvait ?' />
        <div>
          <p className='mb-2 text-xs uppercase tracking-widest text-[#d6bc87]'>Aperçu du message</p>
          <h3 className='mb-4 text-xl font-bold'>{relaunch.title}</h3>
          <div className='whitespace-pre-line text-base leading-6'>{relaunch.body}</div>
        </div>
      </div>
      <div className='space-y-4 rounded-2xl border border-[#d6bc87]/35 p-5'>
        {sent !== null ? (
          <p role='status' className='flex items-center gap-2'><CheckCircle2 /> Déjà envoyé à {count} destinataires. Aucun nouvel envoi possible.</p>
        ) : (
          <>
            <div className='flex flex-wrap justify-between gap-3'>
              <div><p className='text-sm text-white/70'>Compte expéditeur</p><strong>{preview.sender} · Administrateur</strong></div>
              <div><p className='text-sm text-white/70'>Tous les comptes actifs, hors expéditeur et comptes bannis</p><strong>{count} destinataires</strong></div>
            </div>
            {error ? <p role='alert'>{error}</p> : !confirming ? (
              <Button disabled={!preview.count} onClick={() => setConfirming(true)}>Vérifier avant envoi</Button>
            ) : (
              <div className='space-y-3 border-t border-white/10 pt-4'>
                <p>Aucun message n’est encore parti. Chaque destinataire recevra le message, le flyer et une alerte dans Joug. Seuls les appareils abonnés seront avertis. Aucun e-mail. Cet envoi sera définitif.</p>
                <label className='block'>Pour confirmer, saisissez <strong>{expected}</strong>
                  <input autoComplete='off' disabled={pending} className='mt-2 block w-full max-w-sm rounded-lg border border-white/20 bg-[#1c1d20] p-3 text-white'
                    value={phrase} onChange={event => setPhrase(event.target.value)} />
                </label>
                <div className='flex flex-wrap gap-3'>
                  <Button variant='outline' disabled={pending} onClick={() => { setConfirming(false); setPhrase('') }}>Annuler</Button>
                  <Button disabled={pending || phrase !== expected} onClick={send}>{pending ? 'Dépôt en cours…' : 'Confirmer l’envoi avec alerte'}</Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  )
}
