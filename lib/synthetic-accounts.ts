/**
 * Technical accounts used by the automatic checks of production.
 * `.invalid` is a reserved domain (RFC 2606): nobody can register or receive mail there.
 * Their profile stays hidden from every member; they can only see each other.
 */
export const SYNTHETIC_EMAIL_DOMAIN = '@synthetique.invalid'

export function isSyntheticEmail (email?: string | null) {
  return Boolean(email?.toLowerCase().endsWith(SYNTHETIC_EMAIL_DOMAIN))
}
