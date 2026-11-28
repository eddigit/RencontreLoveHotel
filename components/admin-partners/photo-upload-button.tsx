'use client'

import { useRef, useState } from 'react'
import { ImagePlus } from 'lucide-react'
import { Button } from '@/components/ui/button'

const MAX_EDGE = 2400

/** Phone photos are often over the upload limit: shrink them in the browser first. */
async function shrink (file: File): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || typeof createImageBitmap !== 'function') return file
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
    if (scale === 1 && file.size < 3_500_000) return file
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.86))
    return blob || file
  } catch {
    return file
  }
}

/** Sends one or several photos and hands back their addresses. */
export function PhotoUploadButton ({ multiple = false, label, onUploaded }: { multiple?: boolean; label: string; onUploaded: (urls: string[]) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [state, setState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null })

  async function send (files: FileList | null) {
    if (!files?.length) return
    setState({ busy: true, error: null })
    const urls: string[] = []
    let error: string | null = null
    for (const file of Array.from(files).slice(0, 12)) {
      const body = new FormData()
      const ready = await shrink(file)
      body.append('photo', ready instanceof File ? ready : new File([ready], 'photo.jpg', { type: 'image/jpeg' }))
      const response = await fetch('/api/admin/partners/photos', { method: 'POST', body }).catch(() => null)
      const data = response ? await response.json().catch(() => ({})) : {}
      if (response?.ok && typeof data.url === 'string') urls.push(data.url)
      else error = data.error || 'Envoi impossible. Vérifiez la connexion et réessayez.'
    }
    if (urls.length) onUploaded(urls)
    setState({ busy: false, error })
    if (input.current) input.current.value = ''
  }

  return (
    <span className='flex flex-col gap-1'>
      <input ref={input} type='file' accept='image/jpeg,image/png,image/webp' multiple={multiple} className='sr-only' tabIndex={-1} aria-hidden='true'
        onChange={event => send(event.target.files)} />
      <Button type='button' variant='outline' className='min-h-11' disabled={state.busy} onClick={() => input.current?.click()}>
        <ImagePlus aria-hidden='true' />{state.busy ? 'Envoi…' : label}
      </Button>
      {state.error ? <span role='alert' className='text-xs text-[#ffb3b2]'>{state.error}</span> : null}
    </span>
  )
}
