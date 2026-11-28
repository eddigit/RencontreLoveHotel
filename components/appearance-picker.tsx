'use client'

import { useEffect, useState } from 'react'
import { useTheme } from 'next-themes'
import { SITE_THEMES } from '@/lib/site-themes'

/** Lets a member choose the Nuit, Ivoire or Blanc appearance on this device. */
export function AppearancePicker () {
  const { theme, setTheme } = useTheme()
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const current = mounted ? theme : undefined

  return (
    <div className='rounded-2xl border border-[#3b3b38] bg-[#1a1c21] p-5'>
      <h3 className='font-black'>Apparence</h3>
      <p className='mt-2 text-sm leading-6 text-[#d7cfbf]'>Le choix s’applique à cet appareil.</p>
      <div role='group' aria-label='Apparence du site' className='mt-4 grid grid-cols-3 gap-2'>
        {SITE_THEMES.map(option => {
          const selected = current === option.id
          return (
            <button
              key={option.id}
              type='button'
              aria-pressed={selected}
              onClick={() => setTheme(option.id)}
              className={`flex min-h-11 items-center justify-center gap-2 rounded-xl border px-2 text-sm font-bold transition ${selected ? 'border-[#d6bc87] bg-[#d6bc87]/10 text-white' : 'border-white/10 bg-white/[0.04] text-white/70'}`}
            >
              <span aria-hidden className='h-3.5 w-3.5 shrink-0 rounded-full border border-[#8a8478]' style={{ background: option.color }} />
              {option.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
