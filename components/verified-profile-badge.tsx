import React from 'react'
import { Check } from 'lucide-react'

/** Inline before the pseudonym. The online indicator stays on the portrait. */
export function VerifiedProfileBadge({ verified }: { verified?: boolean }) {
  if (verified !== true) return null
  return (
    <span
      role='img'
      aria-label='Profil vérifié'
      title='Photo et pseudo vérifiés par l’équipe'
      className='mr-[0.3em] inline-flex size-[1em] min-h-3 min-w-3 max-h-5 max-w-5 shrink-0 items-center justify-center rounded-full align-[-0.1em] ring-1 ring-white/35'
      style={{ backgroundColor: '#15834f', color: '#fff' }}
    >
      <Check aria-hidden className='size-[78%]' strokeWidth={3.5} />
    </span>
  )
}
