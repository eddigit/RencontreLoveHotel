export const categories = {
  request: 'Demandes admin', idea: 'Idées', improvement: 'Améliorations', bug: 'Bugs',
  suspicion: 'Profils à vérifier', partner: 'Partenaires', event: 'Événements',
  work: 'Travaux', reflection: 'Réflexions', organisation: 'Organisation'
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

export type Entry = {
  id: string; author: string | null; body: string; date: Date
  topic: string | null; title: string | null; quote: string | null
}
export type Pulse = {
  last: string; seen: string; unread: number; assigned: number; requests: number
  pending: number; referrals: number; recent: number; verified: number; changed: string
}
export type Proposal = {
  topic: string; name: string; city: string; kind: string; website: string | null
  contact: string | null; decision: 'pending' | 'accepted' | 'declined'; reason: string | null
  reviewer: string | null; date: Date | null
}
