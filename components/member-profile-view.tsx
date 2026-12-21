'use client'

import { useEffect, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Ellipsis } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import type { Cover } from '@/lib/profile-cover'
import { ProfileCoverEditor, ProfileCoverHero, useProfileCover } from '@/components/profile-cover-editor'
import styles from './member-profile-view.module.css'

type Props = {
  initial: Cover
  owner: boolean
  identity: ReactNode
  contact: ReactNode
  more: ReactNode
  navigation: ReactNode
  presentation: ReactNode
  tastes: ReactNode
  gallery: ReactNode
  reviews: ReactNode
}

const sections = { descriptif: 'presentation', gouts: 'tastes', galerie: 'gallery', 'album-prive': 'gallery', mots: 'reviews' } as const
type Section = keyof typeof sections

function ProfileContact({ contact, more, accent }: Pick<Props, 'contact' | 'more'> & {accent: CSSProperties}) {
  const [mobile, setMobile] = useState(false)
  useEffect(() => {
    const media = matchMedia('(max-width:740px)')
    const update = () => setMobile(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  const actions = <div id='contact' data-theme-island className={styles.contact} style={accent}>
    <div className={styles.primary}>{contact}</div>
    <Dialog>
      <DialogTrigger className={styles.more} aria-label='Plus d’options'><Ellipsis size={19} /></DialogTrigger>
      <DialogContent data-theme-island aria-describedby={undefined} className='max-h-[85dvh] w-[94vw] overflow-y-auto rounded-2xl bg-[#141519] text-[#ecebe7]'>
        <DialogTitle>Options du profil</DialogTitle>
        {more}
      </DialogContent>
    </Dialog>
  </div>
  return mobile ? createPortal(actions, document.body) : actions
}

export function ProfileMessageDialog({children}: {children: ReactNode}) {
  return <Dialog>
    <DialogTrigger>Écrire un message</DialogTrigger>
    <DialogContent data-theme-island aria-describedby={undefined} className='max-h-[85dvh] w-[94vw] overflow-y-auto rounded-2xl bg-[#141519] text-[#ecebe7]'>
      <DialogTitle>Écrire un message</DialogTitle>
      {children}
    </DialogContent>
  </Dialog>
}

export function MemberProfileView(props: Props) {
  const { initial, owner, identity, contact, more, navigation } = props
  const [section, setSection] = useState<Section>('descriptif')
  const cover = useProfileCover(initial, owner)
  const { root, accent, editing } = cover
  const tab = section === 'album-prive' ? 'galerie' : section

  useEffect(() => {
    root.current?.querySelectorAll('nav a').forEach(link => {
      if (link.getAttribute('href') === '#' + tab) link.setAttribute('aria-current', 'location')
      else link.removeAttribute('aria-current')
    })
  }, [tab, editing])

  function goTo(id: Section, deep = false) {
    setSection(id)
    requestAnimationFrame(() => {
      const nav = root.current?.querySelector('nav')
      if (deep || id === 'album-prive') document.getElementById(id)?.scrollIntoView({block:'start'})
      else if (nav && (nav.getBoundingClientRect().top < 70 || nav.getBoundingClientRect().bottom > innerHeight - 190)) nav.scrollIntoView({block:'start'})
    })
  }
  useEffect(() => {
    function visit() {
      const id = location.hash.slice(1)
      if (Object.hasOwn(sections, id)) goTo(id as Section, true)
    }
    visit()
    window.addEventListener('hashchange', visit)
    return () => window.removeEventListener('hashchange', visit)
  }, [])

  function navigate(event: MouseEvent<HTMLDivElement>) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.defaultPrevented) return
    const link = (event.target as Element).closest('a[href^="#"]')
    const id = link?.getAttribute('href')?.slice(1)
    if (!id || !Object.hasOwn(sections, id)) return
    event.preventDefault()
    history.replaceState(history.state, '', '#' + id)
    goTo(id as Section)
  }

  return <div ref={root} className={styles.profile} data-theme-island style={accent} data-tab={tab} data-editing={editing} onClick={navigate}>
    <div className={styles.card}>
      <ProfileCoverHero cover={cover} />
      <div className={styles.identity}>
        {identity}
        {!editing && (owner ? contact : <ProfileContact contact={contact} more={more} accent={accent} />)}
      </div>
      {!editing && navigation}
    </div>
    <ProfileCoverEditor cover={cover} />
    {!editing && props[sections[section]]}
  </div>
}
