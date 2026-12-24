'use client'

import { useEffect, useState } from 'react'
import { MAXIMUM_MEMBER_AGE, MINIMUM_MEMBER_AGE } from '@/lib/member-age'

const months = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const split = (value: string) => {
  const [year = '', month = '', day = ''] = value.slice(0, 10).split('-')
  return { day: day && String(Number(day)), month: month && String(Number(month)), year }
}

/**
 * Day, month and year chosen separately: on a phone the system calendar opens on a
 * recent month and hides how to reach a birth year.
 * The value stays a YYYY-MM-DD date, empty until the three parts are chosen.
 */
export function BirthdayField ({ id, value, onChange, labelledBy, describedBy, invalid, selectClassName }: {
  id?: string
  value: string
  onChange: (value: string) => void
  labelledBy: string
  describedBy?: string
  invalid?: boolean
  selectClassName: string
}) {
  const [parts, setParts] = useState(() => split(value))
  useEffect(() => { if (value) setParts(split(value)) }, [value])

  const lastYear = new Date().getUTCFullYear() - MINIMUM_MEMBER_AGE
  const update = (part: Partial<typeof parts>) => {
    const next = { ...parts, ...part }
    setParts(next)
    onChange(next.day && next.month && next.year
      ? `${next.year}-${next.month.padStart(2, '0')}-${next.day.padStart(2, '0')}`
      : '')
  }

  return (
    <div role='group' aria-labelledby={labelledBy} aria-describedby={describedBy} className='grid grid-cols-[1fr_1.5fr_1.25fr] gap-2'>
      <select id={id} aria-label='Jour de naissance' autoComplete='bday-day' aria-invalid={invalid} value={parts.day} onChange={event => update({ day: event.target.value })} className={selectClassName}>
        <option value=''>Jour</option>
        {Array.from({ length: 31 }, (_, index) => String(index + 1)).map(day => <option key={day} value={day}>{day}</option>)}
      </select>
      <select aria-label='Mois de naissance' autoComplete='bday-month' aria-invalid={invalid} value={parts.month} onChange={event => update({ month: event.target.value })} className={selectClassName}>
        <option value=''>Mois</option>
        {months.map((month, index) => <option key={month} value={String(index + 1)}>{month}</option>)}
      </select>
      <select aria-label='Année de naissance' autoComplete='bday-year' aria-invalid={invalid} value={parts.year} onChange={event => update({ year: event.target.value })} className={selectClassName}>
        <option value=''>Année</option>
        {Array.from({ length: MAXIMUM_MEMBER_AGE - MINIMUM_MEMBER_AGE + 1 }, (_, index) => String(lastYear - index)).map(year => <option key={year} value={year}>{year}</option>)}
      </select>
    </div>
  )
}
