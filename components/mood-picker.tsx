'use client'

import Image from 'next/image'
import { Check } from 'lucide-react'
import { MEMBER_MOODS, type MemberMoodId } from '@/lib/member-moods'

type MoodPickerProps = {
  value: MemberMoodId[]
  onChange: (next: MemberMoodId[]) => void
  /** Large photo tiles for the welcome screen, compact rows for the profile. */
  variant?: 'tiles' | 'rows'
  disabled?: boolean
}

/** Multi-choice: a member may hold several moods at once, or none. */
export function MoodPicker ({ value, onChange, variant = 'tiles', disabled }: MoodPickerProps) {
  function toggle (id: MemberMoodId) {
    onChange(value.includes(id) ? value.filter(mood => mood !== id) : [...value, id])
  }

  if (variant === 'rows') {
    return (
      <div role='group' aria-label='Mes envies du moment' className='grid gap-2'>
        {MEMBER_MOODS.map(mood => {
          const selected = value.includes(mood.id)
          return (
            <button
              key={mood.id}
              type='button'
              aria-pressed={selected}
              disabled={disabled}
              onClick={() => toggle(mood.id)}
              className={`flex min-h-12 items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left text-sm transition ${selected ? 'border-[#d6bc87] bg-[#d6bc87]/10 text-white' : 'border-white/10 bg-white/[0.04] text-white/70'}`}
            >
              <span>
                <span className='block font-bold'>{mood.label}</span>
                <span className='block text-xs text-white/60'>{mood.line}</span>
              </span>
              <span aria-hidden className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${selected ? 'border-[#d6bc87] bg-[#d6bc87] text-black' : 'border-white/20 text-transparent'}`}>
                <Check className='h-4 w-4' />
              </span>
            </button>
          )
        })}
      </div>
    )
  }

  return (
    <div role='group' aria-label='Mes envies du moment' className='grid grid-cols-2 gap-3 lg:grid-cols-4'>
      {MEMBER_MOODS.map(mood => {
        const selected = value.includes(mood.id)
        return (
          <button
            key={mood.id}
            type='button'
            aria-pressed={selected}
            disabled={disabled}
            onClick={() => toggle(mood.id)}
            data-theme-island
            className={`group relative aspect-[3/4] overflow-hidden rounded-2xl border-2 text-left transition ${selected ? 'border-[#d6bc87] shadow-[0_0_16px_rgba(214,188,135,0.25)]' : 'border-transparent'}`}
          >
            <Image src={mood.image} alt='' fill sizes='(min-width: 1024px) 240px, 46vw' className={`object-cover transition duration-300 ${selected ? '' : 'opacity-80 group-hover:opacity-100'}`} />
            <span aria-hidden className='absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent' />
            <span aria-hidden className={`absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-full border ${selected ? 'border-[#d6bc87] bg-[#d6bc87] text-black' : 'border-white/60 bg-black/30 text-transparent'}`}>
              <Check className='h-4 w-4' />
            </span>
            <span className='absolute inset-x-0 bottom-0 p-3 sm:p-4'>
              <span className='block text-base font-black text-white sm:text-lg'>{mood.label}</span>
              <span className='mt-1 block text-xs leading-snug text-white/80 sm:text-sm'>{mood.line}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}
