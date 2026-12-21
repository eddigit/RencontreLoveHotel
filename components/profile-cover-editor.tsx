'use client'

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { Check, Eye, Images, X } from 'lucide-react'
import { coverAccents, coverThemes, minPhrase, maxPhrase, normalizePhrase, validPhrase, type Cover } from '@/lib/profile-cover'
import { saveProfileCover } from '@/actions/profile-cover'
import styles from './member-profile-view.module.css'

export function useProfileCover(initial: Cover, owner: boolean) {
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

  const openEditor = useCallback(() => {
    if (!owner) return
    if (!editing) {
      setDraft(saved)
      setMessage('')
      setEditing(true)
    }
    requestAnimationFrame(() => root.current?.scrollIntoView({block:'start'}))
  }, [owner, editing, saved])

  useEffect(() => {
    if (!owner) return
    function followAnchor() {
      if (location.hash !== '#couverture') return
      history.replaceState(history.state, '', location.pathname + location.search)
      openEditor()
    }
    followAnchor()
    window.addEventListener('hashchange', followAnchor)
    return () => window.removeEventListener('hashchange', followAnchor)
  }, [owner, openEditor])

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

  return { root, edit, owner, editing, accent, current, theme, phrase, count, draft, setDraft, busy,
    valid, saved, message, setMessage, openEditor, closeEditor, save }
}

type CoverState = ReturnType<typeof useProfileCover>

export function ProfileCoverHero({ cover, settings = false }: { cover: CoverState, settings?: boolean }) {
  const { current, theme, phrase, count, owner, editing, edit, openEditor } = cover
  return <div id='couverture' className={styles.hero} data-cover={current.theme} data-caption={Boolean(phrase)}>
    <img key={current.theme} className={styles.cover} src={theme.image} fetchPriority='high' alt='' />
    {phrase && <p className={styles.quote} data-size={count > 60 ? 'long' : count <= 35 ? 'short' : 'regular'}>
      <span>Envie du moment</span>{phrase}
    </p>}
    {owner && !editing && !settings && <button type='button' ref={edit} aria-label='Modifier la couverture' className={styles.edit}
      onClick={openEditor}>
      <Images size={17} /><span>Modifier la couverture</span>
    </button>}
  </div>
}

export function ProfileCoverEditor({ cover }: { cover: CoverState }) {
  const { editing, owner, save, busy, closeEditor, draft, setDraft, theme, count, valid,
    saved, message, setMessage } = cover
  return <>
    {editing && owner && <form aria-labelledby='cover-editor-title' className={styles.editor} onSubmit={event => {event.preventDefault(); void save()}}>
      <fieldset disabled={busy}>
        <div className={styles.heading}>
          <h2 id='cover-editor-title'>Modifier ma couverture</h2>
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
  </>
}

export function ProfileCoverSettings({ initial, profileHref }: { initial: Cover, profileHref: string }) {
  const cover = useProfileCover(initial, true)
  return <div ref={cover.root} data-theme-island data-editing={cover.editing}
    className={[styles.profile, styles.settings].join(' ')} style={cover.accent}>
    <div className={styles.card}>
      <ProfileCoverHero cover={cover} settings />
      {!cover.editing && <div className={styles.coverActions}>
        <button type='button' ref={cover.edit} className={styles.own} onClick={cover.openEditor}>
          <Images size={17} aria-hidden />Modifier la couverture
        </button>
        <a className={styles.own} href={profileHref}><Eye size={17} aria-hidden />Voir ma fiche</a>
      </div>}
    </div>
    <ProfileCoverEditor cover={cover} />
  </div>
}
