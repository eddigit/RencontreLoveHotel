'use client'

import 'react-easy-crop/react-easy-crop.css'
import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react'
import dynamic from 'next/dynamic'
import type { CropperProps } from 'react-easy-crop'
import { ZoomIn, ZoomOut } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { prepareImageForUpload } from '@/lib/image-preparation'
import { cropPhoto, type CropArea } from '@/lib/photo-crop'

const Cropper = dynamic(() => import('react-easy-crop').then(module => module.default as ComponentType<Partial<CropperProps>>), { ssr: false })
const MAX_ZOOM = 4

type Request = { file: File; url: string; resolve: (file: File | null) => void }

/**
 * Asks the member how to frame a profile photo.
 * `cropImage` resolves with the square photo, or null when the member cancels.
 */
export function usePhotoCrop() {
  const [request, setRequest] = useState<Request | null>(null)
  const current = useRef<Request | null>(null)

  const finish = useCallback((file: File | null) => {
    const pending = current.current
    if (!pending) return
    current.current = null
    setRequest(null)
    URL.revokeObjectURL(pending.url)
    pending.resolve(file)
  }, [])

  useEffect(() => () => finish(null), [finish])

  const cropImage = useCallback(async (original: File) => {
    // Converts HEIC and lightens very large pictures before they are displayed.
    const file = await prepareImageForUpload(original)
    finish(null)
    return new Promise<File | null>(resolve => {
      const next = { file, url: URL.createObjectURL(file), resolve }
      current.current = next
      setRequest(next)
    })
  }, [finish])

  return { cropImage, cropDialog: request ? <PhotoCropDialog key={request.url} request={request} finish={finish} /> : null }
}

function PhotoCropDialog({ request, finish }: { request: Request; finish: (file: File | null) => void }) {
  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [ready, setReady] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const area = useRef<CropArea | null>(null)

  async function confirm() {
    if (!area.current || saving) return
    setSaving(true)
    setError('')
    try {
      const image = new Image()
      image.src = request.url
      await image.decode()
      finish(await cropPhoto(image, area.current, request.file.name))
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : 'Le recadrage n’a pas abouti. Réessayez.')
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !saving) finish(null) }}>
      <DialogContent
        // The frame is measured when it opens: an opening animation would distort the measure.
        style={{ animation: 'none' }}
        onInteractOutside={event => event.preventDefault()}
        className='max-h-[96dvh] w-[calc(100%-1.5rem)] max-w-[460px] gap-3 overflow-y-auto rounded-3xl border-[#d6bc87]/40 bg-[#15161a] p-4 text-white sm:rounded-3xl sm:p-6'
      >
        <DialogTitle className='pr-8 text-xl font-black'>Cadrez votre photo</DialogTitle>
        <DialogDescription className='text-sm leading-5 text-white/75'>
          Déplacez la photo et zoomez. Le cercle montre ce qui apparaît dans les listes et les messages, le carré ce qui apparaît sur les cartes.
        </DialogDescription>
        <div className='relative h-[min(72vw,46dvh)] min-h-[200px] w-full overflow-hidden rounded-2xl bg-black sm:h-[min(400px,50dvh)]'>
          <Cropper
            image={request.url}
            crop={crop}
            zoom={zoom}
            minZoom={1}
            maxZoom={MAX_ZOOM}
            aspect={1}
            showGrid={false}
            disableAutomaticStylesInjection
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onCropComplete={(_, pixels) => { area.current = pixels; setReady(true) }}
            mediaProps={{ onError: () => setError('Cette photo ne peut pas être affichée. Choisissez-en une autre.') }}
            cropperProps={{ 'aria-label': 'Cadre de la photo, déplaçable avec les flèches du clavier' }}
            classes={{ cropAreaClassName: 'joug-crop-frame' }}
          />
        </div>
        <label className='flex items-center gap-3 text-white/70'>
          <span className='sr-only'>Zoom</span>
          <ZoomOut aria-hidden className='size-5 shrink-0' />
          <input type='range' min={1} max={MAX_ZOOM} step={0.01} value={zoom} onChange={event => setZoom(Number(event.target.value))} className='h-11 w-full accent-[#d6bc87]' />
          <ZoomIn aria-hidden className='size-5 shrink-0' />
        </label>
        {error && <p role='alert' className='text-sm text-rose-200'>{error}</p>}
        <div className='grid grid-cols-2 gap-2'>
          <button type='button' onClick={() => finish(null)} disabled={saving} className='min-h-11 rounded-full border border-white/30 px-4 font-semibold'>Annuler</button>
          <button type='button' onClick={confirm} disabled={!ready || saving} className='min-h-11 rounded-full bg-[#d6bc87] px-4 font-bold text-black disabled:opacity-60'>{saving ? 'Un instant…' : 'Valider'}</button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
