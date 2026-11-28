import { readdirSync, readFileSync, statSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'

function pages (dir: string, found: string[] = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) pages(path, found)
    else if (name === 'page.tsx') found.push(path)
  }
  return found
}

describe('administration navigation', () => {
  // The site shell is not drawn on /admin: each page brings its own header and tabs.
  it('gives every admin page the admin header and tabs, so no page is a dead end', () => {
    const missing = pages('app/admin').filter(file => {
      const source = readFileSync(file, 'utf8')
      return !source.includes('<AdminHeader') || !source.includes('<AdminTabs')
    })
    expect(missing).toEqual([])
  })

  it('lists the photo gallery in the admin tabs', () => {
    expect(readFileSync('components/admin-tabs.tsx', 'utf8')).toContain("href: '/admin/photos'")
  })
})
