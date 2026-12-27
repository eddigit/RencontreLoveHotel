import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { clampCropArea } from '@/lib/photo-crop'

const read = (file: string) => readFileSync(join(process.cwd(), file), 'utf8')

describe('profile photo framing', () => {
  it('keeps the selected square inside the picture', () => {
    expect(clampCropArea({ x: 100.4, y: 0, width: 800.3, height: 800.3 }, 1600, 800)).toEqual({ x: 100, y: 0, width: 800, height: 800 })
    expect(clampCropArea({ x: 801, y: -3, width: 800, height: 800 }, 1600, 800)).toEqual({ x: 800, y: 0, width: 800, height: 800 })
    expect(clampCropArea({ x: 0, y: 0, width: 0, height: 0 }, 10, 10).width).toBe(1)
  })

  it('frames the photo before every avatar upload', () => {
    for (const file of ['components/UserProfileEditor.tsx', 'components/onboarding-avatar-step.tsx']) {
      const source = read(file)
      expect(source.indexOf('await cropImage(')).toBeGreaterThan(-1)
      expect(source.indexOf('await cropImage(')).toBeLessThan(source.indexOf('file: cropped'))
      expect(source).toContain('if (!cropped) return')
    }
    expect(read('components/UserProfileEditor.tsx')).toContain('Recadrer ma photo')
  })
})

describe('member photos open the profile', () => {
  it('in the inbox, the conversation, the wall and event participants', () => {
    expect(read('components/messages-inbox.tsx')).toContain('<MemberProfileLink memberId={conversation.other_user_id}')
    expect(read('app/messages/[id]/page.tsx').match(/<MemberProfileLink /g)).toHaveLength(3)
    expect(read('components/community-wall.tsx')).toContain("<Link href='/profile' aria-label='Ouvrir mon profil'")
    expect(read('app/events/[id]/EventDetailPage.tsx')).toContain('href={`/profile/${participant.id}`}')
  })
})
