'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'

export function ProfileUpdateReminder({ memberId }: { memberId: string }) {
  const key = 'joug:profile-reminder:' + memberId
  const [actions, setActions] = useState<string[]>([])

  useEffect(() => {
    try {
      if (Number(localStorage.getItem(key)) > Date.now()) return
    } catch { /* Storage is optional in private browsing. */ }
    const controller = new AbortController()
    async function load() {
      const response = await fetch('/api/profile-completion', { cache: 'no-store', signal: controller.signal })
      if (!response.ok) return
      const { nextActions } = await response.json()
      if (!controller.signal.aborted && Array.isArray(nextActions)) setActions(nextActions)
    }
    void load().catch(() => {})
    return () => controller.abort()
  }, [key])

  if (!actions.length) return null
  return <aside aria-label="Mise à jour du profil" className="m-3 rounded-xl bg-[#191c22] p-4 text-sm text-white">
    <strong>Votre profil est à compléter</strong>
    <ul className="my-2 list-inside list-disc text-white/80">{actions.slice(0, 3).map(action => <li key={action}>{action}</li>)}</ul>
    <div className="flex flex-wrap gap-5">
      <Link href="/profile" className="font-semibold text-[#ecd9b0]">Mettre mon profil à jour →</Link>
      <button type="button" className="text-white/70" onClick={() => {
        setActions([])
        try { localStorage.setItem(key, String(Date.now() + 86400000)) } catch { /* Keep this view dismissed. */ }
      }}>Me le rappeler demain</button>
    </div>
  </aside>
}
