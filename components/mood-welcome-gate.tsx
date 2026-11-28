'use client'

import { useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { getMyMoods } from '@/actions/member-mood-actions'
import { useAuth } from '@/contexts/auth-context'

const CHECKED_KEY = 'joug-moods-welcome-checked-v1'

/**
 * Sends a member who has never answered the moods welcome screen to it, once,
 * when they land on their circle. A failed check never blocks the site.
 */
export function MoodWelcomeGate () {
  const pathname = usePathname()
  const router = useRouter()
  const { user } = useAuth()
  const userId = user?.id

  useEffect(() => {
    if (!userId || pathname !== '/discover') return
    const key = `${CHECKED_KEY}:${userId}`
    try {
      if (window.sessionStorage.getItem(key)) return
      window.sessionStorage.setItem(key, '1')
    } catch {
      return
    }
    let active = true
    getMyMoods()
      .then(current => { if (active && !current.answered) router.replace('/humeurs') })
      .catch(() => {})
    return () => { active = false }
  }, [pathname, router, userId])

  return null
}
