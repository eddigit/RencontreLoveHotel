import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('médias de la messagerie', () => {
  const page = readFileSync('app/messages/[id]/page.tsx', 'utf8')
  it('ne les ouvre jamais dans un nouvel onglet (sortie de l’application)', () => {
    expect(page).not.toMatch(/target=['"]_blank['"]/)
    expect(page).toContain('MediaViewerTrigger')
  })
  it('les vidéos se lisent dans la page sur iPhone', () => {
    expect(page).toContain('playsInline')
    expect(readFileSync('components/media-viewer.tsx', 'utf8')).toContain('playsInline')
  })
})
