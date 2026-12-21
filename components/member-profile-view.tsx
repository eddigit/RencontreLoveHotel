'use client'

import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Check, Ellipsis, Images, X } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { coverAccents, coverThemes, minPhrase, maxPhrase, normalizePhrase, validPhrase, type Cover } from '@/lib/profile-cover'
import { saveProfileCover } from '@/actions/profile-cover'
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
  const [saved, setSaved] = useState(initial)
  const [draft, setDraft] = useState(initial)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const edit = useRef<HTMLButtonElement>(null)
  const current = editing ? draft : saved
  const theme = coverThemes[current.theme]
  const accent = { '--cover-accent': coverAccents[current.accent].color } as CSSProperties
  const phrase = normalizePhrase(current.phrase)
  const count = Array.from(phrase).length
  const valid = validPhrase(current.phrase)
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
      if (id === 'couverture' && owner) {
        setEditing(true)
        history.replaceState(history.state, '', location.pathname + location.search)
        requestAnimationFrame(() => root.current?.scrollIntoView({block:'start'}))
      } else if (Object.hasOwn(sections, id)) goTo(id as Section, true)
    }
    visit()
    window.addEventListener('hashchange', visit)
    return () => window.removeEventListener('hashchange', visit)
  }, [owner])

  function navigate(event: MouseEvent<HTMLDivElement>) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.defaultPrevented) return
    const link = (event.target as Element).closest('a[href^="#"]')
    const id = link?.getAttribute('href')?.slice(1)
    if (!id || !Object.hasOwn(sections, id)) return
    event.preventDefault()
    history.replaceState(history.state, '', '#' + id)
    goTo(id as Section)
  }

  function closeEditor(notice = '') {
    setEditing(false)
    setMessage(notice)
    requestAnimationFrame(() => {
      edit.current?.focus({preventScroll:true})
      root.current?.scrollIntoView({block:'start'})
    })
  }

  async function save() {
    if (!owner || busy || !valid) return
    setBusy(true)
    setMessage('')
    try {
      const result = await saveProfileCover(draft)
      if (result.cover) {
        setSaved(result.cover)
        closeEditor('Couverture enregistrée.')
      } else setMessage(result.error)
    } catch { setMessage('Enregistrement impossible pour le moment. Réessayez.') }
    finally { setBusy(false) }
  }

  return <div ref={root} className={styles.profile} data-theme-island style={accent} data-tab={tab} data-editing={editing} onClick={navigate}>
    <div className={styles.card}>
      <div id='couverture' className={styles.hero} data-cover={current.theme} data-caption={Boolean(phrase)}>
        <img key={current.theme} className={styles.cover} src={theme.image} fetchPriority='high' alt='' />
        {phrase && <p className={styles.quote} data-size={count > 60 ? 'long' : count <= 35 ? 'short' : 'regular'}>
          <span>Envie du moment</span>{phrase}
        </p>}
        {owner && !editing && <button type='button' ref={edit} aria-label='Modifier la couverture' className={styles.edit}
          onClick={() => { setDraft(saved); setMessage(''); setEditing(true); root.current?.scrollIntoView({block:'start'}) }}>
          <Images size={17} /><span>Modifier la couverture</span>
        </button>}
      </div>
      <div className={styles.identity}>
        {identity}
        {!editing && (owner ? contact : <ProfileContact contact={contact} more={more} accent={accent} />)}
      </div>
      {!editing && navigation}
    </div>
    {editing && owner && <form className={styles.editor} onSubmit={event => {event.preventDefault(); void save()}}>
      <fieldset disabled={busy}>
        <div className={styles.heading}>
          <h2>Personnaliser mon bandeau</h2>
          <button type='button' aria-label='Annuler les modifications' onClick={() => closeEditor()}><X size={19} /></button>
        </div>
        <div className={styles.fields}>
          <div>
            <h3>Choisissez une ambiance</h3>
            <div className={styles.choices}>
              {(Object.keys(coverThemes) as Cover['theme'][]).map(key =>
                <button key={key} type='button' aria-pressed={draft.theme === key} onClick={() => setDraft({...draft, theme:key})}>
                  <img src={coverThemes[key].image} alt='' />
                  {coverThemes[key].label}
                  {draft.theme === key && <Check size={18} />}
                </button>)}
            </div>
            <div className={styles.colors}>Couleur
              {(Object.keys(coverAccents) as Cover['accent'][]).map(key =>
                <button key={key} type='button' aria-pressed={draft.accent === key} aria-label={coverAccents[key].label}
                  onClick={() => setDraft({...draft,accent:key})} style={{background:coverAccents[key].color}}>
                  {draft.accent === key && <Check size={16} />}
                </button>)}
              <small>{coverAccents[draft.accent].label}</small>
            </div>
          </div>
          <div>
            <label htmlFor='cover-phrase' className={styles.heading}>Mon envie du moment <small>{count} / {maxPhrase} · min. {minPhrase}</small></label>
            <input id='cover-phrase' placeholder='Une phrase à partager…' value={draft.phrase}
              onChange={event => setDraft({...draft,phrase:Array.from(event.target.value).slice(0,maxPhrase).join('')})}
              aria-invalid={!valid} aria-describedby='cover-help' />
            <div id='cover-help'>
              {!valid && <p role='alert'>Encore {minPhrase-count} caractère{minPhrase-count > 1 ? 's' : ''} pour afficher votre envie, ou laissez la phrase vide.</p>}
              <div className={styles.suggestions}>
                <select aria-label='Suggestions de phrases' value='' onChange={e => setDraft({...draft,phrase:e.target.value})}>
                  <option value='' disabled>Idées de phrases</option>
                  {theme.ideas.map(idea => <option key={idea}>{idea}</option>)}
                </select>
                <button type='button' disabled={!draft.phrase} onClick={() => setDraft({...draft,phrase:''})}>Masquer la phrase</button>
              </div>
              <small>Cette phrase facultative sera visible sur votre fiche. L’ambiance ne change pas vos préférences de rencontre.</small>
            </div>
          </div>
        </div>
        <div className={styles.controls}>
          <button type='button' onClick={() => {setDraft(saved);setMessage('')}}>Réinitialiser</button>
          <button type='submit' disabled={!valid || busy}>{busy ? 'Enregistrement…' : 'Enregistrer la couverture'}</button>
        </div>
      </fieldset>
    </form>}
    {message && <p className={styles.notice} role='status'>{message}</p>}
    {!editing && props[sections[section]]}
  </div>
}
