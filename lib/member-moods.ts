/**
 * "Mes envies du moment": what a member is open to right now. A member may
 * hold several at once and change them at any time; none is a fixed label.
 */
export const MEMBER_MOODS = [
  {
    id: 'durable',
    label: 'Rencontre durable',
    line: 'Prendre le temps, construire quelque chose.',
    image: '/soiree-brasserie-paris.webp'
  },
  {
    id: 'soiree',
    label: 'Une soirée',
    line: 'Une belle rencontre, sans lendemain obligé.',
    image: '/apero-jacuzzi-rencontre.jpg'
  },
  {
    id: 'discret',
    label: 'Liaison discrète',
    line: 'Une histoire à part, vécue en toute discrétion.',
    image: '/default-member-couple.jpg'
  },
  {
    id: 'libertin',
    label: 'Libertin',
    line: 'Soirées, clubs et lieux partenaires.',
    image: '/soiree-masquee.webp'
  }
] as const

export type MemberMoodId = (typeof MEMBER_MOODS)[number]['id']

const MOOD_IDS = new Set<string>(MEMBER_MOODS.map(mood => mood.id))

/** Keeps known moods only, once each, in the display order. */
export function normalizeMoods (input: unknown): MemberMoodId[] {
  if (!Array.isArray(input)) return []
  const chosen = new Set(input.filter((id): id is string => typeof id === 'string' && MOOD_IDS.has(id)))
  return MEMBER_MOODS.map(mood => mood.id).filter(id => chosen.has(id))
}
