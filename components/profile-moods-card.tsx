'use client'

import { useEffect, useState } from 'react'
import { getMyMoods, saveMyMoods } from '@/actions/member-mood-actions'
import { MoodPicker } from '@/components/mood-picker'
import type { MemberMoodId } from '@/lib/member-moods'

/** Profile card where a member changes their moods of the moment. */
export function ProfileMoodsCard () {
  const [moods, setMoods] = useState<MemberMoodId[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'saving' | 'saved' | 'error'>('loading')

  useEffect(() => {
    let active = true
    getMyMoods()
      .then(current => { if (active) { setMoods(current.moods); setStatus('ready') } })
      .catch(() => { if (active) setStatus('error') })
    return () => { active = false }
  }, [])

  async function change (next: MemberMoodId[]) {
    const previous = moods
    setMoods(next)
    setStatus('saving')
    try {
      await saveMyMoods(next)
      setStatus('saved')
    } catch {
      setMoods(previous)
      setStatus('error')
    }
  }

  return (
    <div className='rounded-2xl border border-[#3b3b38] bg-[#1a1c21] p-5'>
      <h3 className='font-black'>Mes envies du moment</h3>
      <p className='mt-2 text-sm leading-6 text-[#d7cfbf]'>
        Une ou plusieurs, à changer quand vous voulez. Sans jugement.
      </p>
      <div className='mt-4'>
        <MoodPicker variant='rows' value={moods} onChange={change} disabled={status === 'loading' || status === 'saving'} />
      </div>
      <p role='status' className='mt-3 min-h-5 text-xs text-[#d7cfbf]'>
        {status === 'saved' ? 'Enregistré.' : status === 'error' ? 'Enregistrement impossible. Réessayez dans un instant.' : 'Pour l’instant, vos envies ne sont pas affichées aux autres membres.'}
      </p>
    </div>
  )
}
