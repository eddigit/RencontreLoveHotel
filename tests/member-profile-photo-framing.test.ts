import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('member profile photo framing', () => {
  it('uses a circular portrait over a blurred cover on phones and a circular desktop avatar', () => {
    const page = readFileSync('app/profile/[id]/page.tsx', 'utf8')

    expect(page).toContain("size-32 shrink-0 rounded-full")
    expect(page).toContain('rounded-full')
    expect(page).toContain('object-cover object-[center_35%]')
    expect(page).toContain('h-full w-full rounded-full object-cover object-[center_35%]')
    expect(page).not.toContain("absolute inset-x-0 bottom-0")
  })
})
