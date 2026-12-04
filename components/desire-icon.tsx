import { ProfilePictogram } from './profile-pictogram'
import type { ReactNode } from 'react'

// Each pictogram is paired with a visible label by the calling control.
const marks: Record<string, ReactNode> = {
  open_curtains: <><path d="M3 4h18M4 5v15m16-15v15M5 5c0 4 2 6 4 8l-5 2m15-10c0 4-2 6-4 8l5 2"/></>,
  playful: <><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 8h.01M12 12h.01M16 16h.01" strokeWidth="3"/></>,
  jacuzzi: <><path d="M3 13h18l-2 5a3 3 0 0 1-3 2H8a3 3 0 0 1-3-2zM7 10c-2-3 2-3 0-6m5 6c-2-3 2-3 0-6m5 6c-2-3 2-3 0-6"/></>,
  none: <><circle cx="12" cy="12" r="8"/><path d="M8 12h8"/></>,
}

const categoryAssets: Record<string, string> = {
  classic: 'classique', libertine: 'libertine', discreet: 'discrete', bdsm: 'bdsm',
  discovery: 'bdsm', dominant: 'bdsm', submissive: 'bdsm', switch: 'bdsm'
}

export function DesireIcon({ value, className = 'size-8 shrink-0' }: { value: string; className?: string }) {
  const aliases: Record<string, string> = { friendly: 'friendship', romantic: 'classic', openCurtains: 'open_curtains', open_to_other_couples: 'libertine' }
  const symbol = aliases[value] || value
  if (['serious', 'regular', 'casual', 'friendship'].includes(symbol)) return <ProfilePictogram value={symbol} className={className} />
  const asset = categoryAssets[symbol]
  if (asset) return <img src={`/icons/rencontres/${asset}.svg`} width="32" height="32" alt="" aria-hidden="true" className={className} />
  return <svg aria-hidden="true" focusable="false" className={className} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{marks[symbol]}</svg>
}
