'use client'

import Link from 'next/link'
import { CalendarDays, Home, MessageCircle, User, Users } from 'lucide-react'

const TABS = [
  { href: '/discover', label: 'Cercle', icon: Home },
  { href: '/members', label: 'Membres', icon: Users },
  { href: '/messages', label: 'Messages', icon: MessageCircle },
  { href: '/events', label: 'Sorties', icon: CalendarDays },
  { href: '/profile', label: 'Profil', icon: User }
]

/** Phone navigation for signed-in members: the five main destinations, one thumb away. */
export function MobileTabBar ({ pathname }: { pathname: string }) {
  return (
    <nav aria-label='Navigation mobile' className='joug-tabbar fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#121318]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden'>
      <ul className='mx-auto grid max-w-lg grid-cols-5'>
        {TABS.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`)
          return (
            <li key={href}>
              <Link href={href} aria-current={active ? 'page' : undefined} className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${active ? 'joug-tab-active text-[#d6bc87]' : 'text-white/60'}`}>
                <Icon aria-hidden='true' className='h-5 w-5' />
                <span>{label}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
