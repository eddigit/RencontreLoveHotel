'use client'

import type React from 'react'

export const controlClass = 'block min-h-11 w-full rounded-xl border border-white/20 bg-[#1c1d20] px-3 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d6bc87]'
export const textareaClass = 'block min-h-28 w-full rounded-xl border border-white/20 bg-[#1c1d20] px-3 py-2 text-sm leading-6 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d6bc87]'
export const cardClass = 'rounded-2xl border border-white/10 bg-white/[.04] p-4 sm:p-5'

export function Field ({ label, hint, children, className }: { label: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block space-y-1 text-sm font-semibold ${className ?? ''}`}>
      <span>{label}</span>
      {children}
      {hint && <span className='block text-xs font-normal text-white/60'>{hint}</span>}
    </label>
  )
}

export type FeedbackMessage = { kind: 'success' | 'error'; text: string } | null

export function Feedback ({ message }: { message: FeedbackMessage }) {
  if (!message) return null
  return message.kind === 'error'
    ? <p role='alert' className='rounded-xl border border-rose-300/30 bg-rose-950/30 px-3 py-2 text-sm text-rose-100'>{message.text}</p>
    : <p role='status' className='rounded-xl border border-emerald-300/30 bg-emerald-950/30 px-3 py-2 text-sm text-emerald-100'>{message.text}</p>
}

export function formValues (form: HTMLFormElement): Record<string, string> {
  const values: Record<string, string> = {}
  new FormData(form).forEach((value, key) => { values[key] = typeof value === 'string' ? value : '' })
  return values
}

const dateTime = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Paris' })
const dateOnly = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeZone: 'UTC' })

export function formatDateTime (iso: string | null) {
  return iso ? dateTime.format(new Date(iso)) : '—'
}

export function formatDate (day: string | null) {
  return day ? dateOnly.format(new Date(`${day}T00:00:00Z`)) : '—'
}
