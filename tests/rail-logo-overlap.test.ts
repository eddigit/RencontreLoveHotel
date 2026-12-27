import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

it('never squashes the logo onto the menu when the screen is short', () => {
  const css = readFileSync(join(process.cwd(), 'components/site-shell.module.css'), 'utf8')
  expect(css.match(/\.logoLockup \{[^}]*\}/)?.[0]).toContain('flex-shrink: 0')
})
