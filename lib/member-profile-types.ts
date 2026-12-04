export type MemberStatus =
  | 'single_male'
  | 'single_female'
  | 'single_trans'
  | 'couple'

export type MemberGender = 'male' | 'female' | 'trans' | 'couple'
export type SeekingProfileType = 'male' | 'female' | 'trans' | 'couple'
export type DirectoryProfileType =
  | 'all'
  | 'couple'
  | 'woman'
  | 'man'
  | 'trans'

export const profileTypeOptions = [
  { value: 'single_male', label: 'Homme seul' },
  { value: 'single_female', label: 'Femme seule' },
  { value: 'single_trans', label: 'Personne trans' },
  { value: 'couple', label: 'Couple' }
] as const

export const seekingProfileTypeOptions = [
  { value: 'male', label: 'Hommes' },
  { value: 'female', label: 'Femmes' },
  { value: 'trans', label: 'Personnes trans' },
  { value: 'couple', label: 'Couples' }
] as const

export const relationshipIntentOptions = [
  { value: 'classic', label: 'Relation classique' },
  { value: 'serious', label: 'Relation sérieuse' },
  { value: 'regular', label: 'Relation régulière' },
  { value: 'casual', label: 'Rencontre occasionnelle' },
  { value: 'libertine', label: 'Relation libertine' },
  { value: 'bdsm', label: 'Univers BDSM' },
  { value: 'friendship', label: 'Relation amicale' },
  { value: 'discreet', label: 'Rencontre discrète' }
] as const

// These optional selections are explicitly shared with members.
export const fantasyOptions = [
  { value: 'fantasy_stories', label: 'Partager des récits de fantasmes' },
  { value: 'fantasy_group', label: 'Plaisir à plusieurs' },
  { value: 'fantasy_sapio', label: 'Attirance intellectuelle (sapiosexualité)' },
  { value: 'fantasy_touch', label: 'Moments tendres et câlins' },
  { value: 'fantasy_massage_give', label: 'Donner un massage' },
  { value: 'fantasy_massage_receive', label: 'Recevoir un massage' },
  { value: 'fantasy_blindfold_give', label: 'Bander les yeux' },
  { value: 'fantasy_blindfold_receive', label: 'Avoir les yeux bandés' },
  { value: 'fantasy_spank_give', label: 'Donner une fessée' },
  { value: 'fantasy_spank_receive', label: 'Recevoir une fessée' },
  { value: 'fantasy_belt_give', label: 'Donner une fessée avec une ceinture' },
  { value: 'fantasy_belt_receive', label: 'Recevoir une fessée avec une ceinture' },
  { value: 'fantasy_words', label: 'Parler cru' },
  { value: 'fantasy_film', label: 'Se filmer ensemble' },
  { value: 'fantasy_cam', label: 'Plan cam' },
  { value: 'fantasy_show', label: 'S’exhiber ou être regardé·e' },
  { value: 'fantasy_watch', label: 'Regarder' }
] as const

export const searchableIntentOptions = [...relationshipIntentOptions, ...fantasyOptions] as const

export const bdsmRoleOptions = [
  { value: 'discovery', label: 'Découverte' },
  { value: 'dominant', label: 'Dominant·e' },
  { value: 'submissive', label: 'Soumis·e' },
  { value: 'switch', label: 'Switch' },
  { value: 'none', label: 'Sans BDSM' }
] as const

export function memberIdentityFromStatus(status: MemberStatus) {
  const gender: MemberGender =
    status === 'couple'
      ? 'couple'
      : status === 'single_male'
        ? 'male'
        : status === 'single_female'
          ? 'female'
          : 'trans'

  return { status, gender }
}

export function isTransMemberProfile(profile: {
  status?: string | null
  profile_status?: string | null
  gender?: string | null
}) {
  return [profile.status, profile.profile_status, profile.gender]
    .filter(Boolean)
    .some(value => String(value).toLowerCase().includes('trans'))
}

export function directoryProfileTypeLabel(profile: {
  status?: string | null
  profile_status?: string | null
  gender?: string | null
}) {
  const status = String(profile.profile_status || profile.status || '').toLowerCase()
  const gender = String(profile.gender || '').toLowerCase()

  if (isTransMemberProfile(profile)) return 'Personne trans'
  if (status.startsWith('couple') || gender.startsWith('couple')) return 'Couple'
  if (
    gender.includes('female') ||
    gender.includes('woman') ||
    status.includes('female') ||
    status.includes('woman')
  ) return 'Femme'
  if (
    gender.includes('male') ||
    gender.includes('man') ||
    status.includes('male') ||
    status.includes('man')
  ) return 'Homme'

  return 'Profil membre'
}
