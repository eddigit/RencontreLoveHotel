'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowDown, CornerUpLeft, Send, X } from 'lucide-react'
import { postToTeam, readTeamThrough, teamHistory } from '@/actions/team-stream'
import type { Entry, TeamBoard } from '@/lib/team'

const clock = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export function TeamChat({ active, board, latest, seen, open, onRead }: {
  active: boolean; board: TeamBoard; latest: Entry[]; seen: string; open: (id: string) => void; onRead: (id: string) => void
}) {
  const router = useRouter()
  const [history, setHistory] = useState<Entry[]>([])
  const [more, setMore] = useState(latest.length === 50)
  const [text, setText] = useState('')
  const [quote, setQuote] = useState<Entry | null>(null)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [below, setBelow] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const editor = useRef<HTMLTextAreaElement>(null)
  const follow = useRef(true)
  const reading = useRef('0')
  const last = latest[0]?.id
  const entries = Array.from(new Map([...latest, ...history].map(row => [row.id, row])).values()).reverse()
  const name = (id: string | null) => board.members.find(m => m.id === id)?.name || 'Ancien membre'
  useEffect(() => {
    setHistory(previous => Array.from(new Map([...latest, ...previous].map(row => [row.id, row])).values()))
    if (box.current && follow.current) box.current.scrollTop = box.current.scrollHeight
    else if (last && last !== history[0]?.id) setBelow(true)
  }, [latest, last, active])
  useEffect(() => {
    const node = box.current?.lastElementChild
    if (!active || !last || !node || Number(last) <= Number(seen)) return
    let visible = false
    function mark() {
      if (!visible || !last || document.hidden || !document.hasFocus() || Number(reading.current) >= Number(last)) return
      reading.current = last
      readTeamThrough(last).then(() => onRead(last)).catch(() => { reading.current = '0' })
    }
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; mark() })
    observer.observe(node)
    window.addEventListener('focus', mark)
    document.addEventListener('visibilitychange', mark)
    return () => {
      observer.disconnect()
      window.removeEventListener('focus', mark)
      document.removeEventListener('visibilitychange', mark)
    }
  }, [last, seen, onRead, active])
  async function older() {
    if (!entries.length || loading) return
    setLoading(true)
    setError('')
    try {
      const rows = await teamHistory(entries[0].id)
      const height = box.current?.scrollHeight || 0
      setHistory(current => [...current, ...rows])
      setMore(rows.length === 50)
      requestAnimationFrame(() => { if (box.current) box.current.scrollTop += box.current.scrollHeight - height })
    } catch { setError('Historique indisponible. Réessayez.') } finally { setLoading(false) }
  }
  async function send() {
    if (busy || !text.trim()) return
    setBusy(true)
    setError('')
    try {
      await postToTeam(text, quote?.id || null)
      setText('')
      setQuote(null)
      follow.current = true
      setBelow(false)
      router.refresh()
      requestAnimationFrame(() => editor.current?.focus())
    } catch { setError('Message non envoyé. Votre texte est conservé.') }
    finally { setBusy(false) }
  }
  return <section className='relative overflow-hidden rounded-3xl border border-white/10 bg-[#15171b]'>
    <div className='border-b border-white/10 px-4 py-3'>
      <h3 className='font-semibold'>Discussion de l’équipe</h3>
      <p className='text-xs text-zinc-400'>Visible uniquement par les modérateurs et l’administrateur.</p>
    </div>
    <div ref={box} role='log' aria-label='Messages de l’équipe' className='h-[45dvh] min-h-64 max-h-[34rem] space-y-3 overflow-y-auto overscroll-contain bg-black/20 p-3 [overflow-anchor:none] sm:p-5'
      onScroll={e => {
        const node = e.currentTarget
        follow.current = node.scrollHeight - node.clientHeight - node.scrollTop < 50
        if (follow.current) setBelow(false)
      }}>
      {more && <button className='mx-auto block text-sm underline' disabled={loading} onClick={older}>Charger les messages précédents</button>}
      {!entries.length && <div className='grid h-full place-content-center gap-3 text-center'>
        <h4 className='text-xl font-semibold'>On commence par quoi ?</h4>
        <p className='mx-auto max-w-sm text-sm text-zinc-300'>Proposez une sortie, demandez un coup de main ou partagez une idée pour accueillir les nouveaux membres.</p>
        <button className='text-sm text-[#e2cd9e] underline' onClick={() => { setText('Cette semaine, je propose de '); editor.current?.focus() }}>Lancer la discussion</button>
      </div>}
      {entries.map(row => {
        const mine = row.author === board.viewerId
        return <article key={row.id} className={'w-fit max-w-[92%] rounded-2xl px-4 py-3 text-sm sm:max-w-[82%] ' +
          (mine ? 'ml-auto rounded-br-sm bg-[#323031]' : 'rounded-bl-sm bg-white/[0.06]')}>
          <div className='flex flex-wrap items-center gap-2 text-xs'>
            <strong className='break-words text-[#e2cd9e]'>{mine ? 'Vous' : name(row.author)}</strong>
            <time className='text-zinc-400'>{clock.format(row.date)}</time>
            <button type='button' aria-label={'Répondre à ' + name(row.author)} title='Citer ce message'
              onClick={() => { setQuote(row); editor.current?.focus() }} className='ml-auto p-1'><CornerUpLeft size={15}/></button>
          </div>
          {row.quote && <blockquote className='my-2 border-l-2 border-[#d6bc87] pl-2 text-xs text-zinc-300 [overflow-wrap:anywhere]'>{row.quote}</blockquote>}
          {row.topic && <button className='my-1 block text-left font-semibold underline [overflow-wrap:anywhere]' onClick={() => open(row.topic!)}>{row.title} ↗</button>}
          <p className='whitespace-pre-wrap leading-6 [overflow-wrap:anywhere]'>{row.body}</p>
        </article>
      })}
      <div aria-hidden className='h-px' />
    </div>
    {below && <button className='mx-auto flex items-center gap-2 py-2 text-sm text-[#e2cd9e]' onClick={() => {
      if (box.current) box.current.scrollTop = box.current.scrollHeight
    }}><ArrowDown size={16}/>Nouveaux messages</button>}
    {quote && <div className='flex gap-2 border-t border-white/10 px-4 py-2 text-xs'><span className='flex-1 truncate'>Réponse à {name(quote.author)} · {quote.body}</span>
      <button onClick={() => setQuote(null)} aria-label='Annuler la citation'><X size={16}/></button></div>}
    <form className='flex items-end gap-2 border-t border-white/10 p-3' onSubmit={e => { e.preventDefault(); void send() }}>
      <textarea className='min-w-0 flex-1 resize-none rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-base' rows={2}
        placeholder='Écrire à l’équipe…' aria-label='Message à l’équipe' maxLength={3000} ref={editor} value={text} readOnly={busy}
        onChange={e => setText(e.target.value)} onKeyDown={e => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(pointer: fine)').matches) {
            e.preventDefault(); void send()
          }
        }} />
      <button aria-label='Envoyer à l’équipe' disabled={busy || !text.trim()} className='rounded-full bg-[#e2cd9e] p-3 text-black disabled:opacity-40'><Send size={20}/></button>
    </form>
    {error && <p role='alert' className='px-4 pb-4 text-sm text-rose-300'>{error}</p>}
  </section>
}
