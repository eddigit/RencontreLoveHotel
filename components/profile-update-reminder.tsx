'use client'

import { useEffect, useState } from 'react'
import { ArrowRight, BadgeCheck, CalendarHeart } from 'lucide-react'
import { profileSteps, type ProfileStep } from '@/lib/profile-completion'

const destinations = {
  verification: '/profile?tab=profile#photo-verification',
  invitations: '/profile?tab=emails#campaign-opt-in'
}

export function VerificationInvitation({ onOpen }: { onOpen?: (name: keyof typeof destinations) => void }) {
  const action = (name: keyof typeof destinations, content: React.ReactNode, className: string) => onOpen
    ? <button type="button" className={className} onClick={() => onOpen(name)}>{content}</button>
    : <a href={destinations[name]} className={className}>{content}</a>

  return <div className="space-y-3">
    <strong className="flex items-center gap-2 text-base"><BadgeCheck aria-hidden className="size-5 shrink-0 text-[#d6bc87]" />Votre profil est complet !</strong>
    <p className="max-w-2xl leading-5 text-[#c9c7c2]">Faites vérifier votre photo en privé pour obtenir le badge « Profil vérifié ». Avec un profil visible et une adresse e-mail confirmée, vous pourrez participer à la Chatroulette par écrit ou en vidéo.</p>
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
      {action('verification', <>Faire vérifier mon profil <ArrowRight aria-hidden className="size-4" /></>, 'inline-flex min-h-11 items-center gap-2 rounded-xl bg-graphite px-4 font-bold text-graphite-ink hover:bg-graphite-hover')}
      {action('invitations', <><CalendarHeart aria-hidden className="size-4 shrink-0" />Gérer mes invitations aux soirées par e-mail</>, 'inline-flex min-h-11 items-center gap-2 text-left font-semibold text-[#ecd9b0] hover:underline')}
    </div>
  </div>
}

export function ProfileUpdateReminder({ memberId }: { memberId: string }) {
  const key = 'joug:profile-reminder:' + memberId
  const [reminder, setReminder] = useState<{ missing: ProfileStep[], showVerification: boolean } | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      const response = await fetch('/api/profile-completion', { cache: 'no-store', signal: controller.signal })
      if (!response.ok) return
      const { missing, showVerification } = await response.json()
      if (controller.signal.aborted || !Array.isArray(missing)) return
      try {
        if (Number(localStorage.getItem(showVerification ? key + ':verification' : key)) > Date.now()) return
      } catch { /* Storage is optional in private browsing. */ }
      setReminder({ missing: missing.filter(step => Object.hasOwn(profileSteps, step)), showVerification })
    }
    void load().catch(() => {})
    return () => controller.abort()
  }, [key])

  if (!reminder || (!reminder.missing.length && !reminder.showVerification)) return null
  const { missing, showVerification } = reminder
  return <aside aria-label="Mise à jour du profil" className="m-3 rounded-xl border border-[#d6bc87]/25 bg-[#191c22] p-4 text-sm text-white">
    {showVerification ? <VerificationInvitation /> : <>
      <strong>Votre profil est à compléter</strong>
      <ul className="mt-1 divide-y divide-white/10">
        {missing.slice(0, 3).map(step => <li key={step}>
          <a href={`/profile?tab=${profileSteps[step].tab}#complete-${step}`}
            className="flex min-h-11 items-center justify-between gap-2 py-2 font-semibold text-[#ecd9b0] hover:underline">
            {profileSteps[step].label}<ArrowRight aria-hidden className="size-4 shrink-0" />
          </a>
        </li>)}
      </ul>
      {missing.length > 3 && <a href="/profile" className="mr-5 inline-flex min-h-11 items-center font-semibold underline">Voir les {missing.length} éléments</a>}
    </>}
    <button type="button" className="mt-1 min-h-9 text-white/70 hover:underline" onClick={() => {
      setReminder(null)
      try { localStorage.setItem(showVerification ? key + ':verification' : key, String(Date.now() + 86400000)) } catch { /* Keep this view dismissed. */ }
    }}>Me le rappeler demain</button>
  </aside>
}
