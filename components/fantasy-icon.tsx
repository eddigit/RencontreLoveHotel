import type { ReactNode } from 'react'

const drawings: Record<string, ReactNode> = {
  stories: <><path d="M3 5.5c3-.8 6-.4 9 1.4 3-1.8 6-2.2 9-1.4v13c-3-.8-6-.4-9 1.4-3-1.8-6-2.2-9-1.4zM12 7v12"/><path d="m6 9 3 .6m6 0 3-.6"/></>,
  group: <><circle cx="12" cy="8" r="2.8"/><path d="M6.5 20v-1a5.5 5.5 0 0 1 11 0v1M5 6.5a2.5 2.5 0 1 0 0 5M19 6.5a2.5 2.5 0 0 1 0 5M2 18a4 4 0 0 1 3.5-4M22 18a4 4 0 0 0-3.5-4"/></>,
  sapio: <><path d="M8 21v-4c-3-2-4-4.3-4-7a7 7 0 0 1 14 0l2 4h-3v4h-4v3"/><path d="m8 10 2-3 3 3-3 2z"/></>,
  touch: <path d="M12 20S3 14.5 3 8.7C3 3.8 9 2.9 12 7c3-4.1 9-3.2 9 1.7C21 14.5 12 20 12 20Z"/>,
  massage: <><path d="M4 17c0-2 2-3 4-3h8c2 0 4 1 4 3s-2 3-4 3H8c-2 0-4-1-4-3ZM7 11c0-2 2-3 5-3s5 1 5 3-2 3-5 3-5-1-5-3Z"/><path d="M10 5c0-1 2-1 2-3"/></>,
  blindfold: <><path d="M3 9c5-2 13-2 18 0l-1 5c-.6 2-4.2 3-6.2.6L12 13l-1.8 1.6C8.2 17 4.6 16 4 14zM3 10 1 8m20 2 2-2"/></>,
  spank: <><path d="m5 19 5-6-1-2c-.6-1.2-.3-2.2.6-3.2l3.6-3.7a2.8 2.8 0 0 1 4 0l2.2 2.2a2.8 2.8 0 0 1 0 4l-3.7 3.6c-1 .9-2 1.2-3.2.6l-1-.5-5 6z"/><path d="m3 8 2 1m1-5 1 2"/></>,
  belt: <><rect x="3" y="9" width="7" height="7" rx="1.5"/><path d="M10 10c4 0 7-2 10-5l1 5c-2 3-6 5-11 5M6 12.5h5m5-2 .2-.1"/></>,
  words: <><path d="M3 5h18v12H10l-5 4v-4H3z"/><path d="m13 7-3 4h4l-2 4"/></>,
  film: <><rect x="3" y="6" width="12" height="12" rx="2.5"/><path d="m15 10 6-3v10l-6-3"/><circle cx="7" cy="10" r="1"/></>,
  show: <><path d="M3 20V4h18v16M3 5c0 5 2 8 5 9l-3 5m16-14c0 5-2 8-5 9l3 5"/><circle cx="12" cy="11" r="2"/><path d="M9 18a3 3 0 0 1 6 0"/></>,
  watch: <><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></>
}

export function FantasyIcon({ value }: { value: string }) {
  const motif = drawings[value.replace(/^fantasy_/, '').replace(/_(give|receive)$/, '')]
  if (!motif) return null
  return <svg aria-hidden="true" focusable="false" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">{motif}</svg>
}
