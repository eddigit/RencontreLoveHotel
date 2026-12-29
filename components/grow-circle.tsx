'use client'

import { useEffect, useState } from 'react'
import { ChevronDown, Share2 } from 'lucide-react'
import { MemberReferralLink } from './member-referral-link'

const films = [
  { title: 'JOUG en une minute', file: 'presentation', url: 'https://youtu.be/8rbfYmrUvK4' },
  { title: 'Un profil, plusieurs envies', file: 'envies', url: 'https://www.instagram.com/jougrencontre/reel/DhWJBkgAVi-/' },
]
const networks = [
  ['Instagram', 'https://www.instagram.com/jougrencontre/'],
  ['Facebook', 'https://www.facebook.com/profile.php?id=61597736142887'],
  ['YouTube', 'https://www.youtube.com/@jougrencontre'],
]
const action = 'inline-flex min-h-11 items-center justify-center rounded-xl border border-white/20 px-4 text-sm font-medium hover:border-[#d6bc87] focus-visible:outline-offset-4'

function ShareVideo({ file }: { file: string }) {
  const src = '/cercle/' + file + '.mp4'
  const name = 'JOUG-' + file + '.mp4'
  const [video, setVideo] = useState<File | null>()
  const [failed, setFailed] = useState(false)

  // Keep the share call synchronous with the tap, even on a slow connection.
  useEffect(() => {
    if (!navigator.share || !navigator.canShare) {
      setVideo(null)
      return
    }
    const controller = new AbortController()
    const { signal } = controller
    async function prepare() {
      try {
        const response = await fetch(src, { signal })
        if (!response.ok || !response.headers.get('content-type')?.startsWith('video/mp4')) throw new Error()
        const clip = new File([await response.blob()], name, { type: 'video/mp4' })
        if (!signal.aborted) setVideo(clip.size && navigator.canShare({ files: [clip] }) ? clip : null)
      } catch {
        if (!signal.aborted) setVideo(null)
      }
    }
    void prepare()
    return () => controller.abort()
  }, [name, src])

  async function sendVideo() {
    if (!video) return
    setFailed(false)
    try {
      await navigator.share({ files: [video] })
    } catch (error) {
      if ((error as Error).name !== 'AbortError') setFailed(true)
    }
  }

  return (
    <div className='space-y-2'>
      <div className='flex flex-wrap gap-2'>
        {video !== null && <button type='button' disabled={!video} onClick={sendVideo}
          className={action + ' gap-2 bg-[#d6bc87] text-black disabled:opacity-60'}>
          <Share2 className='size-4' />{video ? 'Partager le fichier vidéo' : 'Préparation de la vidéo…'}
        </button>}
        <a className={action} href={src} download={name}>Télécharger le MP4</a>
      </div>
      <p className='text-sm text-[#c9c7c2]' role='status'>
        {failed || video === null
          ? 'Pour publier la vidéo, téléchargez le MP4 puis ajoutez-le à une publication dans votre application.'
          : 'Choisissez votre application et confirmez la publication depuis votre compte.'}
        {' '}Réservez la diffusion aux adultes et activez la mention IA pour la voix et les visuels.
      </p>
    </div>
  )
}

export function GrowCircle() {
  const [open, setOpen] = useState(false)
  const [index, setIndex] = useState(1)
  const [notice, setNotice] = useState('')
  const film = films[index]
  const url = encodeURIComponent(film.url)

  async function copy() {
    try {
      await navigator.clipboard.writeText(film.url)
      setNotice('Lien public copié. Collez-le dans votre message ou dans le sticker Lien de votre Story.')
    } catch {
      setNotice('Copiez ce lien public manuellement : ' + film.url)
    }
  }

  async function send() {
    if (!navigator.share) return copy()
    try {
      await navigator.share({ title: film.title, url: film.url })
    } catch (error) {
      if ((error as Error).name !== 'AbortError') await copy()
    }
  }

  return (
    <section id='partager' className='scroll-mt-24 rounded-2xl border border-[#d6bc87]/30 bg-[#19181a] text-[#f1eee8]'>
      <button type='button' aria-expanded={open} aria-controls='circle-tools' onClick={() => setOpen(!open)}
        className='flex w-full items-center gap-3 p-4 text-left'>
        <Share2 className='size-5 shrink-0 text-[#d6bc87]' />
        <span className='flex-1'><strong className='block text-lg'>Faites grandir le cercle</strong>
          <span className='text-sm text-[#d6bc87]'>Partager une vidéo ou inviter un proche</span>
        </span>
        <ChevronDown className={open ? 'rotate-180' : ''} />
      </button>
      <div id='circle-tools' hidden={!open}>
        {open && <div className='space-y-4 border-t border-white/10 p-4'>
          <p className='text-sm'>Ces vidéos publiques ne contiennent ni votre profil ni votre parrainage. Partagez-les uniquement avec des adultes. Rien ne part automatiquement.</p>
          <div className='flex flex-wrap gap-2'>
            {films.map((item, i) => <button key={item.file} type='button' aria-pressed={i === index}
              className={action + ' aria-pressed:bg-[#d6bc87] aria-pressed:text-black'}
              onClick={() => { setIndex(i); setNotice('') }}>{item.title}</button>)}
          </div>
          <video key={film.file} controls playsInline preload='none' aria-label={film.title}
            className='max-h-[55vh] w-full rounded-xl bg-black' poster={'/cercle/' + film.file + '.jpg'}
            src={'/cercle/' + film.file + '.mp4'} />
          <ShareVideo key={'share-' + film.file} file={film.file} />
          <h3 className='text-sm font-semibold'>Partager seulement le lien public</h3>
          <div className='flex flex-wrap gap-2'>
            <a className={action} target='_blank' rel='noreferrer' href={'https://www.facebook.com/sharer/sharer.php?u=' + url}>Facebook</a>
            <a className={action} target='_blank' rel='noreferrer' href={'https://wa.me/?text=' + url}>WhatsApp</a>
            <button type='button' className={action} onClick={copy}>Instagram · Copier le lien</button>
            <button type='button' className={action} onClick={send}>Autres applications</button>
          </div>
          <p role='status' className='break-words text-sm text-[#d6bc87]'>{notice}</p>
          <div className='flex flex-wrap items-center gap-x-4 text-sm'>
            <strong>Suivre JOUG</strong>
            {networks.map(([name, href]) => <a className='py-3 underline underline-offset-4' key={name} href={href} target='_blank' rel='noreferrer'>{name}</a>)}
          </div>
          <MemberReferralLink />
        </div>}
      </div>
    </section>
  )
}
