export const categories = {
  work: 'Travaux', reflection: 'Réflexions', idea: 'Idées', event: 'Événements', organisation: 'Organisation'
} as const
export const statuses = { open: 'À étudier', in_progress: 'En cours', done: 'Terminé' } as const
export type Category = keyof typeof categories
export type Status = keyof typeof statuses

export type TeamMember = { id: string; name: string; role: 'admin' | 'community_moderator' }
export type TeamEvent = { id: string; title: string; day: string; time: string | null }
export type Topic = {
  id: string; title: string; body: string; category: Category; status: Status
  authorId: string | null; assigneeId: string | null; dueOn: string | null
  eventId: string | null; eventTitle: string | null
  createdAt: Date; updatedAt: Date; replies: number
}
export type Reply = { id: string; authorId: string | null; body: string; createdAt: Date }
export type TopicInput = Pick<Topic, 'title' | 'body' | 'category' | 'assigneeId' | 'dueOn' | 'eventId'>
export type TeamBoard = {
  viewerId: string; isAdmin: boolean; members: TeamMember[]; events: TeamEvent[]; topics: Topic[]
}
