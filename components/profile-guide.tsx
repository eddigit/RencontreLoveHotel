'use client'

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, CircleDashed } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { Tabs } from '@/components/ui/tabs'
import { VerificationInvitation } from '@/components/profile-update-reminder'
import { profileSteps, type ProfileStep } from '@/lib/profile-completion'

type Guidance = { missing: ProfileStep[], showVerification: boolean, score: number }
const Guide = createContext<{ guidance: Guidance, refresh: () => void } | null>(null)
const Target = createContext<string | undefined>(undefined)
export const ProfileSaveState = createContext({ saving: false, failed: false })

export function ProfileProgress({ initial, children }: { initial: Guidance, children: ReactNode }) {
  const [guidance, setGuidance] = useState(initial)
  const latest = useRef(0)
  useEffect(() => { setGuidance(initial) }, [initial])

  // Read only persisted values. A mobile navigation can still have a page
  // refresh in flight when the member saves a second change.
  async function refresh() {
    const version = ++latest.current
    try {
      const result = await fetch('/api/profile-completion', { cache: 'no-store' })
      if (!result.ok) return
      const next = await result.json()
      if (version === latest.current) setGuidance(next)
    } catch { /* The regular page refresh also supplies the progress. */ }
  }
  return <Guide.Provider value={{ guidance, refresh }}>{children}</Guide.Provider>
}

export function useRefreshProfile() {
  const router = useRouter()
  const guide = useContext(Guide)
  return () => {
    guide?.refresh()
    router.refresh()
  }
}

export function ProfileScore({ label }: { label: string }) {
  const { guidance: { score } } = useContext(Guide)!
  return <>
    <div className="flex items-end justify-between">
      <span className="text-sm text-[#c9c7c2]">{label}</span>
      <span className="text-4xl font-black">{score}%</span>
    </div>
    <div className="mt-3 h-2 rounded-full bg-[#111821]">
      <div className="h-full rounded-full bg-[#d6bc87]" style={{ width: `${score}%` }} />
    </div>
  </>
}
const sections = { profile: 'Profil', preferences: 'Matching', photos: 'Médias' }

function pulse(element: HTMLElement) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  element.getAnimations().filter(animation => animation.id === 'guide').forEach(animation => animation.cancel())
  element.animate([
    { boxShadow: '0 0 0 0 transparent' },
    { boxShadow: '0 0 0 4px hsl(var(--ring)), 0 0 20px 4px hsl(var(--ring) / .45)' },
    { boxShadow: '0 0 0 0 transparent' }
  ], { id: 'guide', duration: 850, iterations: 3, easing: 'ease-in-out' })
}

export function ProfileField({ step, children, className = '' }: {
  step: ProfileStep, children: ReactNode, className?: string
}) {
  const missing = useContext(Guide)?.guidance.missing.includes(step)
  const guided = useContext(Target) === `complete-${step}`
  const { saving, failed } = useContext(ProfileSaveState)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const field = ref.current
    if (!field || !missing || !('IntersectionObserver' in window)) return
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      if (!field.getAnimations().length) pulse(field)
    }, { rootMargin: '-12% 0px -15% 0px' })
    observer.observe(field)
    return () => observer.disconnect()
  }, [missing])

  return <div id={`complete-${step}`} ref={ref} className={`min-w-0 scroll-mt-24 rounded-2xl ${className} ${missing ? 'profile-missing' : ''}`}>
    {missing && <span className="mb-2 flex items-center gap-1.5 text-xs font-bold text-primary">
      <CircleDashed aria-hidden className="size-4" />À compléter<span className="sr-only"> — {profileSteps[step].label}</span>
    </span>}
    {children}
    {missing && guided && step !== 'gallery' && step !== 'avatar' && <div className="mt-3">
      <button type="submit" disabled={saving} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#c1121f] px-4 text-sm font-bold text-white disabled:opacity-60">
        {saving ? 'Enregistrement…' : 'Enregistrer et continuer'}<ArrowRight aria-hidden className="size-4" />
      </button>
      {failed && <p role="alert" className="mt-2 text-sm">Échec de l’enregistrement. Réessayez.</p>}
    </div>}
  </div>
}

export function ProfileTabs({ defaultValue, children }: { defaultValue: string, children: ReactNode }) {
  const { guidance: { missing, showVerification } } = useContext(Guide)!
  const [tab, setTab] = useState(defaultValue)
  const [destination, setDestination] = useState<{ id: string } | null>(null)
  const previousCount = useRef(missing.length)

  function open(id: string, section: string) {
    setTab(section)
    setDestination({ id })
  }

  useEffect(() => {
    const followHash = () => {
      const id = window.location.hash.slice(1)
      if (id === 'photo-verification') open(id, 'profile')
      else if (id === 'campaign-opt-in') open(id, 'emails')
      else {
        const step = (Object.keys(profileSteps) as ProfileStep[]).find(key => id === `complete-${key}`)
        if (step) open(id, profileSteps[step].tab)
      }
    }
    followHash()
    window.addEventListener('hashchange', followHash)
    return () => window.removeEventListener('hashchange', followHash)
    // Only follow an incoming link. Refreshing after a save must not re-open it.
  }, [])

  useEffect(() => {
    if (missing.length < previousCount.current && (showVerification || (missing.length && destination?.id.startsWith('complete-')))) {
      setDestination({ id: 'profile-guide' })
    }
    previousCount.current = missing.length
  }, [missing, showVerification, destination])

  useEffect(() => {
    if (!destination) return
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById(destination.id)
      if (!target) return
      const control = target.matches('button') ? target : target.querySelector<HTMLElement>(
        'input:not([type=hidden]):not(:disabled), textarea, [role=combobox], [role=checkbox], [data-guide-focus]'
      )
      const area = target.closest<HTMLElement>('section[aria-labelledby="campaign-email-heading"]') ?? target
      const large = area.offsetHeight > window.innerHeight * 0.65
      const focus = large && target.id === 'photo-verification' ? target : control ?? target
      focus.focus({ preventScroll: true })
      area.scrollIntoView({ block: large ? 'start' : 'center', behavior: 'instant' })
      pulse(area)
    })
    return () => cancelAnimationFrame(frame)
  }, [destination])

  return <Target.Provider value={destination?.id}>
    {(missing.length > 0 || showVerification) && (
      <aside id="profile-guide" tabIndex={-1} aria-label="Suivi du profil" className="mb-5 scroll-mt-24 rounded-2xl border border-[#d6bc87]/40 bg-[#191c22] p-4 text-sm">
        {showVerification ? <VerificationInvitation onOpen={name => name === 'verification'
          ? open('photo-verification', 'profile') : open('campaign-opt-in', 'emails')} /> : <>
          <h2 className="font-bold">À compléter sur votre profil ({missing.length})</h2>
          <div className="mt-2 flex flex-wrap gap-2">
            {missing.map(step => {
              const { label, tab } = profileSteps[step]
              return <button key={step} type="button" onClick={() => open(`complete-${step}`, tab)}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#d6bc87]/40 px-3 py-2 text-left font-semibold text-[#ecd9b0] hover:underline">
                <span><span className="text-xs font-normal text-[#c9c7c2]">{sections[tab]} · </span>{label}</span>
                <ArrowRight aria-hidden className="size-4 shrink-0" />
              </button>
            })}
          </div>
        </>}
      </aside>
    )}
    <Tabs value={tab} onValueChange={setTab} className="w-full">{children}</Tabs>
  </Target.Provider>
}
