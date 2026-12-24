import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ query: vi.fn(), session: vi.fn() }))
vi.mock('@/lib/db', () => ({ sql: { query: mocks.query } }))
vi.mock('next-auth/next', () => ({ getServerSession: mocks.session }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))

import { NextRequest } from 'next/server'
import { incidentRoute, recordIncident, sanitizeIncidentText } from '@/lib/incidents'
import { SYNTHETIC_MEMBER_IDS } from '@/lib/synthetic-accounts'
import { log, runWithoutIncidentSink, setIncidentSink } from '@/utils/logger'
import { POST } from '@/app/api/incidents/route'
import { isPublicPath } from '@/lib/route-access'

let ip = 0
const post = (body: unknown, address = `10.0.0.${++ip}`) => POST(new NextRequest('https://example.test/api/incidents', {
  method: 'POST', headers: { 'x-forwarded-for': address, 'content-length': String(JSON.stringify(body).length) }, body: JSON.stringify(body)
}))

describe('incident collection', () => {
  beforeEach(() => {
    mocks.query.mockReset().mockResolvedValue([])
    mocks.session.mockReset().mockResolvedValue({ user: { id: 'member-1' } })
  })

  it('removes what could identify a member', () => {
    const text = sanitizeIncidentText('Échec pour jean.dupont@mail.fr « mot doux » 5e47e71c-0000-4000-8000-00000000000a 0612345678 https://x.fr/p?t=1')
    for (const secret of ['jean', 'doux', '5e47', '0612', 'x.fr']) expect(text).not.toContain(secret)
    expect(incidentRoute('/messages/5e47e71c-0000-4000-8000-00000000000a?x=1')).toBe('/messages/:id')
  })

  it('groups the same cause and stores only a keyed hash of the member', async () => {
    await recordIncident({ kind: 'client', title: 'TypeError · x 123', route: '/a/1', memberId: 'member-1' })
    await recordIncident({ kind: 'client', title: 'TypeError · x 456', route: '/a/2', memberId: 'member-1' })
    const [first, second] = mocks.query.mock.calls.map(call => call[1])
    expect(first[0]).toBe(second[0])
    expect(JSON.stringify(first)).not.toContain('member-1')
  })

  it('marks the technical accounts as tests and never throws', async () => {
    mocks.query.mockRejectedValueOnce(new Error('down'))
    await expect(recordIncident({ kind: 'server', title: 'x', memberId: SYNTHETIC_MEMBER_IDS[0] })).resolves.toBeUndefined()
    expect(mocks.query.mock.calls[0][1][6]).toBe(true)
  })

  it('does not let an old tab reopen a fixed incident', async () => {
    await recordIncident({ kind: 'client', title: 'x', release: 'ancienne' })
    expect(mocks.query.mock.calls[0][1][8]).toBe(true)
  })

  it('accepts anonymous reports but bounds them', async () => {
    mocks.session.mockResolvedValue(null)
    expect(isPublicPath('/api/incidents')).toBe(true)
    expect((await post({ type: 'error', name: 'TypeError', message: 'x' })).status).toBe(204)
    expect((await post({ type: 'autre' })).status).toBe(400)
    let last = 0
    for (let i = 0; i < 21; i++) last = (await post({ type: 'error', message: 'x' }, '10.9.9.9')).status
    expect(last).toBe(429)
  })

  it('lets a visitor only add to a count, within a separate share', async () => {
    mocks.session.mockResolvedValue(null)
    await post({ type: 'silent-click', message: 'Bonjour Jeanne' })
    const visitor = mocks.query.mock.calls[0][1]
    expect(visitor[2 + 1]).toBe('Clics répétés sans effet · bouton')
    expect(visitor.slice(7, 9)).toEqual([10, true])
    mocks.session.mockResolvedValue({ user: { id: 'member-1' } })
    await post({ type: 'error', message: 'x' })
    expect(mocks.query.mock.calls[1][1].slice(7, 9)).toEqual([30, true])
  })

  it('removes quoted text even with an apostrophe or a missing end', () => {
    expect(sanitizeIncidentText("Refus \"j'aime Paul\" ici")).toBe('Refus <texte> ici')
    expect(sanitizeIncidentText('Refus « secret sans fin')).toBe('Refus <texte>')
    expect(sanitizeIncidentText("L'envoi a échoué")).toBe("L'envoi a échoué")
  })

  it('reserves the provoked failure to the technical accounts', async () => {
    expect((await post({ type: 'probe' })).status).toBe(404)
    mocks.session.mockResolvedValue({ user: { id: SYNTHETIC_MEMBER_IDS[1] } })
    await expect(post({ type: 'probe' })).rejects.toThrow('contrôle')
  })

  it('forwards logged errors, except those of supervision itself', async () => {
    const sink = vi.fn()
    setIncidentSink(sink)
    log('error', 'Match acceptance failed', { operation: 'acceptMatchRequest', secret: 'non' })
    log('warn', 'rien')
    await runWithoutIncidentSink(async () => log('error', 'Database query failed'))
    expect(sink.mock.calls).toEqual([['Match acceptance failed', { operation: 'acceptMatchRequest' }]])
  })

  it('collects browser errors on every page', () => {
    expect(readFileSync('app/layout.tsx', 'utf8')).toContain('<IncidentReporter />')
    expect(readFileSync('lib/db.ts', 'utf8')).toContain("['detail', 'where', 'internalQuery']")
  })
})

describe('open curtains announcement', () => {
  it('sends everything the database requires', () => {
    const wall = readFileSync('components/community-wall.tsx', 'utf8')
    expect(wall).toContain("formData.set('venue', venue)")
    expect(wall).toContain("formData.set('guestCapacity'")
    expect(readFileSync('actions/community-wall-actions.ts', 'utf8')).toContain('venue, guest_capacity, starts_at')
  })
})
