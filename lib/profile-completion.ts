import { MINIMUM_MEMBER_AGE, profileAge } from '@/lib/member-age'

export const feelingStatement = 'Au feeling : je verrai selon la personne que je rencontre.'

export type ProfileCompletionInput = {
  name?: string | null
  avatar?: string | null
  age?: number | string | null
  birthday?: string | null
  location?: string | null
  status?: string | null
  orientation?: string | null
  gender?: string | null
  bio?: string | null
  interests?: unknown[] | null
  photoCount?: number
  hasDatingPreference?: boolean
  hasMeetingIntent?: boolean
}

export function profileInterests(value: unknown): string[] {
  if (typeof value === 'string') {
    try { value = JSON.parse(value) } catch { return [] }
  }
  return Array.isArray(value) ? value.filter(item => typeof item === 'string' && item.trim()) : []
}

export const profileSteps = {
  name: { tab: 'profile', label: 'Ajouter un nom public', complete: p => Boolean(p.name?.trim()) },
  avatar: { tab: 'profile', label: 'Ajouter une photo principale', complete: p => Boolean(p.avatar) },
  age: { tab: 'profile', label: 'Renseigner votre âge (18 ans minimum)', complete: p => (profileAge(p.birthday, p.age) ?? 0) >= MINIMUM_MEMBER_AGE },
  location: { tab: 'profile', label: 'Ajouter votre ville', complete: p => Boolean(p.location?.trim()) },
  status: { tab: 'profile', label: 'Choisir votre type de profil', complete: p => Boolean(p.status?.trim()) },
  orientation: { tab: 'profile', label: 'Préciser votre orientation', complete: p => Boolean(p.orientation?.trim()) },
  gender: { tab: 'profile', label: 'Préciser votre genre', complete: p => Boolean(p.gender?.trim()) },
  bio: { tab: 'profile', label: 'Ajouter une bio', complete: p => Boolean(p.bio?.trim()) },
  interests: { tab: 'profile', label: 'Choisir des centres d’intérêt', complete: p => Boolean(p.interests?.length) },
  gallery: { tab: 'photos', label: 'Ajouter une photo à la galerie', complete: p => Number(p.photoCount) > 0 },
  preferences: { tab: 'preferences', label: 'Choisir Rencontres ou Événements', complete: p => Boolean(p.hasDatingPreference) },
  intentions: { tab: 'preferences', label: 'Préciser vos intentions de rencontre', complete: p => Boolean(p.hasMeetingIntent || p.bio?.split('\n').includes(feelingStatement)) }
} satisfies Record<string, { tab: 'profile' | 'preferences' | 'photos', label: string, complete: (p: ProfileCompletionInput) => boolean }>

export type ProfileStep = keyof typeof profileSteps
const steps = Object.keys(profileSteps) as ProfileStep[]

export function calculateProfileCompletion(profile: ProfileCompletionInput) {
  const missing = steps.filter(key => !profileSteps[key].complete(profile))
  const completedCount = steps.length - missing.length
  return {
    score: Math.round(completedCount / steps.length * 100),
    completedCount,
    totalCount: steps.length,
    missing,
    nextActions: missing.map(key => profileSteps[key].label)
  }
}

export function suggestVerification(missing: ProfileStep[], status: string | null) {
  return !missing.length && (status === null || ['rejected', 'expired', 'removed'].includes(status))
}
