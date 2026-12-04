'use client'

import { useEffect, useState } from 'react'
import type { MessageAttachmentInput } from '@/lib/validation'

export function AdminFlyer({ file, onChange }: { file: File | null; onChange: (file: File | null) => void }) {
  const [preview, setPreview] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    if (!file) { setPreview(''); return }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  return <div className='space-y-2 text-sm'>
    <label className='block'>Flyer du message interne (facultatif)
      <input type='file' accept='image/jpeg,image/png,image/webp' className='block w-full py-2' onChange={event => {
        const image = event.target.files?.[0]
        if (!image) return
        event.target.value = ''
        if (!['image/jpeg','image/png','image/webp'].includes(image.type) || image.size > 4 * 1024 * 1024 || !image.size) {
          setError('Choisissez une image JPG, PNG ou WebP de 4 Mo maximum.')
          onChange(null)
          return
        }
        setError('')
        onChange(image)
      }} />
    </label>
    {error && <p role='alert'>{error}</p>}
    {file && <div>{preview && <img src={preview} alt='Aperçu du flyer' className='max-h-48 max-w-full rounded-lg object-contain' />}<button type='button' onClick={() => onChange(null)}>Retirer le flyer</button></div>}
  </div>
}

export async function uploadFlyer(file: File | null): Promise<MessageAttachmentInput | undefined> {
  if (!file) return undefined
  const form = new FormData()
  form.append('file', file)
  const response = await fetch('/api/messages/attachments', { method: 'POST', body: form })
  if (!response.ok) throw new Error('Le transfert du flyer a échoué.')
  return (await response.json()).attachment
}
