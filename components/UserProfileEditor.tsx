'use client'

import { feelingStatement } from '@/lib/profile-completion'
import { ProfileField, ProfileSaveState, useRefreshProfile } from '@/components/profile-guide'
import { ProfileCoach } from '@/components/profile-coach'
import { ProfilePictogram } from '@/components/profile-pictogram'
import { MAXIMUM_MEMBER_AGE, MINIMUM_MEMBER_AGE, MINOR_AGE_MESSAGE, PROFILE_AGE_MESSAGE, profileAge } from '@/lib/member-age'
import { BirthdayField } from '@/components/birthday-field'
import { useState } from 'react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { Camera, Crop, Images, Plus, Save, X } from 'lucide-react'
import { DesireIcon } from '@/components/desire-icon'
import { MeetingCategories } from '@/components/meeting-categories'
import { selectedMeetingCategories } from '@/lib/meeting-categories'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import Image from 'next/image'
import { defaultMemberImage } from '@/lib/default-member-image'
import {
  memberIdentityFromStatus,
  bdsmRoleOptions,
  profileTypeOptions,
  fantasyOptions,
  relationshipIntentOptions,
  seekingProfileTypeOptions,
  type MemberStatus
} from '@/lib/member-profile-types'
import { usePhotoCrop } from '@/components/photo-crop-dialog'
import { uploadProfilePhoto } from '@/lib/profile-photo-upload'


export function UserProfileEditor ({
  user,
  onSave
}: {
  user: any
  onSave: (data: any) => void
}) {
  const refreshProfile = useRefreshProfile()
  const { update } = useSession()
  const { cropImage, cropDialog } = usePhotoCrop()
  const [form, setForm] = useState(() => {
    let interests = user.interests
    if (typeof interests === 'string') {
      try {
        interests = interests ? JSON.parse(interests) : []
      } catch {
        interests = []
      }
    }
    if (!Array.isArray(interests)) {
      interests = []
    }
    const parseTags = (value: unknown) => {
      if (Array.isArray(value)) return value.filter(item => typeof item === 'string')
      if (typeof value !== 'string') return []
      try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed.filter(item => typeof item === 'string') : [] } catch { return [] }
    }
    return {
      name: user.name || '',
      status: user.status || '',
      bio: user.bio || '',
      location: user.location || '',
      age: user.age || '',
      orientation: user.orientation || '',
      gender: user.gender || '',
      birthday: user.birthday || '',
      interests,
      likes: parseTags(user.likes),
      dislikes: parseTags(user.dislikes),
      seekingProfileTypes: Array.isArray(user.seekingProfileTypes) ? user.seekingProfileTypes : [],
      relationshipIntents: Array.isArray(user.relationshipIntents) ? user.relationshipIntents : [],
      bdsmRoles: Array.isArray(user.bdsmRoles) ? user.bdsmRoles : [],
      bdsmRolesPublic: user.bdsmRolesPublic === true,
      avatar: user.avatar || '',
      display_profile:
        typeof user.display_profile === 'boolean' ? user.display_profile : true // default true
    }
  })
  const age = profileAge(form.birthday, form.age)
  const ageError = age === null ? PROFILE_AGE_MESSAGE : age < MINIMUM_MEMBER_AGE ? MINOR_AGE_MESSAGE : ''
  const [saving, setSaving] = useState(false)
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saved' | 'error'>('idle')
  const [likesDraft, setLikesDraft] = useState(() => {
    try { const value = typeof user.likes === 'string' ? JSON.parse(user.likes) : user.likes; return Array.isArray(value) ? value.join(', ') : '' } catch { return '' }
  })
  const [dislikesDraft, setDislikesDraft] = useState(() => {
    try { const value = typeof user.dislikes === 'string' ? JSON.parse(user.dislikes) : user.dislikes; return Array.isArray(value) ? value.join(', ') : '' } catch { return '' }
  })
  const [newInterest, setNewInterest] = useState('')
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [uploadMessage, setUploadMessage] = useState<string | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)

  function handleChange (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) {
    setForm({ ...form, [e.target.name]: e.target.value })
  }

  function handleSelectChange (name: string, value: string) {
    setForm({ ...form, [name]: value })
  }

  function handleStatusChange (value: string) {
    const identity = memberIdentityFromStatus(value as MemberStatus)
    setForm({ ...form, ...identity })
  }

  function handleAddInterest () {
    if (newInterest.trim() && !form.interests.includes(newInterest.trim())) {
      setForm({ ...form, interests: [...form.interests, newInterest.trim()] })
      setNewInterest('')
    }
  }

  function handleRemoveInterest (interest: string) {
    setForm({
      ...form,
      interests: form.interests.filter((i: string) => i !== interest)
    })
  }

  function toggleMatchingSelection (field: 'seekingProfileTypes' | 'relationshipIntents' | 'bdsmRoles', value: string) {
    setForm(current => {
      if (field === 'relationshipIntents' && value === 'bdsm') {
        const bdsmIsSelected = selectedMeetingCategories(current.relationshipIntents, current.bdsmRolesPublic, current.bdsmRoles).includes('bdsm')
        return bdsmIsSelected
          ? { ...current, relationshipIntents: current.relationshipIntents.filter((item: string) => item !== 'bdsm'), bdsmRolesPublic: false }
          : { ...current, relationshipIntents: [...current.relationshipIntents, 'bdsm'] }
      }
      return {
        ...current,
        [field]: field === 'bdsmRoles' && value === 'none'
          ? (current.bdsmRoles.includes('none') ? [] : ['none'])
          : (current[field].includes(value)
              ? current[field].filter((item: string) => item !== value)
              : [...(field === 'bdsmRoles' ? current[field].filter((item: string) => item !== 'none') : current[field]), value])
      }
    })
  }

  async function handleImageChange (e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.target
    const file = input.files?.[0]
    if (!file) return
    await savePhoto(async () => file)
    input.value = ''
  }

  function handleRecrop () {
    return savePhoto(async () => {
      const response = await fetch(form.avatar)
      const blob = response.ok ? await response.blob() : null
      if (!blob?.type.startsWith('image/')) throw new Error("Votre photo n'a pas pu être rouverte. Choisissez-la à nouveau.")
      return new File([blob], 'photo', { type: blob.type })
    })
  }

  async function savePhoto (load: () => Promise<File>) {
    if (uploading) return
    setUploadMessage(null)
    setUploadError(null)
    setUploading(true)
    setUploadProgress(0)
    try {
      const cropped = await cropImage(await load())
      if (!cropped) return
      const result = await uploadProfilePhoto({
        file: cropped,
        purpose: 'avatar',
        userId: String(user.id),
        onProgress: setUploadProgress
      })

      setForm(current => ({ ...current, avatar: result.url }))
      try { await update() } catch {}
      setUploadMessage('Photo enregistrée')
      refreshProfile()
    } catch (error) {
      setUploadError(
        error instanceof Error
          ? error.message
          : "La photo n'a pas pu être envoyée."
      )
    } finally {
      setUploading(false)
      setUploadProgress(0)
    }
  }

  async function handleRemoveImage () {
    setUploading(true)
    setUploadMessage(null)
    setUploadError(null)
    try {
      const response = await fetch('/api/photos/upload', { method: 'DELETE' })
      const result = await response.json()
      if (!response.ok) {
        throw new Error(result?.error || "L'avatar n'a pas pu être supprimé.")
      }
      setForm(current => ({ ...current, avatar: '' }))
      await update()
      setUploadMessage('Photo supprimée. Avatar proposé rétabli.')
      refreshProfile()
    } catch (error) {
      setUploadError(
        error instanceof Error
          ? error.message
          : "L'avatar n'a pas pu être supprimé."
      )
    } finally {
      setUploading(false)
    }
  }

  async function handleSubmit (e: React.FormEvent) {
    e.preventDefault()
    if (ageError) {
      document.getElementById(form.birthday ? 'profile-birthday' : 'profile-age')?.focus()
      return
    }
    setSaving(true)
    setSaveStatus('idle')
    const toTags = (draft: string) => draft.split(',').map(item => item.trim()).filter(Boolean)
    try {
      await onSave({ ...form, age, likes: toTags(likesDraft), dislikes: toTags(dislikesDraft) })
      try { await update() } catch { /* The profile itself was saved. */ }
      setSaveStatus('saved')
      refreshProfile()
    } catch {
      // The button must never stay stuck: say it failed, keep what the member typed.
      setSaveStatus('error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className='member-profile-editor rounded-2xl border border-[#111821] bg-[#0a0f15] p-4 text-[#ecebe7] sm:p-6'>
      <ProfileSaveState.Provider value={{ saving, failed: saveStatus === 'error' }}>
      {cropDialog}
      <form onSubmit={handleSubmit} className='space-y-6'>
        <div className='grid gap-6 member-profile-layout'>
          <div className='space-y-4'>
            <div>
              <h3 className='text-xl font-black'>Identité visible</h3>
              <p className='mt-2 text-sm leading-6 text-white/58'>
                Ces informations structurent la découverte et la compatibilité.
              </p>
            </div>
            <div className='relative mx-auto w-fit'>
            <button
              type='button'
              onClick={handleRemoveImage}
              disabled={uploading}
              className='absolute bottom-3 right-3 z-10 rounded-full bg-red-500 p-2 text-white'
              style={{ display: form.avatar.length > 0 ? 'block' : 'none' }}
              aria-label='Retirer la photo'
            >
              <X className='h-4 w-4' />
            </button>
            <div className='h-48 w-48 overflow-hidden rounded-3xl border border-[#111821] bg-[#04070b] shadow-lg'>
              <Image
                src={defaultMemberImage({
                  avatar: form.avatar,
                  status: form.status,
                  gender: form.gender
                })}
                alt={form.name}
                width={200}
                height={200}
                className='h-full w-full object-cover '
              />
            </div>
          </div>
          <ProfileField step='avatar'>
            <label htmlFor='profile-avatar' className='mb-2 block text-sm font-semibold'>Photo principale</label>
            <Input
              id='profile-avatar'
              type='file'
              accept='image/*'
              onChange={handleImageChange}
              disabled={uploading}
              className='border-white/10 bg-white/[0.06] text-white file:text-white'
            />
          </ProfileField>
          {form.avatar && (
            <div>
              <Button type='button' variant='outline' onClick={handleRecrop} disabled={uploading} className='min-h-11 w-full border-white/12 bg-white/[0.04]'>
                <Crop aria-hidden className='mr-2 h-4 w-4' />
                Recadrer ma photo
              </Button>
              <p className='mt-2 text-xs leading-5 text-white/65'>Pour un cadre plus large, choisissez à nouveau la photo d’origine.</p>
            </div>
          )}
          <p className='text-xs font-medium leading-5 text-white/65'>
            Toutes les photos sont acceptées (JPG, PNG, WebP, HEIC iPhone), sans limite de poids : elles sont optimisées automatiquement avant l’envoi.
          </p>
          {uploading && (
            <p className='text-sm font-medium text-[#94ffc9]'>{uploadProgress > 0 ? `Envoi de la photo : ${uploadProgress} %` : 'Préparation de la photo…'}</p>
          )}
          {uploadMessage && (
            <p role='status' className='text-sm font-medium text-[#94ffc9]'>
              {uploadMessage}
            </p>
          )}
          {uploadError && (
            <p role='alert' className='rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-100'>
              {uploadError}
            </p>
          )}
          <p className='flex items-center gap-2 text-xs text-white/48'>
            <Camera className='h-3.5 w-3.5' />
            Une photo claire augmente fortement les demandes.
          </p>
          <Button asChild variant='outline' className='w-full border-white/12 bg-white/[0.04]'>
            <a href='#couverture'>
              <Images aria-hidden className='mr-2 h-4 w-4' />
              Modifier la couverture
            </a>
          </Button>
          <Button asChild variant='outline' className='w-full border-white/12 bg-white/[0.04]'>
            <Link href='/profile?tab=photos'>
              <Images className='mr-2 h-4 w-4' />
              Ajouter d&apos;autres photos
            </Link>
          </Button>
          </div>
          <div className='grid gap-4 member-profile-columns'>
          {/* Admin-only: Switch to control display_profile */}
          {user.role === 'admin' && (
            <div className='flex items-center gap-2 max-w-sm'>
              <label htmlFor='display_profile' className='font-medium'>
                Afficher mon profil dans Découvrir
              </label>
              <input
                id='display_profile'
                type='checkbox'
                checked={form.display_profile}
                onChange={e =>
                  setForm({ ...form, display_profile: e.target.checked })
                }
                className='accent-purple-600 scale-125'
              />
            </div>
          )}
          <ProfileField step='name'>
            <label htmlFor='profile-name' className='mb-2 block text-sm font-semibold'>Nom public</label>
            <Input
              id='profile-name'
              name='name'
              value={form.name}
              onChange={handleChange}
              className='h-12 rounded-2xl border-white/10 bg-white/[0.06] text-white placeholder:text-white/40'
              placeholder='Nom public'
            />
          </ProfileField>
          <div className='member-profile-wide rounded-2xl border border-white/10 p-4'>
            <label className="flex items-center gap-3 font-semibold"><Checkbox checked={form.bio.split('\n').includes(feelingStatement)} onCheckedChange={checked => {
              setForm(current => {
                const lines = current.bio.split('\n').filter((line: string) => line !== feelingStatement)
                return { ...current, bio: [...lines, ...(checked ? [feelingStatement] : [])].join('\n').trim() }
              })
            }} />Au feeling</label>
            <p className="mt-2 text-sm">Ajoute à votre présentation « Je verrai selon la personne que je rencontre ». Vous pouvez laisser les envies détaillées ouvertes.</p>
          </div>
          <ProfileCoach onApply={draft => setForm(current => ({ ...current, bio: [current.bio.trim(), draft].filter(Boolean).join('\n\n') }))} />
          <div id='matching-preferences' className='member-profile-wide rounded-2xl border border-white/10 bg-white/[0.03] p-4'>
            <h4 className='font-black'>Qui souhaitez-vous rencontrer ?</h4>
            <p className='mt-1 text-sm text-white/58'>Choisissez les profils que vous souhaitez rencontrer.</p>
            <div className='mt-3 grid gap-2 member-profile-columns'>
              {seekingProfileTypeOptions.map(option => (
                <label key={option.value} className='flex items-center gap-2 text-sm'>
                  <Checkbox checked={form.seekingProfileTypes.includes(option.value)} onCheckedChange={() => toggleMatchingSelection('seekingProfileTypes', option.value)} />
                  {option.label}
                </label>
              ))}
            </div>
          </div>
          <div className='member-profile-wide rounded-2xl border border-white/10 bg-white/[0.03] p-4'>
            <h4 className='font-black'>Intentions de relation</h4>
            <p className='mt-1 text-sm text-white/65'>Chaque envie sélectionnée apparaît sur votre fiche et dans les filtres des membres.</p>
            <div className='mt-3'><MeetingCategories selected={selectedMeetingCategories(form.relationshipIntents, form.bdsmRolesPublic, form.bdsmRoles)} onToggle={value => toggleMatchingSelection('relationshipIntents', value)} /></div>
            <div className='mt-3 grid gap-2 member-profile-columns'>
              {relationshipIntentOptions.filter(option => !['classic', 'libertine', 'bdsm', 'discreet'].includes(option.value)).map(option => (
                <label key={option.value} className='flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-white/5 px-3 py-2 text-sm transition-colors hover:bg-white/10 has-[[data-state=checked]]:bg-graphite has-[[data-state=checked]]:text-[#ecd9b0]'>
                  <Checkbox checked={form.relationshipIntents.includes(option.value)} onCheckedChange={() => toggleMatchingSelection('relationshipIntents', option.value)} />
                  <DesireIcon value={option.value} />
                  {option.label}
                </label>
              ))}
            </div>
          </div>
          <div role='group' aria-labelledby='profile-fantasies-title' className='member-profile-wide rounded-2xl border border-white/10 bg-white/[0.03] p-4'>
            <h4 id='profile-fantasies-title' className='font-black'>Mes envies et fantasmes</h4>
            <p className='mt-1 text-sm text-white/65'>Choisissez les envies que vous souhaitez partager avec les membres. Elles apparaîtront sur votre fiche, dans la recherche et compteront pour vos affinités. Vous pouvez les retirer à tout moment.</p>
            <div className='mt-3 flex flex-wrap gap-2'>
              {fantasyOptions.map(option => <button key={option.value} type='button' aria-pressed={form.relationshipIntents.includes(option.value)} onClick={() => toggleMatchingSelection('relationshipIntents', option.value)} className='inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/15 px-3 text-sm aria-pressed:border-[#d6bc87] aria-pressed:text-[#ecd9b0]'><ProfilePictogram value={option.value} />{option.label}</button>)}
            </div>
          </div>
          <div className='member-profile-wide rounded-2xl border border-white/10 bg-white/[0.03] p-4'>
            <h4 className='font-black'>Affinités BDSM</h4>
            <p className='mt-1 text-sm text-white/58'>Facultatif. Utilisé pour le matching, et privé tant que vous ne choisissez pas de l’afficher.</p>
            <div className='mt-3 grid gap-2 member-profile-columns'>
              {bdsmRoleOptions.map(option => (
                <label key={option.value} className='flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-white/5 px-3 py-2 text-sm transition-colors hover:bg-white/10 has-[[data-state=checked]]:bg-graphite has-[[data-state=checked]]:text-[#ecd9b0]'>
                  <Checkbox checked={form.bdsmRoles.includes(option.value)} onCheckedChange={() => toggleMatchingSelection('bdsmRoles', option.value)} />
                  <DesireIcon value={option.value} />
                  {option.label}
                </label>
              ))}
            </div>
            <label className='mt-4 flex items-center gap-2 text-sm'>
              <Checkbox checked={form.bdsmRolesPublic} onCheckedChange={value => setForm(current => ({ ...current, bdsmRolesPublic: value === true }))} />
              Afficher mes affinités BDSM sur ma fiche publique et permettre aux membres de me trouver avec ces filtres
            </label>
          </div>
          <div className='member-profile-wide'><h4 className='font-black'>Mon identité</h4><p className='mt-1 text-sm text-white/65'>Ces informations vous décrivent. Vos critères de rencontre se règlent plus haut.</p></div>
          <ProfileField step='status'>
            <div>
              <label htmlFor='status' className='mb-2 block text-sm font-semibold'>Mon type de profil</label>
              <Select
                value={form.status}
                onValueChange={handleStatusChange}
              >
                <SelectTrigger id='status' className='h-12 rounded-2xl border-white/10 bg-white/[0.06] text-white'>
                  <SelectValue placeholder='Statut relationnel' />
                </SelectTrigger>
                <SelectContent>
                  {profileTypeOptions.map(option => (
                    <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </ProfileField>
          <ProfileField step='gender'>
            <div className='w-full max-w-sm'>
              <label htmlFor='gender' className='mb-2 block text-sm font-semibold'>Mon genre</label>
              <Select
                value={form.gender}
                onValueChange={value => handleSelectChange('gender', value)}
              >
                <SelectTrigger id='gender' className='h-12 rounded-2xl border-white/10 bg-white/[0.06] text-white'>
                  <SelectValue placeholder='Sélectionner le genre' />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value='male'>Homme</SelectItem>
                  <SelectItem value='female'>Femme</SelectItem>
                  <SelectItem value='trans'>Personne trans</SelectItem>
                  <SelectItem value='couple'>Couple</SelectItem>
                  <SelectItem value='other'>Autre</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </ProfileField>
          <ProfileField step='location'>
            <label htmlFor='profile-location' className='mb-2 block text-sm font-semibold'>Ville ou quartier</label>
            <Input
              id='profile-location'
              name='location'
              value={form.location}
              onChange={handleChange}
              className='h-12 rounded-2xl border-white/10 bg-white/[0.06] text-white placeholder:text-white/40'
              placeholder='Ville ou quartier'
            />
          </ProfileField>
          <ProfileField step='age' className='member-profile-wide'>
            <div className='grid gap-3 member-profile-columns'>
              <div>
                <label htmlFor='profile-age' className='mb-2 block text-sm font-semibold'>Âge</label>
                <Input
                  id='profile-age' name='age' type='number' inputMode='numeric'
                  min={MINIMUM_MEMBER_AGE} max={MAXIMUM_MEMBER_AGE} step={1} required
                  value={form.birthday ? age ?? '' : form.age}
                  readOnly={Boolean(form.birthday)}
                  aria-describedby='profile-age-help' aria-invalid={Boolean(ageError)}
                  onChange={handleChange}
                  className='h-12 rounded-2xl border-white/10 bg-white/[0.06] text-white read-only:opacity-80'
                  placeholder='18 ans minimum'
                />
              </div>
              <div>
                <span id='profile-birthday-label' className='mb-2 block text-sm font-semibold'>Date de naissance (facultative)</span>
                <BirthdayField
                  id='profile-birthday' labelledBy='profile-birthday-label' describedBy='profile-age-help'
                  value={form.birthday} invalid={Boolean(form.birthday && ageError)}
                  onChange={birthday => setForm(current => ({ ...current, birthday, age: birthday ? profileAge(birthday, null) ?? '' : current.birthday ? '' : current.age }))}
                  selectClassName='h-12 w-full min-w-0 rounded-2xl border border-white/10 bg-[#24262c] px-2 text-sm text-white'
                />
              </div>
            </div>
            <p id='profile-age-help' aria-live='polite' className='mt-2 text-sm'>
              {ageError ? <span className='text-[#ffb3b2]'>{ageError}</span>
                : form.birthday ? 'Âge calculé à partir de votre date de naissance. Effacez la date pour saisir votre âge.'
                : 'Joug est réservé aux personnes de 18 ans et plus. Si vous indiquez votre date de naissance, votre âge sera calculé automatiquement.'}
            </p>
          </ProfileField>
          <ProfileField step='orientation'>
            <div className='w-full max-w-sm'>
              <label htmlFor='orientation' className='mb-2 block text-sm font-semibold'>Mon orientation</label>
              <Select
                value={form.orientation}
                onValueChange={value => handleSelectChange('orientation', value)}
              >
                <SelectTrigger id='orientation' className='h-12 rounded-2xl border-white/10 bg-white/[0.06] text-white'>
                  <SelectValue placeholder="Sélectionner l'orientation" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value='hetero'>Hétérosexuel(le)</SelectItem>
                  <SelectItem value='homo'>Homosexuel(le)</SelectItem>
                  <SelectItem value='bi'>Bisexuel(le)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </ProfileField>
          <ProfileField step='bio' className='member-profile-wide'>
            <label htmlFor='profile-bio' className='mb-2 block text-sm font-semibold'>Ma bio</label>
            <Textarea
              id='profile-bio'
              name='bio'
              value={form.bio}
              onChange={handleChange}
              className='min-h-32 rounded-2xl border-white/10 bg-white/[0.06] text-white placeholder:text-white/40 member-profile-wide'
              placeholder='À propos de moi, mes envies, mon style de rencontre...'
              rows={4}
            />
          </ProfileField>
          <ProfileField step='interests' className='member-profile-wide'>
            <label htmlFor='profile-interests' className='mb-2 block font-black'>Centres d’intérêt</label>
            <div className='flex flex-wrap gap-2 mb-2'>
              {form.interests.map((interest: string) => (
                <span
                  key={interest}
                  className='inline-flex items-center rounded-full border border-white/10 bg-white/10 px-3 py-1.5 text-sm'
                >
                  {interest}
                  <button
                    type='button'
                    onClick={() => handleRemoveInterest(interest)}
                    className='ml-2 text-red-200'
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
            <div className='flex flex-col gap-2 sm:flex-row'>
              <Input
                id='profile-interests'
                onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); handleAddInterest() } }}
                value={newInterest}
                onChange={e => setNewInterest(e.target.value)}
                placeholder='Jacuzzi, cocktails, champagne...'
                className='h-12 rounded-2xl border-white/10 bg-white/[0.06] text-white placeholder:text-white/40'
              />
              <Button
                type='button'
                onClick={handleAddInterest}
                variant='outline'
                className='h-12 shrink-0 rounded-2xl border-[#3b3b38] bg-[#111821] text-[#ecebe7]'
              >
                <Plus className='mr-2 h-4 w-4' />
                Ajouter
              </Button>
            </div>
          </ProfileField>
          <div className='member-profile-wide grid gap-4 member-profile-columns'>
            <label className='grid gap-2 text-sm font-bold'>Ce que vous aimez
              <Textarea value={likesDraft} onChange={e => setLikesDraft(e.target.value)} maxLength={720} placeholder='Danser, cocktails, discussions…' className='min-h-24 rounded-2xl border-white/10 bg-white/[0.06] text-white placeholder:text-white/40' />
              <span className='text-xs font-normal text-white/55'>Facultatif · séparez les idées par des virgules.</span>
            </label>
            <label className='grid gap-2 text-sm font-bold'>Ce que vous n’aimez pas
              <Textarea value={dislikesDraft} onChange={e => setDislikesDraft(e.target.value)} maxLength={720} placeholder='Fumée, lieux bruyants…' className='min-h-24 rounded-2xl border-white/10 bg-white/[0.06] text-white placeholder:text-white/40' />
              <span className='text-xs font-normal text-white/55'>Facultatif · restez factuel et respectueux.</span>
            </label>
          </div>
          </div>
        </div>
        <div className='flex flex-wrap items-center justify-end gap-2'>
          <p role='status' className='min-h-5 text-sm'>
            {saveStatus === 'saved' ? <span className='text-[#94ffc9]'>Profil enregistré.</span> : null}
            {saveStatus === 'error' ? <span className='text-[#ffb3b2]'>L’enregistrement a échoué. Vos modifications sont conservées sur cette page : réessayez dans un instant.</span> : null}
          </p>
          <Button type='submit' disabled={saving} className='rounded-2xl bg-[#c1121f] text-[#ecebe7] hover:bg-[#e13b47]'>
            <Save className='mr-2 h-4 w-4' />
            {saving ? 'Enregistrement...' : 'Enregistrer'}
          </Button>
        </div>
      </form>
      </ProfileSaveState.Provider>
    </div>
  )
}
