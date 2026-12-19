export const relaunch = {
  id: 'joug_retrouvailles_202612',
  title: 'Et si on se retrouvait sur Joug ?',
  alert: 'Un message de l’équipe Joug vous attend. Ouvrez la conversation pour découvrir les nouveautés.',
  flyer: '/joug-retrouvailles.jpg',
  bytes: 188225,
  body: `Love Hotel Rencontre devient Joug Rencontre !

– Site repensé, bugs corrigés, profil et conversations conservés.
– Plus de 1 000 profils à découvrir et de nouveaux filtres de recherche.
– Un indice d’affinité pour repérer vos prochains matchs.
– Comme avant, proposez vos événements au Love Hôtel.
– De nouveaux partenaires à venir côté restaurants, clubs et Love Rooms.

Ouvrez « Découvrir » et faites le premier pas !

On continue ensemble ? Répondez ici en un chiffre.
1 — Oui     2 — Peut-être     3 — Non

L’équipe Joug Rencontre`
} as const

export type RelaunchPreview = {
  sender: string
  count: number
  review: string
  sent: boolean
}

export function confirmationFor (count: number) {
  return `ENVOYER ${count}`
}

// Do not let the prepared copy or the earlier draft with the same title
// accidentally go out through an alternative form.
export function isMemberRelaunch (title: string, body: string) {
  const clean = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()
  return clean(title) === clean(relaunch.title) || clean(body) === clean(relaunch.body)
}
