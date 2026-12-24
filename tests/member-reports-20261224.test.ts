import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { escapeLike, normalizeMemberSearch, normalizedMemberTextSql } from '@/lib/member-search'
import { notificationGroup } from '@/lib/notification-groups'

const read = (path: string) => readFileSync(path, 'utf8')

describe('member search', () => {
  it('compares pseudonyms without case, accent or stray space', () => {
    expect(normalizeMemberSearch('  Éléonore   & Zoë ')).toBe('eleonore & zoe')
    expect(normalizeMemberSearch(undefined)).toBe('')
    expect(normalizedMemberTextSql('u.name')).toContain('NORMALIZE(LOWER(COALESCE(u.name')
  })

  it('treats % and _ typed by a member as ordinary characters', () => {
    expect(escapeLike('100%_a\\b')).toBe('100\\%\\_a\\\\b')
  })

  it('searches every visible member from the home page without reloading it at each letter', () => {
    const page = read('app/discover/page.tsx')
    expect(page).toContain('searchCommunityMembers({ search: trimmedSearch')
    expect(page).toContain("params.delete('q')")
    expect(page).toContain('[user?.id, isLoading, router, communityKey]')
    const typing = page.slice(page.indexOf('const handleSearchChange'), page.indexOf('const compatibleProfiles'))
    expect(typing).not.toContain('writeDiscoverUrlState')
  })

  it('does not reload the directory when only the session object is renewed', () => {
    expect(read('app/members/page.tsx')).toContain('[user?.id, isLoading, router, searchParamString]')
  })
})

describe('notifications', () => {
  it.each([
    ['new_message', 'messages'], ['message', 'messages'], ['admin_broadcast', 'messages'], ['official_moderation_message', 'messages'],
    ['match_request', 'likes'], ['match_accepted', 'likes'], ['like', 'likes'],
    ['event', 'events'], ['event_participation_request', 'events'],
    ['system', 'system'], ['private_album_request', 'system'], ['support_reply', 'system'], ['anything_new', 'system']
  ])('files %s under %s', (type, group) => { expect(notificationGroup(type)).toBe(group) })

  it('clears the badge of the current screen when the matches page is opened', () => {
    expect(read('app/matches/page.tsx')).toContain("markResourceAsRead('/matches')")
  })

  it('ignores a list requested before the member read something', () => {
    expect(read('contexts/notification-context.tsx')).toContain('version !== readVersion.current')
  })
})

describe('other member reports', () => {
  it('asks before removing a match', () => {
    const page = read('app/matches/page.tsx')
    expect(page).toContain('onClick={() => setRemoving(profile)}')
    expect(page).toContain('<AlertDialogAction onClick={() => { if (removing) void removeAccepted(removing) }}>')
  })

  it('keeps a deleted photo deleted after a tab change', () => {
    const manager = read('components/UserPhotosManager.tsx')
    expect(manager.slice(manager.indexOf('const handleDelete'))).toContain('router.refresh()')
  })

  it('lets a member choose the birth year directly', () => {
    for (const file of ['components/onboarding-form.tsx', 'components/UserProfileEditor.tsx']) {
      expect(read(file)).toContain('<BirthdayField')
      expect(read(file)).not.toContain("type='date'")
    }
  })

  it('opens the profile portrait uncropped', () => {
    expect(read('app/profile/[id]/page.tsx')).toContain("label='Voir la photo de profil en entier'")
  })

  it('never shows a publication of the automatic checks to a member', () => {
    expect(read('actions/community-wall-actions.ts')).toContain('wp.user_id <> ALL($2::uuid[]) OR $1 = ANY($2::uuid[])')
  })
})
