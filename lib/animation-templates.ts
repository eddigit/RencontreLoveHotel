/**
 * Admin « Animation »: the ready-made messages and the member groups an
 * administrator can write to. Plain data shared by the server action and the
 * client screen; no member data lives here.
 */

export type AnimationChannel = 'internal' | 'email'

export const ANIMATION_AUDIENCES = [
  { id: 'all', label: 'Tous les membres actifs', hint: 'Chaque compte actif et non banni.' },
  { id: 'recent', label: 'Les actifs', hint: 'Venus sur le site ces 30 derniers jours.' },
  { id: 'women', label: 'Les femmes', hint: 'Profils renseignés comme femme.' },
  { id: 'couples', label: 'Les couples', hint: 'Profils renseignés comme couple.' },
  { id: 'men', label: 'Les hommes', hint: 'Profils renseignés comme homme.' },
  { id: 'with_photo', label: 'Avec photo', hint: 'Membres ayant ajouté une photo personnelle.' },
  { id: 'without_photo', label: 'Sans photo', hint: 'Membres sans photo personnelle.' }
] as const

export type AnimationAudience = typeof ANIMATION_AUDIENCES[number]['id']

export const ANIMATION_AUDIENCE_IDS: readonly AnimationAudience[] = ANIMATION_AUDIENCES.map(audience => audience.id)

export function isAnimationAudience (value: unknown): value is AnimationAudience {
  return typeof value === 'string' && (ANIMATION_AUDIENCE_IDS as readonly string[]).includes(value)
}

export type AnimationTemplate = {
  id: string
  label: string
  title: string
  body: string
  /** Channels this template may use. A consent request is never e-mailed. */
  channels: readonly AnimationChannel[]
}

export const COMMUNITY_TEMPLATES: readonly AnimationTemplate[] = [
  {
    id: 'profile_refresh',
    label: 'Actualiser son profil',
    title: 'Qu’aimeriez-vous partager sur votre profil ?',
    body: 'Bonjour,\n\nUne sortie à deux, une première rencontre au jacuzzi ou simplement une conversation ? Quelques mots sur ce qui vous ferait plaisir donnent aux autres membres une raison de vous écrire. Vous pouvez les ajouter dans la présentation de votre profil.\n\nL’équipe Joug Rencontre',
    channels: ['internal', 'email']
  },
  {
    id: 'outing_feedback',
    label: 'Sonder les envies de sorties',
    title: 'Où aimeriez-vous retrouver le cercle ?',
    body: 'Bonjour,\n\nPour préparer les prochaines sorties, nous aimerions connaître vos envies. Un dîner en petit comité, une soirée en club ou un autre format ? Dans la boîte à idées du site, indiquez la ville et la sortie qui vous donneraient envie de venir.\n\nL’équipe Joug Rencontre',
    channels: ['internal', 'email']
  },
  {
    id: 'community_host',
    label: 'Inviter à animer le cercle',
    title: 'Aimeriez-vous contribuer à la vie du cercle ?',
    body: 'Bonjour,\n\nNous cherchons des membres bénévoles pour accueillir les nouveaux venus et recueillir des idées de rencontres. Seriez-vous disponible pour en discuter ? Si cela vous tente, dites-le-nous dans la boîte à idées en précisant ce que vous aimeriez faire. Cet échange ne vous engage à rien.\n\nL’équipe Joug Rencontre',
    channels: ['internal', 'email']
  }
]

const founderAnnouncement = [
  'Tout est gratuit aujourd’hui. À partir de mars 2027, Joug proposera des formules payantes. Elles pourront inclure le coach IA, des conseils personnalisés et des présentations organisées par l’équipe. L’abonnement portera sur le temps et les services d’accompagnement. Chacun restera libre de donner suite à une rencontre.',
  'Vous étiez déjà membre de Love Hotel Rencontre ? En revenant avec votre compte habituel, en actualisant votre profil et en participant à la vie du cercle, vous pourrez bénéficier de l’offre fondateur : un an de gratuité, puis un tarif préférentiel à vie. Échanger avec d’autres membres ou proposer une sortie sont deux façons de faire vivre le cercle. Nous vous communiquerons les tarifs et les modalités avant le lancement.'
]

export const ANIMATION_TEMPLATES: readonly AnimationTemplate[] = [
  {
    id: 'renewal',
    label: 'Renouveau du site',
    title: 'Love Hotel Rencontre devient Joug Rencontre',
    body: [
      'Bonjour,',
      'Vous nous avez connus sous le nom de Love Hotel Rencontre. Aujourd’hui, votre cercle s’appelle Joug Rencontre. Votre compte habituel vous permet de retrouver votre profil et vos conversations.',
      'Un verre pour faire connaissance, un rendez-vous au jacuzzi ou une soirée rideaux ouverts ? Dans ce nouvel espace, quelques mots sur votre profil suffisent pour dire quelle rencontre vous ferait plaisir.',
      ...founderAnnouncement,
      'Retrouvez votre profil sur https://jougrencontre.com/profile.',
      'À bientôt,',
      'L’équipe Joug Rencontre'
    ].join('\n\n'),
    channels: ['internal', 'email']
  },
  {
    id: 'news',
    label: 'Nouveautés',
    title: 'Les nouveautés de Joug Rencontre',
    body: [
      'Bonjour,',
      'Quelques nouveautés vous attendent sur Joug Rencontre : de nouveaux lieux partenaires, de nouvelles soirées et des membres qui viennent de rejoindre le cercle.',
      'Prenez quelques minutes pour mettre à jour vos envies du moment : elles aident les bonnes personnes à vous trouver.',
      'Au plaisir de vous lire,',
      'L’équipe Joug Rencontre'
    ].join('\n\n'),
    channels: ['internal', 'email']
  },
  {
    id: 'come_back',
    label: 'Invitation à revenir',
    title: 'Vous nous manquez sur Joug Rencontre',
    body: [
      'Bonjour,',
      'Cela fait quelque temps que nous ne vous avons pas vu. Depuis votre dernière visite, de nouveaux membres ont rejoint le cercle et de nouvelles sorties sont proposées.',
      'Votre profil vous attend tel que vous l’avez laissé. Connectez-vous pour découvrir les profils qui vous correspondent et répondre à vos messages.',
      ...founderAnnouncement,
      'Retrouvez votre profil sur https://jougrencontre.com/profile.',
      'L’équipe Joug Rencontre'
    ].join('\n\n'),
    channels: ['internal', 'email']
  },
  {
    id: 'news_consent',
    label: 'Demande d’accord pour les actualités',
    title: 'Souhaitez-vous recevoir nos actualités par e-mail ?',
    body: [
      'Bonjour,',
      'Nous ne vous écrivons par e-mail qu’avec votre accord. Si vous souhaitez être prévenu des soirées, des nouveaux lieux partenaires et des nouveautés de Joug Rencontre, activez « Actualités et invitations » dans les préférences e-mail de votre profil.',
      'Vous pourrez changer d’avis à tout moment depuis ces mêmes préférences.',
      'Bien à vous,',
      'L’équipe Joug Rencontre'
    ].join('\n\n'),
    channels: ['internal']
  },
  ...COMMUNITY_TEMPLATES
]

export function findAnimationTemplate (id: unknown) {
  return ANIMATION_TEMPLATES.find(template => template.id === id)
}

/** One send never e-mails more members than this. */
export const ANIMATION_EMAIL_CAP = 500

/** A member e-mailed with a template is not e-mailed it again for this long. */
export const ANIMATION_EMAIL_RESEND_DAYS = 30

export const EMAIL_EXCLUSION_LABELS: Record<string, string> = {
  missing_campaign_opt_in: 'accord pour les actualités absent ou à vérifier',
  opted_out: 'a refusé les actualités',
  suppressed: 'adresse bloquée (liste de suppression)',
  email_unverified: 'adresse e-mail non vérifiée',
  banned_or_inactive: 'compte inactif ou banni',
  already_sent: 'a déjà reçu ce modèle ces 30 derniers jours',
  over_cap: `au-delà de ${ANIMATION_EMAIL_CAP} e-mails par envoi`
}
