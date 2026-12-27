import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = process.cwd()

describe('matches V2 page', () => {
  it('uses the shared V2 member shell', () => {
    const page = readFileSync(join(root, 'app/matches/page.tsx'), 'utf8')
    const header = readFileSync(join(root, 'components/header.tsx'), 'utf8')

    expect(page).toContain('LhrV2Shell')
    expect(header).toContain("pathname === '/matches'")
  })

  it('makes incoming and outgoing pending requests explicit', () => {
    const page = readFileSync(join(root, 'app/matches/page.tsx'), 'utf8')

    expect(page).toContain('Demandes reçues')
    expect(page).toContain('Demandes envoyées')
    expect(page).toContain('Matchs actifs')
  })

  it('guards match acceptance against duplicate submits and bad API payloads', () => {
    const page = readFileSync(join(root, 'app/matches/page.tsx'), 'utf8')

    expect(page).toContain('acceptingId')
    expect(page).toContain('if (acceptingId) return')
    expect(page).toContain('response.headers.get')
    expect(page).toContain('disabled={acceptingId === profile.id || busyId === profile.id}')
    expect(page).toContain('Acceptation...')
  })

  it('leaves no dead zone on a phone: counters open their list and the name opens the profile', () => {
    const page = readFileSync(join(root, 'app/matches/page.tsx'), 'utf8')

    for (const tab of ['active', 'incoming', 'outgoing']) {
      expect(page).toContain(`onOpen={() => openList('${tab}')}`)
    }
    expect(page).toMatch(/<Link href=\{`\/profile\/\$\{profile\.id\}`\}[^>]*>\s*<h3/)
    expect(page.match(/whitespace-normal/g)).toHaveLength(3)
  })

  it('opens the existing conversation from « Écrire », and the profile only when there is none', () => {
    const page = readFileSync(join(root, 'app/matches/page.tsx'), 'utf8')
    const service = readFileSync(join(root, 'lib/member-relationship-service.ts'), 'utf8')

    expect(page).toContain('profile.conversationId ? `/messages/${profile.conversationId}` : `/profile/${profile.id}`')
    expect(page).toContain('conversationId: relationship.conversation_id')
    expect(service).toContain('END AS conversation_id')
  })
})
