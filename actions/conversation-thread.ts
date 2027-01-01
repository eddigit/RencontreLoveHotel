'use server'

import { getConversationMessages, getConversationSummary } from './conversation-actions'

/** Someone outside the conversation gets an empty thread, not a server error (LHR-75). */
export async function getConversationThread(conversationId: string) {
  const [messages, summary] = await Promise.all([
    getConversationMessages(conversationId).catch(error => {
      if (error instanceof Error && error.message.startsWith('Access denied')) return null
      throw error
    }),
    getConversationSummary(conversationId)
  ])
  return messages && summary ? { messages, summary } : { messages: [], summary: null }
}
