import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'

describe('community wall UI', () => {
  it('keeps the composer visible and exposes the insertion point before the feed', () => {
    const source = readFileSync('components/community-wall.tsx', 'utf8')

    expect(source).toContain('betweenComposerAndFeed?: ReactNode')
    expect(source).toContain('currentUserName?: string | null')
    expect(source).toContain('currentUserAvatar?: string | null')
    expect(source).toContain("<form id='wall-composer' onSubmit={handleCreatePost}")
    expect(source).not.toContain('hidden={!composerOpen}')
    expect(source).toContain('min-h-[72px]')
    expect(source).toContain('bg-[#0d0e11]')
    expect(source).toContain('bg-[#191b20]')
    expect(source).toContain('bg-graphite')
    expect(source).toContain("{betweenComposerAndFeed && <div className='mt-4'>{betweenComposerAndFeed}</div>}")
  })
})

it('shows the entire flyer in the composer and the published post', () => {
  const source = readFileSync('components/community-wall.tsx', 'utf8')
  for (const src of ['imagePreview', 'post.image_url']) {
    const image = source.match(/<img\b[^>]+>/g)?.find(tag => tag.includes(`src={${src}}`))
    expect(image).toContain('object-contain')
    expect(image).toContain('max-w-full')
    expect(image).not.toContain('object-cover')
  }
  expect(source).toContain("label='Agrandir la photo'")
})
