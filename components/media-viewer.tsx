'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

export type ViewerMedia = {
  url: string
  media_type: 'image' | 'audio' | 'video' | string
  mime_type?: string | null
  file_name?: string | null
}

/**
 * Ouvre un média dans la page (jamais dans un nouvel onglet : dans l'application
 * installée, un nouvel onglet fait sortir de l'app). Le bouton « retour » du
 * téléphone ferme la visionneuse au lieu de quitter la conversation.
 */
export function MediaViewerTrigger ({ media, label, className, children }: {
  media: ViewerMedia
  label?: string
  className?: string
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type='button'
        onClick={() => setOpen(true)}
        aria-label={label || `Ouvrir ${media.file_name || 'le média'}`}
        className={`${className || ''} cursor-zoom-in text-left`}
      >
        {children}
      </button>
      {open && <MediaViewer media={media} onClose={() => setOpen(false)} />}
    </>
  )
}

export function MediaViewer ({ media, onClose }: { media: ViewerMedia; onClose: () => void }) {
  const closedByHistory = useRef(false)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.history.pushState({ ...window.history.state, mediaViewer: true }, '')
    const onPop = () => { closedByHistory.current = true; onClose() }
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('popstate', onPop)
    window.addEventListener('keydown', onKey)
    closeRef.current?.focus()
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('popstate', onPop)
      window.removeEventListener('keydown', onKey)
      // Fermé par la croix ou Échap : retirer l'entrée d'historique ajoutée.
      if (!closedByHistory.current && window.history.state?.mediaViewer) window.history.back()
    }
  }, [onClose])

  const name = media.file_name || (media.media_type === 'image' ? 'Photo partagée' : 'Média partagé')

  return createPortal(
    <div
      role='dialog'
      aria-modal='true'
      aria-label={name}
      className='fixed inset-0 z-[1100] flex items-center justify-center bg-black/95 p-3 pt-[max(3.5rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]'
      onClick={onClose}
    >
      <button
        ref={closeRef}
        type='button'
        onClick={onClose}
        aria-label='Fermer'
        className='absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] rounded-full bg-white/10 p-2.5 text-white hover:bg-white/20'
      >
        <X className='h-6 w-6' />
      </button>
      <div className='flex max-h-full max-w-full items-center justify-center' onClick={event => event.stopPropagation()}>
        {media.media_type === 'image'
          ? <img src={media.url} alt={name} className='max-h-[calc(100dvh-5rem)] max-w-full object-contain' />
          : media.media_type === 'audio'
            ? <audio controls autoPlay className='w-[min(90vw,28rem)]'><source src={media.url} type={media.mime_type || undefined} /></audio>
            : <video controls autoPlay playsInline className='max-h-[calc(100dvh-5rem)] max-w-full bg-black'><source src={media.url} type={media.mime_type || undefined} /></video>}
      </div>
    </div>,
    document.body
  )
}
