import Link from 'next/link'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { displayMemberName } from '@/lib/display-member-name'

/** A member photo that opens the profile. Without a known member it stays a plain picture. */
export function MemberProfileLink({ memberId, name, className, decorative = false, children }: {
  memberId?: string | null
  name?: string | null
  className?: string
  /** The same profile is already reachable by keyboard next to this photo. */
  decorative?: boolean
  children: ReactNode
}) {
  if (!memberId) return <span className={cn('block', className)}>{children}</span>
  return (
    <Link href={`/profile/${memberId}`} className={cn('block', className)} aria-label={`Voir le profil de ${displayMemberName(name, 'ce membre')}`}
      {...(decorative ? { tabIndex: -1, 'aria-hidden': true } : {})}>
      {children}
    </Link>
  )
}
