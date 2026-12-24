export type NotificationGroup = 'messages' | 'likes' | 'events' | 'system'

/** Every notification belongs to exactly one tab, whatever new type the server adds. */
export function notificationGroup (type: string): NotificationGroup {
  if (type.includes('message') || type === 'admin_broadcast') return 'messages'
  if (type.startsWith('match') || type === 'like') return 'likes'
  if (type.startsWith('event')) return 'events'
  return 'system'
}
