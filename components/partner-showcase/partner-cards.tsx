import Link from 'next/link'
import { ArrowRight, MapPin, Tag } from 'lucide-react'
import type { ShowcaseCard } from '@/lib/partner-showcase'

export function placeLabel (arrondissement: number | null, city: string | null): string | null {
  if (arrondissement) return `Paris ${arrondissement === 1 ? '1er' : `${arrondissement}e`}`
  return city
}

/** Fixed-ratio photo box; nothing but a sober placeholder when there is no https photo. */
export function PartnerPhoto ({ src, alt, ratio = 'aspect-[4/3]', eager = false }: { src: string | null; alt: string; ratio?: string; eager?: boolean }) {
  return (
    <div className={`relative ${ratio} w-full overflow-hidden bg-[#0d0e11]`}>
      {src
        ? <img src={src} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding='async' referrerPolicy='no-referrer' className='absolute inset-0 h-full w-full object-cover' />
        : <div aria-hidden='true' className='absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(214,188,135,0.18),transparent_60%)]' />}
    </div>
  )
}

export function PartnerCard ({ card, prominent = false }: { card: ShowcaseCard; prominent?: boolean }) {
  const place = placeLabel(card.arrondissement, card.city)
  const headingId = `partner-${card.slug}`
  return (
    <article aria-labelledby={headingId} className='flex h-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#141519]'>
      <PartnerPhoto src={card.coverPhotoUrl} alt={`Photo de ${card.name}`} ratio={prominent ? 'aspect-[16/10]' : 'aspect-[4/3]'} />
      <div className='flex flex-1 flex-col gap-3 p-4 sm:p-5'>
        <div className='space-y-1'>
          <p className='text-xs font-semibold uppercase tracking-[0.14em] text-[#d6bc87]'>{card.category}</p>
          <h3 id={headingId} className='text-lg font-semibold text-white'>{card.name}</h3>
          {place && <p className='flex items-center gap-1.5 text-sm text-white/65'><MapPin className='h-4 w-4' aria-hidden='true' />{place}</p>}
        </div>
        {card.headline && <p className='text-sm leading-6 text-white/80'>{card.headline}</p>}
        {card.dealTitle && <p className='flex items-start gap-2 rounded-xl border border-[#d6bc87]/30 bg-[#d6bc87]/10 px-3 py-2 text-sm text-[#f1e4c6]'>
          <Tag className='mt-0.5 h-4 w-4 shrink-0 text-[#d6bc87]' aria-hidden='true' />
          <span><span className='sr-only'>Avantage membre : </span>{card.dealTitle}</span>
        </p>}
        <div className='mt-auto pt-1'>
          <Link
            href={`/partenaires/${card.slug}`}
            aria-label={`Voir la fiche de ${card.name}`}
            className='inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/15 px-4 text-sm font-semibold text-white transition hover:border-[#d6bc87]/60 hover:text-[#d6bc87] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d6bc87]'
          >
            Voir la fiche <ArrowRight className='h-4 w-4' aria-hidden='true' />
          </Link>
        </div>
      </div>
    </article>
  )
}
