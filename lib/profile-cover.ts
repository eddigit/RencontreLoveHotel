export const coverThemes = {
  joug: {
    label: 'Joug', image: '/couvertures/joug.webp',
    ideas: ['Ce soir, je me laisse surprendre.', 'Un verre, un sourire et on improvise ?', 'Je n’ai rien prévu. C’est souvent comme ça que tout commence.']
  },
  classic: {
    label: 'Classique', image: '/couvertures/classique.webp',
    ideas: ['Du jazz, un verre en terrasse et on improvise.', 'Un café qui se prolonge en dîner ?', 'Envie de rencontrer quelqu’un qui aime prendre son temps.']
  },
  libertine: {
    label: 'Libertine', image: '/couvertures/libertine.webp',
    ideas: ['Et si on prolongeait la soirée à quatre ?', 'Un verre entre couples pour faire connaissance ?', 'Envie de danser et de laisser faire le hasard.']
  },
  bdsm: {
    label: 'BDSM / D·s', image: '/couvertures/bdsm.webp',
    ideas: ['Envie d’explorer à deux, en confiance et à notre rythme.', 'Parlons de nos envies et de nos limites autour d’un verre.', 'D’abord faire connaissance, puis inventer nos règles.']
  },
  discreet: {
    label: 'Discrète', image: '/couvertures/discrete.webp',
    ideas: ['Une parenthèse à deux, à l’abri des regards.', 'Un verre dans un bar où personne ne nous connaît.', 'Un rendez-vous discret, juste pour nous.']
  }
} as const

export const coverAccents = {
  champagne: { label: 'Champagne', color: '#ebce99' },
  rose: { label: 'Rose', color: '#f1b3c4' },
  sage: { label: 'Sauge', color: '#a9d8bd' },
  lilac: { label: 'Lilas', color: '#c9b8f5' }
} as const

export type Cover = { theme: keyof typeof coverThemes; accent: keyof typeof coverAccents; phrase: string }
export const minPhrase = 15
export const maxPhrase = 80

const isTheme = (v: unknown): v is Cover['theme'] => typeof v === 'string' && Object.hasOwn(coverThemes, v)
const isAccent = (v: unknown): v is Cover['accent'] => typeof v === 'string' && Object.hasOwn(coverAccents, v)
export const normalizePhrase = (value: string) => value.replace(/[\u0000-\u001f\u007f\u200b\u202a-\u202e\u2066-\u2069\ufeff]/g, ' ').trim().replace(/\s+/gu, ' ')
export function validPhrase(value: string) {
  const size = Array.from(normalizePhrase(value)).length
  return !size || (size >= minPhrase && size <= maxPhrase)
}

export function readCover(row: { cover_theme?: unknown; cover_accent?: unknown; cover_phrase?: unknown }): Cover {
  return {
    theme: isTheme(row.cover_theme) ? row.cover_theme : 'joug',
    accent: isAccent(row.cover_accent) ? row.cover_accent : 'champagne',
    phrase: typeof row.cover_phrase === 'string' && validPhrase(row.cover_phrase) ? normalizePhrase(row.cover_phrase) : ''
  }
}

export function parseCover(input: unknown): Cover | null {
  if (!input || typeof input !== 'object') return null
  const { theme, accent, phrase } = input as Partial<Cover>
  if (!isTheme(theme) || !isAccent(accent) || typeof phrase !== 'string' || phrase.length > 320 || !validPhrase(phrase)) return null
  return { theme, accent, phrase: normalizePhrase(phrase) }
}
