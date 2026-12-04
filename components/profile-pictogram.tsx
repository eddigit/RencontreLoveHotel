import type { ReactNode } from 'react'

const drawings: Record<string, ReactNode> = {
  serious: <>
      <path fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" d="M12 56 C20 55 21 70 33 67 C45 64 28 54 28 42 C28 29 44 26 50 39 C57 25 74 28 74 41 C74 53 60 64 50 73 C44 68 39 63 36 59 M58 62 C69 70 74 50 87 49"/>
    </>,
  regular: <>
      <path fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" d="M74 42 V29 Q74 23 68 23 H26 Q20 23 20 29 V72 Q20 78 26 78 H46 M32 16 V30 M61 16 V30 M21 37 H73 M31 48 H38 M45 48 H51 M31 59 H38 M52 66 A13 13 0 0 1 77 63 L78 57 M77 63 L71 62 M77 71 A13 13 0 0 1 52 73 L51 79 M52 73 L58 74"/>
    </>,
  casual: <>
      <path fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" d="M17 65 C28 65 34 62 43 57 M13 76 C30 76 41 70 50 61 M32 79 Q47 76 55 69 M64 20 C63 36 60 41 46 45 C60 47 64 52 65 65 C68 51 71 46 84 43 C70 40 66 35 64 20 Z"/>
    </>,
  friendship: <>
      <path fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" d="M16 42h29v13q0 12-14 12T16 55z M45 44q13-2 9 8q-2 5-11 5 M12 73h38 M58 29h22v11q0 10-11 10t-11-10z M80 31q10-2 8 5q-1 4-8 5 M29 34c-6-7 6-7 1-15 M67 22q-3-4 0-9"/>
    </>,
  fantasy_stories: <>
      <path fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" d="M14 37q18-6 34 3v36q-15-9-34-4z M48 40q11-7 25-6 M48 76q13-8 32-6V48 M24 48q8-1 15 3 M24 57q8-1 15 3 M55 56Q61 32 84 17Q87 40 65 50l-10 6z M55 56l21-28"/>
    </>,
  fantasy_sapio: <>
      <path fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" d="M47 64q-10 4-14-4q-12 0-11-11q-7-8 0-15q-1-11 10-12q5-10 14-5q10-1 10 10v19 M33 26q6 0 7 6 M26 42q9-4 13 3 M46 51q-5 1-6 7 M53 73C47 66 40 59 44 52Q49 44 58 51Q65 40 73 46C86 54 74 66 60 78Z"/>
    </>,
  fantasy_touch: <>
      <path fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" d="M33 42c-9-1-14-16-6-21q10-7 16 6q4 8-2 15 M48 46c-5-6-4-16 2-19q10-4 14 6q4 10-4 15 M14 76q1-25 16-32q6-3 13 7l12 9l13-8q6-2 7 2q2 5-17 15q-5 3-12-1l-14-9 M78 77q-1-20-15-29 M29 73q12 11 31 1"/>
    </>,
  fantasy_group: <>
      <path fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" d="M19 48a7 8 0 1 0 0-16a7 8 0 1 0 0 16 M7 67q0-13 12-15q8 0 12 6 M45 40a8 9 0 1 0 0-18a8 9 0 1 0 0 18 M29 66q0-20 16-22q10 0 15 9 M77 49a7 8 0 1 0 0-16a7 8 0 1 0 0 16 M66 60q5-9 12-8q13 2 14 15 M24 73q26 12 51 0"/>
    </>,
  fantasy_massage_give: <>
      <g fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
      <path d="M45 31C40 29 36 22 37 17C38 11 46 10 50 15C54 21 52 27 49 30 M50 33C54 25 61 24 65 29C71 34 70 46 77 51L85 57 M49 34C44 42 45 53 41 65Q40 69 37 69 M59 34C55 35 55 43 54 46L48 63Q46 69 43 68 M62 50Q65 55 65 60 M29 68C23 61 14 62 12 68C10 75 17 78 22 77 M27 70Q31 75 28 79 M18 85C25 84 31 75 37 71C44 66 49 68 56 71C64 76 70 73 76 69Q82 65 88 71 M36 81Q58 84 84 81 M18 58Q16 38 32 23 M57 18Q82 24 84 54"/>
      <path d="M92 37V19m-5 6 5-6 5 6"/>
      </g>
    </>,
  fantasy_massage_receive: <>
      <g fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
      <path d="M45 31C40 29 36 22 37 17C38 11 46 10 50 15C54 21 52 27 49 30 M50 33C54 25 61 24 65 29C71 34 70 46 77 51L85 57 M49 34C44 42 45 53 41 65Q40 69 37 69 M59 34C55 35 55 43 54 46L48 63Q46 69 43 68 M62 50Q65 55 65 60 M29 68C23 61 14 62 12 68C10 75 17 78 22 77 M27 70Q31 75 28 79 M18 85C25 84 31 75 37 71C44 66 49 68 56 71C64 76 70 73 76 69Q82 65 88 71 M36 81Q58 84 84 81 M18 58Q16 38 32 23 M57 18Q82 24 84 54"/>
      <path d="M92 19v18m-5-6 5 6 5-6"/>
      </g>
    </>,
  fantasy_blindfold_give: <>
      <path fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" d="M20 42q15-9 32-5l11 1-2 13q-4 7-14 1l-7-2q-8 6-16 3z M19 43l-8-4 M63 39l12-3 M62 47l13 3 M66 62l7-9 3-11q0-5 3-4l1 10 3-13q2-4 4-1l-2 18q-1 5-5 10l-6 8"/>
    </>,
  fantasy_blindfold_receive: <>
      <path fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" d="M34 30q4-14 19-14q15 0 19 14 M26 37q22-10 49-2l-3 15q-5 7-17 0l-6-2q-12 9-19 2z M31 53q3 14 16 22q6 4 12 0q11-8 14-23 M28 39l-12-6m12 11-13 6 M48 63q6 3 12-1"/>
    </>,
  fantasy_spank_give: <>
      <g fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
      <path d="M59 30C58 39 48 46 49 58C50 73 66 77 70 65C74 77 91 73 92 59C93 47 83 39 82 30 M70 65Q72 59 70 54"/>
      <path transform="translate(-7 0)" fill="none" d="M12 72 L17 64 Q17 60 16 54 L14 45 Q14 42 17 42 Q19 42 20 46 L23 52 L24 34 Q25 31 27 32 Q29 32 29 35 L29 46 L33 31 Q34 29 36 30 Q38 31 37 34 L34 48 L39 36 Q41 34 43 36 Q44 37 43 40 L38 52 L43 45 Q45 43 47 45 Q48 46 46 49 L38 62 Q35 68 28 70 L23 77"/>
      </g>
    </>,
  fantasy_spank_receive: <>
      <g fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
      <path d="M59 30C58 39 48 46 49 58C50 73 66 77 70 65C74 77 91 73 92 59C93 47 83 39 82 30 M70 65Q72 59 70 54"/>
      <path transform="translate(24 0)" fill="#121318" d="M12 72 L17 64 Q17 60 16 54 L14 45 Q14 42 17 42 Q19 42 20 46 L23 52 L24 34 Q25 31 27 32 Q29 32 29 35 L29 46 L33 31 Q34 29 36 30 Q38 31 37 34 L34 48 L39 36 Q41 34 43 36 Q44 37 43 40 L38 52 L43 45 Q45 43 47 45 Q48 46 46 49 L38 62 Q35 68 28 70 L23 77"/>
      <path d="M70 38l3 -4 M74 43l5 -2 M74 48l4 2"/>
      </g>
    </>,
  fantasy_belt_give: <>
      <g fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
      <path d="M59 30C58 39 48 46 49 58C50 73 66 77 70 65C74 77 91 73 92 59C93 47 83 39 82 30 M70 65Q72 59 70 54"/>
      <path transform="translate(-3 0)" fill="none" d="M10 74 Q17 68 24 58 Q30 49 40 48 L42 53 Q34 55 29 63 Q22 74 14 80 Z M12 71 L18 76 L13 82 L7 77 Z M25 63 l1 1 M29 58 l1 1"/>
      </g>
    </>,
  fantasy_belt_receive: <>
      <g fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
      <path d="M59 30C58 39 48 46 49 58C50 73 66 77 70 65C74 77 91 73 92 59C93 47 83 39 82 30 M70 65Q72 59 70 54"/>
      <path transform="translate(24 0)" fill="#121318" d="M10 74 Q17 68 24 58 Q30 49 40 48 L42 53 Q34 55 29 63 Q22 74 14 80 Z M12 71 L18 76 L13 82 L7 77 Z M25 63 l1 1 M29 58 l1 1"/>
      <path d="M65 43l2 -5 M69 47l5 -3 M70 52l5 1"/>
      </g>
    </>,
  fantasy_words: <>
      <path fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" d="M15 49q14-7 24-16q6-5 12 0q7-6 14 0l16 12q-19 29-39 22Q27 63 15 49Z M16 49q12 2 23-3q9-4 15-1q12-4 26 0 M77 29l6-6m-2 12 9-2"/>
    </>,
  fantasy_cam: <g fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <rect x="17" y="24" width="62" height="43" rx="8"/>
      <circle cx="48" cy="44" r="13"/>
      <circle cx="48" cy="44" r="6"/>
      <circle cx="69" cy="33" r="2" fill="currentColor"/>
      <path d="M43 67v8m10-8v8m-19 1h28"/>
    </g>,
  fantasy_film: <>
      <path fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" d="M16 36h48v36H16z M64 48l19-9v30L64 58 M26 30a8 8 0 1 0 0-16a8 8 0 1 0 0 16 M49 30a8 8 0 1 0 0-16a8 8 0 1 0 0 16 M29 53a4 4 0 1 0 0-8a4 4 0 1 0 0 8 M23 63q1-9 7-8q6 0 7 8 M47 53a4 4 0 1 0 0-8a4 4 0 1 0 0 8 M41 63q1-9 7-8q6 0 7 8"/>
    </>,
  fantasy_show: <>
      <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 16h52 M16 17v62q7-3 15 0q1-12-5-27q12-12 15-35 M27 21q0 17-5 24 M20 51q4 2 9 0 M22 56l3 13"/>
      <path d="M42 42c-4-3-6-10-3-15c3-5 11-5 14 0c3 5 1 11-3 15q-4 3-8 0z M57 73q0-16-5-24 M41 46q-5 0-8 3l-6 2 M30 57l9-3q3-1 6-4 M41 57q1 7-2 16"/>
      <path d="M60 55q15-18 31 0q-16 17-31 0z"/>
      <circle cx="75" cy="55" r="4.3"/>
      </g>
    </>,
  fantasy_watch: <>
      <path fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" d="M10 52q37-42 80 0q-39 39-80 0Z M38 45a13 13 0 1 0 22-1 M50 48a5 5 0 1 0 1 0 M27 31l-4-6m26 0v-8m23 14 5-6"/>
    </>,
}

export function ProfilePictogram({ value, className = 'size-9 shrink-0' }: { value: string; className?: string }) {
  const drawing = drawings[value]
  if (!drawing) return null
  return <svg aria-hidden="true" focusable="false" viewBox="0 0 100 100" className={className} color="#c6a567">{drawing}</svg>
}
