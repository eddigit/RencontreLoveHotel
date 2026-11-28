'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { getMyMoods, saveMyMoods } from '@/actions/member-mood-actions'
import { MoodPicker } from '@/components/mood-picker'
import type { MemberMoodId } from '@/lib/member-moods'

/** Welcome screen: the four moods, shown once after sign-in and reachable from the profile. */
export default function MoodsWelcomePage () {
  const router = useRouter()
  const [moods, setMoods] = useState<MemberMoodId[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    getMyMoods().then(current => { if (active) setMoods(current.moods) }).catch(() => {})
    return () => { active = false }
  }, [])

  async function enter (chosen: MemberMoodId[]) {
    setSaving(true)
    setError('')
    try {
      await saveMyMoods(chosen)
      router.replace('/discover')
    } catch {
      setError('Vos envies n’ont pas pu être enregistrées. Réessayez dans un instant.')
      setSaving(false)
    }
  }

  return (
    <main className='mx-auto flex min-h-[80vh] w-full max-w-5xl flex-col items-center px-4 py-8 text-center sm:py-12'>
      <Image src='/joug-rencontre.webp' alt='Joug Rencontre' width={130} height={110} priority className='h-auto w-[110px] rounded-2xl sm:w-[130px]' />
      <p className='mt-6 text-xs font-bold uppercase tracking-[0.2em] text-[#d6bc87]'>Bienvenue dans le cercle</p>
      <h1 className='mt-2 text-3xl font-black tracking-tight text-white sm:text-5xl'>Un site selon vos humeurs</h1>
      <p className='mt-4 max-w-2xl text-sm leading-6 text-white/70 sm:text-base'>
        Ici, personne n’est rangé dans une case. Dites ce qui vous tente en ce moment : une envie ou plusieurs.
        Vous en changez quand vous voulez depuis votre profil. Sans jugement.
      </p>

      <div className='mt-8 w-full'>
        <MoodPicker value={moods} onChange={setMoods} disabled={saving} />
      </div>

      <p className='mt-5 max-w-xl text-xs leading-5 text-white/60'>
        Vos envies sont enregistrées sur votre compte. Pour l’instant, elles ne sont pas affichées aux autres membres.
      </p>
      {error ? <p role='alert' className='mt-3 text-sm font-semibold text-[#ffb3b2]'>{error}</p> : null}

      <div className='mt-6 flex w-full max-w-sm flex-col gap-2'>
        <button
          type='button'
          disabled={saving}
          onClick={() => enter(moods)}
          className='min-h-12 rounded-xl bg-[#d6bc87] px-5 text-base font-black text-black transition hover:bg-[#e5d1aa] disabled:opacity-60'
        >
          {saving ? 'Enregistrement…' : 'Entrer dans le cercle'}
        </button>
        <button
          type='button'
          disabled={saving}
          onClick={() => enter([])}
          className='min-h-11 rounded-xl px-5 text-sm font-semibold text-white/70 transition hover:text-white'
        >
          Je choisirai plus tard
        </button>
      </div>
    </main>
  )
}
