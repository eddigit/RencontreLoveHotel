export const experienceLabels: Record<string, string> = {
  live_topic: 'Live thématique',
  jacuzzi: 'Apéro jacuzzi',
  open_curtains: 'Rideaux ouverts',
  libertine: 'Sortie du cercle'
}

export const EVENT_TIME_ZONE = 'Europe/Paris'

export const DEFAULT_EVENT_IMAGES = {
  jacuzzi: '/images/events/apero-jacuzzi-rencontre.jpg',
  open_curtains: '/images/events/rideaux-ouverts-rencontre.jpg',
  default: '/paris-event-masquerade.png'
} as const

export const CIRCLE_EVENT_PHOTOS = {
  gathering: '/images/events/ambiance-du-cercle.webp',
  masquerade: '/images/events/soiree-masquee-du-cercle.webp'
} as const

export const EMPTY_EVENTS_STATE = {
  title: 'Aucun événement programmé pour le moment',
  description:
    'Les prochaines dates seront affichées ici dès leur ouverture. Vous pouvez proposer une expérience ou demander à être prévenu.',
  cta: 'Proposer un événement'
} as const

export type EventPresentationInput = {
  image?: string | null
  category?: string | null
  experience_type?: string | null
  event_date?: string | Date | null
  event_time?: string | null
}

function getExperienceKey(event: EventPresentationInput) {
  return event.experience_type || event.category || 'default'
}

export function getDefaultEventImage(event: EventPresentationInput) {
  const key = getExperienceKey(event)
  if (key === 'live_topic') return '/soiree-brasserie-paris.webp'
  if (key === 'jacuzzi') return DEFAULT_EVENT_IMAGES.jacuzzi
  if (key === 'open_curtains') return DEFAULT_EVENT_IMAGES.open_curtains
  return DEFAULT_EVENT_IMAGES.default
}

export function getEventImage(event: EventPresentationInput) {
  const image = typeof event.image === 'string' ? event.image.trim() : ''
  return image || getDefaultEventImage(event)
}

function getDatePart(value?: string | Date | null) {
  if (!value) return ''
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  return String(value).slice(0, 10)
}

function addCalendarDays(datePart: string, days: number) {
  const date = new Date(`${datePart}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function getParisDatePart(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: EVENT_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now)
}

function getTimePart(value?: string | null) {
  if (!value) return '23:59:59'
  const match = String(value).match(/^(\d{2}):(\d{2})(?::(\d{2}))?/)
  if (!match) return '23:59:59'
  return `${match[1]}:${match[2]}:${match[3] || '00'}`
}

export function getEventDateTimeValue(event: EventPresentationInput) {
  const datePart = getDatePart(event.event_date)
  if (!datePart) return Number.POSITIVE_INFINITY

  const value = new Date(`${datePart}T${getTimePart(event.event_time)}`).getTime()
  return Number.isFinite(value) ? value : Number.POSITIVE_INFINITY
}

export function sortEventsChronologically<T extends EventPresentationInput>(
  events: T[]
) {
  return [...events].sort(
    (left, right) => getEventDateTimeValue(left) - getEventDateTimeValue(right)
  )
}

export function isPastEvent(event: EventPresentationInput, now = new Date()) {
  return getEventDateTimeValue(event) < now.getTime()
}

/**
 * Matches the weekend that a member reasonably expects from the "Ce week-end"
 * filter: the current Saturday/Sunday, or the next one during the week.
 */
export function isEventInCurrentOrNextWeekend(
  event: EventPresentationInput,
  now = new Date()
) {
  const eventDate = getDatePart(event.event_date)
  if (!eventDate) return false

  const today = getParisDatePart(now)
  const dayOfWeek = new Date(`${today}T12:00:00Z`).getUTCDay()
  const daysUntilSaturday = dayOfWeek === 0 ? -1 : 6 - dayOfWeek
  const saturday = addCalendarDays(today, daysUntilSaturday)
  const sunday = addCalendarDays(saturday, 1)

  return eventDate === saturday || eventDate === sunday
}

export function formatEventDateTime(event: EventPresentationInput) {
  const datePart = getDatePart(event.event_date)
  if (!datePart) return ''

  const [year, month, day] = datePart.split('-').map(Number)
  const timePart = getTimePart(event.event_time)
  const [hour, minute] = timePart.split(':').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  const formattedDate = new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC'
  }).format(date)

  const formattedTime = minute > 0 ? `${hour}h${String(minute).padStart(2, '0')}` : `${hour}h`
  return `${formattedDate}, ${formattedTime}`
}
