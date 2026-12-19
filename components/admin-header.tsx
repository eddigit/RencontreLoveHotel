"use client"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { BrandLogo } from '@/components/brand-logo'
import { ExternalLink } from 'lucide-react'
import { displayMemberName } from '@/lib/display-member-name'

export function AdminHeader({ user, moderation = false }: { user?: any; moderation?: boolean }) {
  return (
    <div className='joug-lit-header mb-6 mt-2 flex flex-col gap-5 rounded-3xl border border-white/10 bg-[#15171b] p-5 shadow-2xl shadow-black/15 backdrop-blur-xl sm:p-6 lg:flex-row lg:items-center lg:justify-between'>
      <div className='flex min-w-0 items-center gap-4'>
        <Link href={moderation ? '/admin/moderateur' : '/admin'} aria-label='Joug Rencontre — Administration' className='flex w-20 shrink-0 justify-center sm:w-24 [&_img]:h-14 sm:[&_img]:h-16'>
          <BrandLogo compact priority />
        </Link>
        <div className='min-w-0'>
          <h1 className='mt-1 text-2xl font-black tracking-tight sm:text-3xl'>{moderation ? 'Espace modération' : 'Administration'}</h1>
          <p className='mt-1 break-words text-sm leading-relaxed text-[#c7c3bc]'>
            {moderation ? 'Activité de la communauté, messages et signalements.' : (
              <>Bienvenue{user?.name ? `, ${displayMemberName(user.name)}` : ''}. Pilotage, activité et sécurité de la communauté.</>
            )}
          </p>
        </div>
      </div>
      <Button asChild variant='outline' className='shrink-0 border-white/15 bg-white/[0.04]'>
        <Link href='/discover'>Retour au site <ExternalLink className='ml-2 h-4 w-4' /></Link>
      </Button>
    </div>
  )
}
