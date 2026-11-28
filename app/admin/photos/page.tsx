'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, ChevronLeft, ChevronRight, RefreshCw, X } from 'lucide-react'
import { getAdminPhotoGallery, type AdminGalleryPhoto, type AdminPhotoGallery } from '@/actions/admin-photo-gallery-actions'
import { Button } from '@/components/ui/button'
import { displayMemberName } from '@/lib/display-member-name'
import MainLayout from '@/components/layout/main-layout'
import { AdminHeader } from '@/components/admin-header'
import { AdminTabs } from '@/components/admin-tabs'
import { useAuth } from '@/contexts/auth-context'

type SourceFilter = 'all' | 'avatar' | 'profile' | 'wall' | 'message'
const SOURCE_LABELS: Record<SourceFilter, string> = { all: 'Toutes', avatar: 'Photos de profil', profile: 'Galeries de profil', wall: 'Mur', message: 'Messagerie' }
const ITEM_LABELS: Record<Exclude<SourceFilter, 'all'>, string> = { avatar: 'Photo de profil', profile: 'Galerie', wall: 'Mur', message: 'Envoyée en message' }
const thumbnail = (photo: AdminGalleryPhoto, size: 'small' | 'large') =>
  `/api/admin/photos/thumbnail?source=${photo.source}&id=${photo.id}&size=${size}`

export default function AdminPhotoGalleryPage () {
  const { user } = useAuth()
  const [source, setSource] = useState<SourceFilter>('all')
  const [page, setPage] = useState(0)
  const [gallery, setGallery] = useState<AdminPhotoGallery | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [opened, setOpened] = useState<AdminGalleryPhoto | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setGallery(await getAdminPhotoGallery({ page, source }))
      setError(null)
    } catch {
      setError('La galerie est momentanément indisponible.')
    } finally {
      setLoading(false)
    }
  }, [page, source])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    if (!opened) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpened(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [opened])

  const pageCount = gallery ? Math.max(1, Math.ceil(gallery.total / gallery.pageSize)) : 1
  const memberLabel = (photo: AdminGalleryPhoto) => photo.memberName ? displayMemberName(photo.memberName) : 'Membre supprimé'

  return (
    <MainLayout user={user}>
    <div className='container py-8'>
      <AdminHeader user={user} />
      <AdminTabs />
    <main className='mx-auto w-full max-w-7xl px-4 pb-8'>
      <div className='flex flex-col justify-between gap-4 sm:flex-row sm:items-end'>
        <div>
          <p className='text-xs font-bold uppercase tracking-[0.2em] text-[#d6bc87]'>Modération</p>
          <h1 className='mt-2 text-3xl font-black'>Galerie des photos</h1>
          <p className='mt-2 max-w-2xl text-sm text-muted-foreground'>
            Photos de profil, galeries, mur et images envoyées dans la messagerie, de la plus récente à la plus
            ancienne, en copies réduites. Les albums privés n’y figurent pas. Les images de la messagerie servent
            à vérifier le respect de la charte : n’ouvrez que ce qui est nécessaire.
          </p>
        </div>
        <div className='flex flex-wrap gap-2'>
          {(Object.keys(SOURCE_LABELS) as SourceFilter[]).map(value => (
            <Button key={value} size='sm' variant={source === value ? 'default' : 'outline'} onClick={() => { setSource(value); setPage(0) }}>
              {SOURCE_LABELS[value]}
            </Button>
          ))}
          <Button size='sm' variant='outline' onClick={load} disabled={loading} aria-label='Actualiser la galerie'>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </div>

      {error ? (
        <div className='mt-6 flex gap-3 rounded-lg border border-red-500/20 bg-red-500/10 p-4 text-red-500'><AlertTriangle className='h-5 w-5' />{error}</div>
      ) : !gallery ? (
        <div className='mt-6 h-96 animate-pulse rounded-xl bg-muted' />
      ) : (
        <>
          <p aria-live='polite' className='mt-6 text-sm text-muted-foreground'>
            {gallery.total.toLocaleString('fr-FR')} image(s) · page {gallery.page + 1} / {pageCount}
          </p>
          {gallery.items.length === 0 ? (
            <p className='mt-6 rounded-lg border border-dashed p-6 text-sm text-muted-foreground'>Aucune image publiée pour ce filtre.</p>
          ) : (
            <ul className='mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6' data-testid='admin-photo-mosaic'>
              {gallery.items.map(photo => (
                <li key={`${photo.source}:${photo.id}`} className='overflow-hidden rounded-xl border border-border/60 bg-background/60'>
                  <button type='button' onClick={() => setOpened(photo)} className='block aspect-square w-full bg-muted' aria-label={`Agrandir une image de ${memberLabel(photo)}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={thumbnail(photo, 'small')} alt='' loading='lazy' decoding='async' className='h-full w-full object-cover' />
                  </button>
                  <div className='space-y-1 p-2 text-xs'>
                    <div className='truncate font-medium'>{memberLabel(photo)}</div>
                    <div className='text-muted-foreground'>
                      {photo.source === 'profile' && photo.isPrimary ? 'Galerie · photo principale' : ITEM_LABELS[photo.source]}
                      {photo.memberActive ? '' : ' · compte inactif'}
                    </div>
                    <div className='text-muted-foreground'>{photo.createdAt ? new Date(photo.createdAt).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' }) : 'Date inconnue'}</div>
                    {photo.memberId ? <Link href={`/admin/users?member=${photo.memberId}`} className='font-semibold underline'>Ouvrir la fiche</Link> : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className='mt-6 flex items-center justify-between gap-3'>
            <Button variant='outline' size='sm' onClick={() => setPage(current => Math.max(0, current - 1))} disabled={loading || gallery.page === 0}><ChevronLeft className='mr-1 h-4 w-4' />Précédente</Button>
            <Button variant='outline' size='sm' onClick={() => setPage(current => current + 1)} disabled={loading || gallery.page + 1 >= pageCount}>Suivante<ChevronRight className='ml-1 h-4 w-4' /></Button>
          </div>
        </>
      )}

      {opened ? (
        <div className='fixed inset-0 z-[90] flex items-center justify-center bg-black/85 p-4' onClick={() => setOpened(null)}>
          <div role='dialog' aria-modal='true' aria-label={`Image de ${memberLabel(opened)}`} className='relative max-h-full max-w-4xl' onClick={event => event.stopPropagation()}>
            <button type='button' onClick={() => setOpened(null)} aria-label='Fermer' className='absolute right-2 top-2 inline-flex h-11 w-11 items-center justify-center rounded-full bg-black/70 text-white'><X className='h-5 w-5' /></button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbnail(opened, 'large')} alt='' className='max-h-[85vh] w-auto rounded-xl' />
            <p className='mt-2 text-center text-sm text-white'>
              {memberLabel(opened)}
              {opened.memberId ? <> · <Link href={`/admin/users?member=${opened.memberId}`} className='underline'>Ouvrir la fiche</Link></> : null}
            </p>
          </div>
        </div>
      ) : null}
    </main>
    </div>
    </MainLayout>
  )
}
