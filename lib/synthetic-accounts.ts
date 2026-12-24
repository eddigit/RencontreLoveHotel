/**
 * The two technical accounts that automatic checks use in production.
 * Recognised by their fixed identifier only: an identifier is assigned by the server,
 * whereas a name or an e-mail address is chosen by whoever registers.
 * Their profile stays hidden from every member; they can only see each other.
 */
export const SYNTHETIC_MEMBER_IDS = [
  '5e47e71c-0000-4000-8000-00000000000a',
  '5e47e71c-0000-4000-8000-00000000000b'
]

export function isSyntheticMember (id?: string | null) {
  return Boolean(id && SYNTHETIC_MEMBER_IDS.includes(id))
}
