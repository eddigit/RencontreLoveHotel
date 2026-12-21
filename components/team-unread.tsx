'use client'

import { useEffect, useState } from 'react'
import { getTeamPulse } from '@/actions/team-stream'

export function TeamUnread() {
  const [unread, setUnread] = useState(0)
  useEffect(() => {
    let alive = true
    let busy = false
    async function check() {
      if (busy || document.hidden) return
      busy = true
      try {
        const pulse = await getTeamPulse()
        if (alive) setUnread(pulse.unread)
      } catch {
        if (alive) setUnread(0)
      } finally { busy = false }
    }
    void check()
    const timer = setInterval(check, 45_000)
    document.addEventListener('visibilitychange', check)
    return () => {
      alive = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
  if (!unread) return null
  return <span className='ml-2 inline-flex rounded-full bg-[#e2cd9e] px-2 py-0.5 text-xs font-bold text-black'
    aria-label={unread + ' messages non lus dans l’équipe'}>{unread > 99 ? '99+' : unread}</span>
}
