'use client'

import { BirthdayField } from '@/components/birthday-field'
import { ageFromBirthday, MINIMUM_MEMBER_AGE } from '@/lib/member-age'
import { useState } from 'react'
import { ArrowLeft, ArrowRight, Check } from 'lucide-react'
import { OnboardingAvatarStep } from '@/components/onboarding-avatar-step'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { DesireIcon } from '@/components/desire-icon'
import { MeetingCategories } from '@/components/meeting-categories'
import { selectedMeetingCategories } from '@/lib/meeting-categories'
import {
  bdsmRoleOptions,
  memberIdentityFromStatus,
  profileTypeOptions,
  relationshipIntentOptions,
  seekingProfileTypeOptions,
  type MemberGender,
  type MemberStatus,
  type SeekingProfileType
} from '@/lib/member-profile-types'

export interface OnboardingData {
  status: MemberStatus | ''
  age: number | null
  orientation: 'hetero' | 'homo' | 'bi' | ''
  gender: MemberGender | ''
  birthday: string
  coupleComposition: 'mixed' | 'male_male' | 'female_female' | 'other' | ''
  avatarUrl: string
  seekingProfileTypes: SeekingProfileType[]
  relationshipIntents: Array<'classic' | 'serious' | 'regular' | 'casual' | 'libertine' | 'bdsm' | 'friendship' | 'discreet'>
  bdsmRoles: Array<'discovery' | 'dominant' | 'submissive' | 'switch' | 'none'>
  bdsmRolesPublic: boolean
  interestedInRestaurant: boolean
  interestedInEvents: boolean
  interestedInDating: boolean
  preferCurtainOpen: boolean
  interestedInLolib: boolean
  suggestions: string
  meetingTypes: {
    friendly: boolean
    romantic: boolean
    playful: boolean
    openCurtains: boolean
    libertine: boolean
  }
  openToOtherCouples: boolean
  specificPreferences: string
  joinExclusiveEvents: boolean
  premiumAccess: boolean
}

const initialData: OnboardingData = {
  status: '', age: null, orientation: '', gender: '', birthday: '', coupleComposition: '', avatarUrl: '',
  seekingProfileTypes: [], relationshipIntents: [], bdsmRoles: [], bdsmRolesPublic: false,
  interestedInRestaurant: false, interestedInEvents: false, interestedInDating: false,
  preferCurtainOpen: false, interestedInLolib: false, suggestions: '',
  meetingTypes: { friendly: false, romantic: false, playful: false, openCurtains: false, libertine: false },
  openToOtherCouples: false, specificPreferences: '', joinExclusiveEvents: false, premiumAccess: false
}

const meetingTypes = [
  ['friendly', 'Rencontres amicales'], ['romantic', 'Rencontres romantiques'],
  ['playful', 'Rencontres ludiques'], ['openCurtains', 'Rideaux ouverts'], ['libertine', 'Afters libertins']
] as const

function Choice({ id, checked, label, value, onChange }: { id: string; checked: boolean; label: string; value?: string; onChange: (checked: boolean) => void }) {
  return (
    <div className='flex items-center gap-3 rounded-xl border border-purple-800/50 bg-purple-900/20 p-3'>
      <Checkbox id={id} checked={checked} onCheckedChange={value => onChange(value === true)} className='border-purple-500 data-[state=checked]:border-[#ff3b8b] data-[state=checked]:bg-[#ff3b8b]' />
      <Label htmlFor={id} className='flex flex-1 cursor-pointer items-center gap-2'>{value && <DesireIcon value={value} />}{label}</Label>
    </div>
  )
}

export function OnboardingForm({ onComplete }: { onComplete: (data: OnboardingData) => void | Promise<void> }) {
  const [step, setStep] = useState(1)
  const [formData, setFormData] = useState<OnboardingData>(initialData)
  const [submitting, setSubmitting] = useState(false)
  const totalSteps = 5

  const updateFormData = <K extends keyof OnboardingData>(field: K, value: OnboardingData[K]) => {
    setFormData(previous => ({ ...previous, [field]: value }))
  }

  const updateStatus = (status: OnboardingData['status']) => {
    const gender = status ? memberIdentityFromStatus(status).gender : ''
    setFormData(previous => ({ ...previous, status, gender, coupleComposition: status === 'couple' ? previous.coupleComposition : '' }))
  }

  const toggleMatchingSelection = (field: 'seekingProfileTypes' | 'relationshipIntents' | 'bdsmRoles', value: string) => {
    setFormData(previous => {
      const current = previous[field] as string[]
      if (field === 'relationshipIntents' && value === 'bdsm') {
        const bdsmIsSelected = selectedMeetingCategories(previous.relationshipIntents, previous.bdsmRolesPublic, previous.bdsmRoles).includes('bdsm')
        return bdsmIsSelected
          ? { ...previous, relationshipIntents: current.filter(item => item !== 'bdsm') as OnboardingData['relationshipIntents'], bdsmRolesPublic: false }
          : { ...previous, relationshipIntents: [...current, 'bdsm'] as OnboardingData['relationshipIntents'] }
      }
      if (field === 'bdsmRoles' && value === 'none') {
        return { ...previous, bdsmRoles: current.includes('none') ? [] : ['none'] }
      }
      const eligible = field === 'bdsmRoles' ? current.filter(item => item !== 'none') : current
      const next = eligible.includes(value) ? eligible.filter(item => item !== value) : [...eligible, value]
      return { ...previous, [field]: next }
    })
  }

  const setMeetingType = (field: keyof OnboardingData['meetingTypes'], value: boolean) => {
    setFormData(previous => ({ ...previous, meetingTypes: { ...previous.meetingTypes, [field]: value } }))
  }

  const birthdayAge = ageFromBirthday(formData.birthday)
  const birthdayProblem = !formData.birthday
    ? null
    : birthdayAge === null
      ? 'une date de naissance valide'
      : birthdayAge < MINIMUM_MEMBER_AGE
        ? 'une date de naissance d’au moins 18 ans'
        : formData.age && formData.age !== birthdayAge
          ? `un âge qui correspond à la date de naissance (${birthdayAge} ans)`
          : null

  const isStepValid = () => {
    if (step === 1) {
      return Boolean(formData.status && formData.age && formData.orientation && formData.birthday && !birthdayProblem && (formData.status !== 'couple' || formData.coupleComposition))
    }
    if (step === 2) return true
    if (step === 3) return true
    if (step === 4) return Object.values(formData.meetingTypes).some(Boolean)
    return true
  }

  const missingIdentityFields = step === 1
    ? [
        !formData.status && 'le type de profil',
        !formData.orientation && "l’orientation",
        !formData.age && "l’âge",
        !formData.birthday && 'la date de naissance',
        birthdayProblem,
        formData.status === 'couple' && !formData.coupleComposition && 'la composition du couple'
      ].filter(Boolean) as string[]
    : []

  const nextStep = async () => {
    if (submitting || !isStepValid()) return
    if (step < totalSteps) {
      setStep(current => current + 1)
      window.scrollTo(0, 0)
      return
    }
    setSubmitting(true)
    try {
      await onComplete(formData)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Card className='mx-auto w-full max-w-lg border-0 bg-gradient-to-b from-[#2d1155]/90 to-[#1a0d2e]/90 text-white shadow-lg shadow-purple-900/20'>
      <CardHeader className='space-y-2 pb-4'>
        <div className='flex items-center justify-between gap-3'>
          <CardTitle className='text-xl font-bold'>Personnalisation de votre profil</CardTitle>
          <span className='shrink-0 text-sm'>Étape {step}/{totalSteps}</span>
        </div>
        <CardDescription className='text-purple-200/80'>Ces informations structurent la découverte et la compatibilité.</CardDescription>
        <Progress value={(step / totalSteps) * 100} className='h-1 bg-purple-900/30' indicatorClassName='bg-gradient-to-r from-[#ff3b8b] to-[#ff8cc8]' />
      </CardHeader>

      <CardContent className='space-y-5 pt-2'>
        {step === 1 && (
          <div className='space-y-5'>
            <div className='space-y-2'>
              <Label>Votre profil</Label>
              <RadioGroup value={formData.status} onValueChange={value => updateStatus(value as OnboardingData['status'])} className='grid gap-2'>
                {profileTypeOptions.map(option => (
                  <div key={option.value} className='flex items-center gap-3 rounded-xl border border-purple-800/50 bg-purple-900/20 p-3'>
                    <RadioGroupItem value={option.value} id={`status-${option.value}`} className='border-purple-500' />
                    <Label htmlFor={`status-${option.value}`} className='flex-1 cursor-pointer'>{option.label}</Label>
                  </div>
                ))}
              </RadioGroup>
            </div>
            {formData.status === 'couple' && (
              <div className='space-y-2'>
                <Label>Composition du couple</Label>
                <Select value={formData.coupleComposition} onValueChange={value => updateFormData('coupleComposition', value as OnboardingData['coupleComposition'])}>
                  <SelectTrigger className='border-purple-800/50 bg-purple-900/20'><SelectValue placeholder='Sélectionnez' /></SelectTrigger>
                  <SelectContent><SelectItem value='mixed'>Femme / Homme</SelectItem><SelectItem value='male_male'>Homme / Homme</SelectItem><SelectItem value='female_female'>Femme / Femme</SelectItem><SelectItem value='other'>Autre composition</SelectItem></SelectContent>
                </Select>
              </div>
            )}
            <div className='space-y-2'>
              <Label>Orientation</Label>
              <Select value={formData.orientation} onValueChange={value => updateFormData('orientation', value as OnboardingData['orientation'])}>
                <SelectTrigger className='border-purple-800/50 bg-purple-900/20'><SelectValue placeholder='Sélectionnez' /></SelectTrigger>
                <SelectContent><SelectItem value='hetero'>Hétéro</SelectItem><SelectItem value='bi'>Bi</SelectItem><SelectItem value='homo'>{formData.gender === 'female' ? 'Lesbienne' : formData.gender === 'male' ? 'Gay' : 'Gay ou lesbienne'}</SelectItem></SelectContent>
              </Select>
            </div>
            <div className='space-y-2'>
              <Label id='birthday-label'>Date de naissance</Label>
              <BirthdayField
                labelledBy='birthday-label'
                value={formData.birthday}
                onChange={birthday => setFormData(previous => ({ ...previous, birthday, age: ageFromBirthday(birthday) ?? previous.age }))}
                invalid={Boolean(birthdayProblem)}
                selectClassName='h-10 w-full rounded-md border border-purple-800/50 bg-[#24103d] px-2 text-sm text-white'
              />
            </div>
            <div>
              <div className='space-y-2'>
                <Label htmlFor='age'>Âge</Label>
                <select
                  id='age'
                  aria-label='Âge'
                  value={formData.age?.toString() || ''}
                  onChange={event => updateFormData('age', Number(event.target.value))}
                  className='h-10 w-full rounded-md border border-purple-800/50 bg-[#24103d] px-3 text-sm text-white'
                >
                  <option value=''>Âge</option>
                  {Array.from({ length: 82 }, (_, index) => index + 18).map(age => <option key={age} value={String(age)}>{age} ans</option>)}
                </select>
              </div>
            </div>
            <p className='text-xs leading-5 text-purple-100/65'>Réservé aux personnes majeures. L’âge et la date permettent de contrôler la cohérence du profil.</p>
            {missingIdentityFields.length > 0 && (
              <p role='status' className='rounded-xl border border-[#ffd166]/25 bg-[#ffd166]/10 p-3 text-sm text-[#ffe8ad]'>
                Pour continuer, renseignez {missingIdentityFields.join(', ')}.
              </p>
            )}
          </div>
        )}

        {step === 2 && <OnboardingAvatarStep status={formData.status} gender={formData.gender} avatarUrl={formData.avatarUrl} onAvatarSaved={url => updateFormData('avatarUrl', url)} onContinue={() => void nextStep()} />}

        {step === 3 && (
          <div className='space-y-6'>
            <div className='space-y-3'><div><h2 className='font-bold'>Profils recherchés</h2><p className='text-sm text-purple-100/65'>Plusieurs choix possibles. Aucun choix reste permissif.</p></div>{seekingProfileTypeOptions.map(option => <Choice key={option.value} id={`seeking-${option.value}`} label={option.label} checked={formData.seekingProfileTypes.includes(option.value)} onChange={() => toggleMatchingSelection('seekingProfileTypes', option.value)} />)}</div>
            <div className='space-y-3'><h2 className='font-bold'>Nature de la relation</h2><p className='text-sm text-white/65'>Vos choix apparaissent sur votre fiche et dans la recherche des membres.</p><MeetingCategories selected={selectedMeetingCategories(formData.relationshipIntents, formData.bdsmRolesPublic, formData.bdsmRoles)} onToggle={value => toggleMatchingSelection('relationshipIntents', value)} />{relationshipIntentOptions.filter(option => !['classic', 'libertine', 'bdsm', 'discreet'].includes(option.value)).map(({ value, label }) => <Choice key={value} id={`intent-${value}`} value={value} label={label} checked={formData.relationshipIntents.includes(value)} onChange={() => toggleMatchingSelection('relationshipIntents', value)} />)}</div>
            <div className='space-y-3'><div><h2 className='font-bold'>Affinités BDSM</h2><p className='text-sm text-purple-100/65'>Facultatif. Ces rôles servent au matching et restent privés par défaut.</p></div>{bdsmRoleOptions.map(({ value, label }) => <Choice key={value} id={`bdsm-${value}`} value={value} label={label} checked={formData.bdsmRoles.includes(value)} onChange={() => value === 'none' ? toggleMatchingSelection('bdsmRoles', 'none') : toggleMatchingSelection('bdsmRoles', value)} />)}<Choice id='bdsm-roles-public' label='Afficher mes affinités BDSM sur ma fiche publique et permettre aux membres de me trouver avec ces filtres' checked={formData.bdsmRolesPublic} onChange={value => updateFormData('bdsmRolesPublic', value)} /></div>
          </div>
        )}

        {step === 4 && (
          <div className='space-y-5'>
            <div><h2 className='font-bold'>Vos univers de rencontre</h2><p className='text-sm text-purple-100/65'>Choisissez au moins un univers.</p></div>
            <div className='space-y-3'>{meetingTypes.map(([value, label]) => <Choice key={value} id={`meeting-${value}`} value={value} label={label} checked={formData.meetingTypes[value]} onChange={checked => setMeetingType(value, checked)} />)}</div>
            <div className='grid gap-3'><Choice id='restaurant' label='Sorties au restaurant' checked={formData.interestedInRestaurant} onChange={value => updateFormData('interestedInRestaurant', value)} /><Choice id='events' label='Événements et soirées' checked={formData.interestedInEvents} onChange={value => updateFormData('interestedInEvents', value)} /><Choice id='dating' label='Rencontres via la plateforme' checked={formData.interestedInDating} onChange={value => updateFormData('interestedInDating', value)} /><Choice id='curtain' label='Préférence rideau ouvert' checked={formData.preferCurtainOpen} onChange={value => updateFormData('preferCurtainOpen', value)} /><Choice id='lolib' label='Intérêt pour la monnaie Lolib' checked={formData.interestedInLolib} onChange={value => updateFormData('interestedInLolib', value)} /><Choice id='other-couples' label='Ouvert·e aux couples' checked={formData.openToOtherCouples} onChange={value => updateFormData('openToOtherCouples', value)} /></div>
          </div>
        )}

        {step === 5 && (
          <div className='space-y-5'>
            <div><h2 className='text-lg font-bold'>Derniers réglages</h2><p className='text-sm text-purple-100/65'>Vous pourrez modifier ces choix depuis votre profil.</p></div>
            <Choice id='exclusive-events' label='Participer aux événements exclusifs' checked={formData.joinExclusiveEvents} onChange={value => updateFormData('joinExclusiveEvents', value)} />
            <Choice id='premium-access' label='Être informé·e de l’accès Premium' checked={formData.premiumAccess} onChange={value => updateFormData('premiumAccess', value)} />
            <div className='space-y-2'><Label htmlFor='preferences'>Préférences spécifiques</Label><Textarea id='preferences' value={formData.specificPreferences} onChange={event => updateFormData('specificPreferences', event.target.value)} placeholder='Vos critères ou préférences particulières…' className='min-h-24 border-purple-800/50 bg-purple-900/20' /></div>
            <div className='space-y-2'><Label htmlFor='suggestions'>Suggestions pour la communauté</Label><Textarea id='suggestions' value={formData.suggestions} onChange={event => updateFormData('suggestions', event.target.value)} placeholder='Vos idées d’événements ou de fonctionnalités…' className='min-h-20 border-purple-800/50 bg-purple-900/20' /></div>
            <div className='rounded-xl border border-[#ff3b8b]/30 bg-[#ff3b8b]/10 p-4 text-sm text-purple-100'>Votre photo personnelle reste prioritaire dans la découverte. Sans photo, l’avatar natif correspondant à votre profil sera utilisé.</div>
          </div>
        )}
      </CardContent>

      <CardFooter className='flex justify-between gap-3 pt-3'>
        <Button type='button' variant='outline' onClick={() => { setStep(current => Math.max(1, current - 1)); window.scrollTo(0, 0) }} disabled={step === 1 || submitting} className='border-purple-800/50 bg-purple-900/20 text-white hover:bg-purple-900/40'><ArrowLeft className='mr-2 h-4 w-4' />Précédent</Button>
        <Button type='button' onClick={() => void nextStep()} disabled={!isStepValid() || submitting} className='bg-gradient-to-r from-[#ff3b8b] to-[#ff8cc8] text-white'>{step === totalSteps ? <>{submitting ? 'Enregistrement…' : 'Terminer'}<Check className='ml-2 h-4 w-4' /></> : <>Suivant<ArrowRight className='ml-2 h-4 w-4' /></>}</Button>
      </CardFooter>
    </Card>
  )
}
