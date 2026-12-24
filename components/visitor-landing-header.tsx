'use client'

import Link from 'next/link'
import { ArrowRight, LogIn } from 'lucide-react'
import { BrandLogo } from '@/components/brand-logo'

const landingLinks = [
  { href: '/rencontres', label: 'Rencontres' },
  { href: '/lieux', label: 'Les lieux' },
  { href: '/events', label: 'Expériences' },
  { href: '/concept', label: 'Le concept' }
]

export function VisitorLandingHeader({ isAuthenticated }: { isAuthenticated: boolean }) {
  return (
    <header className='joug-lit-header sticky top-0 z-50 border-b border-[#494136] bg-[#0d0e11]/95 backdrop-blur-xl'>
      <div className='mx-auto flex h-16 w-full max-w-[1440px] items-center justify-between gap-4 px-4 sm:h-20 sm:px-6 lg:px-10'>
        <Link href='/' aria-label='Accueil Joug' className='min-w-0 max-w-[min(40vw,230px)] shrink max-sm:[&_.truncate]:hidden'>
          <BrandLogo compact priority />
        </Link>

        <nav className='hidden items-center gap-6 text-sm font-semibold text-[#ded6ca] lg:flex' aria-label='Navigation accueil'>
          {landingLinks.map(link => (
            <Link key={link.href} href={link.href} className='transition hover:text-[#e5d1aa]'>{link.label}</Link>
          ))}
        </nav>

        {isAuthenticated ? (
          <Link
            href='/discover'
            className='inline-flex items-center gap-2 rounded-full bg-graphite px-4 py-2.5 text-sm font-bold text-graphite-ink hover:bg-graphite-hover'
          >
            Mon espace
            <ArrowRight className='h-4 w-4' />
          </Link>
        ) : (
          <div className='flex items-center gap-2 sm:gap-3'>
            <Link
              href='/login'
              aria-label='Connexion'
              className='inline-flex items-center gap-2 rounded-full border border-[#494136] px-3 py-2.5 text-sm font-bold text-[#f4efe5] transition hover:bg-[#202228] sm:px-4'
            >
              <LogIn className='h-4 w-4' />
              <span className='min-[381px]:inline max-[380px]:sr-only'>Connexion</span>
            </Link>
            <Link
              href='/register'
              className='rounded-full bg-graphite px-4 py-2.5 text-sm font-bold text-graphite-ink hover:bg-graphite-hover sm:px-5'
            >
              Inscription
            </Link>
          </div>
        )}
      </div>

      <nav className='flex items-center justify-between gap-1 border-t border-[#494136] px-2 text-[13px] font-semibold text-[#ded6ca] sm:justify-center sm:gap-6 lg:hidden' aria-label='Navigation accueil mobile'>
        {landingLinks.map(link => (
          <Link key={link.href} href={link.href} className='inline-flex min-h-11 items-center whitespace-nowrap px-2 transition hover:text-[#e5d1aa]'>{link.label}</Link>
        ))}
      </nav>
    </header>
  )
}
