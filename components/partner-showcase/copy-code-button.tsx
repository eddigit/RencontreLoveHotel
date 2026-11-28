'use client'

import { useState } from 'react'
import { Check, Copy } from 'lucide-react'

/** « Copier le code »: clipboard when available; the code stays selectable either way. */
export function CopyCodeButton ({ code }: { code: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')

  async function copy () {
    try {
      await navigator.clipboard.writeText(code)
      setState('copied')
    } catch {
      setState('failed')
    }
    window.setTimeout(() => setState('idle'), 2500)
  }

  return (
    <>
      <button
        type='button'
        onClick={copy}
        className='inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#d6bc87]/60 bg-[#d6bc87] px-4 text-sm font-semibold text-[#141519] transition hover:bg-[#e3cfa4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d6bc87] focus-visible:ring-offset-2 focus-visible:ring-offset-[#141519]'
      >
        {state === 'copied' ? <Check className='h-4 w-4' aria-hidden='true' /> : <Copy className='h-4 w-4' aria-hidden='true' />}
        {state === 'copied' ? 'Code copié' : 'Copier le code'}
      </button>
      <span role='status' aria-live='polite' className='sr-only'>
        {state === 'copied' ? `Code ${code} copié.` : state === 'failed' ? 'Copie impossible : sélectionnez le code pour le copier.' : ''}
      </span>
      {state === 'failed' && <span className='text-xs text-white/65'>Copie impossible ici : sélectionnez le code.</span>}
    </>
  )
}
