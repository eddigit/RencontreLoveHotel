import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/actions/conversation-actions', () => ({ getConversationMessages: vi.fn(), getConversationSummary: vi.fn() }))

import { getConversationThread } from '@/actions/conversation-thread'
import { getConversationMessages, getConversationSummary } from '@/actions/conversation-actions'

const messages = vi.mocked(getConversationMessages)
const summary = vi.mocked(getConversationSummary)

describe('conversation thread access', () => {
  beforeEach(() => { messages.mockReset(); summary.mockReset() })

  it('returns an empty thread to someone outside the conversation', async () => {
    messages.mockRejectedValue(new Error('Access denied: You are not a participant in this conversation'))
    summary.mockResolvedValue(null as any)
    expect(await getConversationThread('c-1')).toEqual({ messages: [], summary: null })
  })

  it('never shows details when messages are refused', async () => {
    messages.mockRejectedValue(new Error('Access denied: You are not a participant in this conversation'))
    summary.mockResolvedValue({ id: 'c-1' } as any)
    expect(await getConversationThread('c-1')).toEqual({ messages: [], summary: null })
  })

  it('still reports real failures', async () => {
    messages.mockRejectedValue(new Error('database down'))
    summary.mockResolvedValue({ id: 'c-1' } as any)
    await expect(getConversationThread('c-1')).rejects.toThrow('database down')
  })

  it('returns the thread to a participant', async () => {
    messages.mockResolvedValue([{ id: 'm-1' }] as any)
    summary.mockResolvedValue({ id: 'c-1' } as any)
    expect(await getConversationThread('c-1')).toEqual({ messages: [{ id: 'm-1' }], summary: { id: 'c-1' } })
  })
})
