'use client'

import { useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Bell, Mail } from 'lucide-react'
import { useAuth } from '@/contexts/auth-context'
import { usePushNotifications } from '@/components/push-notifications-card'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { getCommunicationPrompt, saveCommunicationPrompt } from '@/actions/communication-prompt'
import { useToast } from '@/hooks/use-toast'

type Invitation = NonNullable<Awaited<ReturnType<typeof getCommunicationPrompt>>>
const memberPage = /^\/(discover|members|messages|notifications|matches|events|en-direct|humeurs|onboarding|boite-a-idees|conciergerie|profile)(\/|$)/

// Closing postpones to the next session. An explicit choice is stored per account.
export function PushInviteBanner () {
  const { user, isLoading } = useAuth()
  const path = usePathname() || ''
  const id = user?.id
  const allowed = Boolean(id && user?.email_verified !== false && memberPage.test(path))
  const [seen, setSeen] = useState('')
  const [offer, setOffer] = useState<Invitation | null>(null)
  useEffect(() => {
    if (!id && !isLoading) {
      if (seen) { try { sessionStorage.removeItem('joug-contact-later:' + seen) } catch {} }
      setSeen('')
      setOffer(null)
    }
    if (!id || !allowed || seen === id) return
    let cancelled = false
    const key = 'joug-contact-later:' + id
    try { if (sessionStorage.getItem(key)) return } catch {}
    getCommunicationPrompt().then(result => {
      if (!cancelled && (!result || result.userId === id)) {
        setOffer(result)
        setSeen(id)
      }
    }).catch(() => {})
    return () => { cancelled = true }
  }, [id, allowed, seen, isLoading])
  if (!allowed || !offer || offer.userId !== id) return null
  return <InvitationDialog key={id} offer={offer} close={() => {
    try { sessionStorage.setItem('joug-contact-later:' + id, '1') } catch {}
    setOffer(null)
  }} />
}

function InvitationDialog ({ offer, close }: { offer: Invitation; close: () => void }) {
  const { state, enable } = usePushNotifications()
  const [ready, setReady] = useState(false)
  const [news, setNews] = useState(false)
  const [push, setPush] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const { toast } = useToast()
  const router = useRouter()
  const path = usePathname()

  useEffect(() => {
    // Let the rename notice or another welcome dialog finish first.
    const check = () => {
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return
      observer.disconnect()
      setReady(true)
    }
    const observer = new MutationObserver(check)
    observer.observe(document.body, { childList: true, subtree: true })
    check()
    return () => observer.disconnect()
  }, [])

  const canEnable = offer.push && state === 'off'
  const finish = async (decline: boolean) => {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      const requested = !decline && canEnable && (offer.pending || push)
      // Permission must be requested inside this click, never on page load.
      const enabled = requested && await enable(offer.userId)
      const result = await saveCommunicationPrompt({
        userId: offer.userId, push: requested, news: offer.news ? !decline && news : null
      })
      if (!result.saved) toast({ title: 'Un choix plus récent existe. Vérifiez votre profil.' })
      else if (requested && !enabled) toast({ title: 'Notifications non activées', description: 'Vos autres choix sont enregistrés. Vous pourrez réessayer depuis votre profil.' })
      else toast({ title: 'Vos choix sont enregistrés.' })
      close()
      if (path === '/profile') router.refresh()
    } catch {
      setError('Enregistrement incomplet. Vérifiez vos choix dans votre profil ou réessayez.')
    } finally { setSaving(false) }
  }
  if (!ready || (offer.push && state === 'loading')) return null
  const reason = state === 'install-first'
    ? 'Sur iPhone ou iPad, ajoutez Joug à l’écran d’accueil via Partager, puis activez les notifications dans votre profil.'
    : state === 'blocked'
      ? 'Les notifications sont bloquées dans ce navigateur. Vous pouvez les autoriser dans ses réglages.'
      : 'Notifications indisponibles sur cet appareil. Vous pourrez réessayer dans votre profil.'
  return (
    <Dialog open onOpenChange={open => { if (!open && !saving) close() }}>
      <DialogContent className='max-h-[90dvh] w-[calc(100%-2rem)] max-w-[460px] gap-4 overflow-y-auto rounded-3xl border-[#d6bc87]/40 bg-[#15161a] p-6 text-white sm:rounded-3xl'>
        <div className='text-xs font-semibold uppercase tracking-[.2em] text-[#d6bc87]'>Joug Rencontre</div>
        <DialogTitle className='font-serif text-3xl font-normal'>{offer.pending ? 'Activez vos notifications' : 'Restons en contact'}</DialogTitle>
        <DialogDescription className='text-sm leading-5 text-white/75'>
          {offer.pending ? 'Vous avez demandé les notifications à l’inscription. Confirmez sur cet appareil.' : 'Choisissez comment recevoir de nos nouvelles. Vous pourrez changer d’avis dans votre profil.'}
        </DialogDescription>
        {offer.push && <label className='flex items-start gap-3 rounded-2xl border border-white/15 bg-white/[.03] p-4'>
          <Bell aria-hidden size={19} className='mt-1 shrink-0 text-[#d6bc87]' />
          <span className='flex-1'><strong>Notifications sur cet appareil</strong>
            <span className='mt-1 block text-sm leading-5 text-white/70'>{canEnable ? 'Une alerte discrète, sans nom ni contenu du message.' : state === 'on' ? 'Déjà activées.' : reason}</span>
          </span>
          {canEnable && !offer.pending && <input type='checkbox' className='mt-1 size-5 accent-[#d6bc87]' checked={push} onChange={e => setPush(e.target.checked)} disabled={saving} />}
        </label>}
        {offer.news && <label className='flex cursor-pointer items-start gap-3 rounded-2xl border border-white/15 bg-white/[.03] p-4'>
          <Mail aria-hidden size={19} className='mt-1 shrink-0 text-[#d6bc87]' />
          <span className='flex-1'><strong>Actualités par e-mail</strong><span className='mt-1 block text-sm leading-5 text-white/70'>Recevoir les nouveautés et les invitations aux événements de Joug.</span></span>
          <input type='checkbox' className='mt-1 size-5 accent-[#d6bc87]' checked={news} onChange={e => setNews(e.target.checked)} disabled={saving} />
        </label>}
        {error && <p role='alert' className='text-sm text-rose-200'>{error}</p>}
        <div className='grid gap-2'>
          {(canEnable || offer.news) && <button type='button' disabled={saving} onClick={() => finish(false)} className='min-h-11 rounded-full bg-[#d6bc87] px-4 font-bold text-black disabled:opacity-60'>
            {saving ? 'Enregistrement…' : offer.pending ? 'Activer sur cet appareil' : 'Enregistrer mes choix'}
          </button>}
          <button type='button' disabled={saving} onClick={() => finish(true)} className='min-h-11 rounded-full border border-white/30 px-4 font-semibold'>Continuer sans activer</button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
