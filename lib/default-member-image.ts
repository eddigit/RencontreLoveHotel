export type MemberImageProfile = {
  avatar?: string | null
  image?: string | null
  status?: string | null
  profile_status?: string | null
  gender?: string | null
  preferences?: {
    status?: string | null
    gender?: string | null
  } | null
}

/**
 * Photos venues d'un compte tiers (Google…) : jamais affichées sur le site.
 * Un membre n'apparaît qu'avec une photo qu'il a lui-même ajoutée.
 */
export function isThirdPartyAccountPhoto(value: unknown) {
  return typeof value === 'string' && /^https?:\/\/([a-z0-9-]+\.)*(googleusercontent\.com|ggpht\.com|fbcdn\.net|fbsbx\.com)\//i.test(value.trim())
}

export function defaultMemberImage(profile: MemberImageProfile) {
  const suppliedImage = [profile.avatar, profile.image]
    .map(value => String(value || '').trim())
    .find(value => value && !isThirdPartyAccountPhoto(value))
  if (suppliedImage) return suppliedImage

  const type = [
    profile.profile_status,
    profile.status,
    profile.gender,
    profile.preferences?.status,
    profile.preferences?.gender
  ].filter(Boolean).join(' ').toLowerCase()

  if (type.includes('trans')) return '/default-member-trans.jpg'
  if (type.includes('couple_mm') || type.includes('couple_hh')) {
    return '/default-member-couple-mm.jpg'
  }
  if (type.includes('couple_ff')) return '/default-member-couple-ff.jpg'
  if (type.includes('couple')) return '/default-member-couple.jpg'
  if (type.includes('female') || type.includes('woman') || type.includes('femme')) {
    return '/default-member-woman.jpg'
  }
  if (type.includes('male') || type.includes('man') || type.includes('homme')) {
    return '/default-member-man.jpg'
  }

  return '/default-member-couple.jpg'
}
