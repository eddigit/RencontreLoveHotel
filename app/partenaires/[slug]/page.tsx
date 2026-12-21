import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getServerSession } from 'next-auth/next'
import { ArrowLeft, Clock, ExternalLink, MapPin, Tag, Users } from 'lucide-react'
import { authOptions } from '@/lib/auth'
import { getShowcasePartner } from '@/lib/partner-showcase'
import { isValidPartnerSlug } from '@/lib/partners'
import { CopyCodeButton } from '@/components/partner-showcase/copy-code-button'
import { ReportPlayer } from '@/components/partner-showcase/report-player'
import { PartnerPhoto, placeLabel } from '@/components/partner-showcase/partner-cards'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Partenaire · Joug Rencontre',
  robots: { index: false, follow: false }
}

const dayFormat = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const formatDay = (day: string) => dayFormat.format(new Date(`${day}T00:00:00Z`))

function validity (from: string | null, until: string | null): string | null {
  if (from && until) return `Valable du ${formatDay(from)} au ${formatDay(until)}`
  if (until) return `Valable jusqu’au ${formatDay(until)}`
  if (from) return `Valable à partir du ${formatDay(from)}`
  return null
}

export default async function PartnerShowcasePage ({ params }: { params: Promise<{ slug: string }> }) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) redirect('/login')

  const { slug } = await params
  if (!isValidPartnerSlug(slug)) notFound()
  const partner = await getShowcasePartner(slug)
  if (!partner) notFound()

  const place = placeLabel(partner.arrondissement, partner.city)
  const gallery = partner.photoUrls.filter(url => url !== partner.coverPhotoUrl)
  const cover = partner.coverPhotoUrl ?? partner.photoUrls[0] ?? null
  const galleryPhotos = partner.coverPhotoUrl ? gallery : gallery.slice(1)

  return (
    <main className='mx-auto w-full max-w-5xl px-4 py-6 text-[#f1eee8] sm:py-8'>
      <Link href='/partenaires' className='inline-flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm font-semibold text-white/75 hover:text-[#d6bc87] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d6bc87]'>
        <ArrowLeft className='h-4 w-4' aria-hidden='true' />Tous les partenaires
      </Link>

      <article className='mt-3 overflow-hidden rounded-2xl border border-white/10 bg-[#141519]' aria-labelledby='partner-name'>
        <PartnerPhoto src={cover} alt={`Photo de ${partner.name}`} ratio='aspect-[16/9]' eager />
        <div className='space-y-6 p-5 sm:p-8'>
          <header className='space-y-2'>
            <p className='text-xs font-semibold uppercase tracking-[0.16em] text-[#d6bc87]'>{partner.category}</p>
            <h1 id='partner-name' className='text-3xl font-bold text-white sm:text-4xl'>{partner.name}</h1>
            {partner.headline && <p className='text-lg leading-7 text-white/80'>{partner.headline}</p>}
          </header>

          {partner.report && <section id="reportage" className="space-y-3" aria-labelledby="partner-report">
            <Link href="/lives?section=reportages" className="text-sm font-semibold text-[#d6bc87]">La chaîne Joug · Reportages</Link>
            <h2 id="partner-report" className="text-2xl font-semibold">{partner.report.title}</h2>
            <ReportPlayer report={partner.report} cover={cover} />
          </section>}

          <dl className='grid gap-3 text-sm sm:grid-cols-3'>
            {(place || partner.address) && <div className='flex gap-2'>
              <MapPin className='mt-0.5 h-4 w-4 shrink-0 text-[#d6bc87]' aria-hidden='true' />
              <div><dt className='sr-only'>Adresse</dt><dd className='text-white/80'>{[partner.address, place].filter(Boolean).join(' · ')}</dd></div>
            </div>}
            <div className='flex gap-2'>
              <Users className='mt-0.5 h-4 w-4 shrink-0 text-[#d6bc87]' aria-hidden='true' />
              <div><dt className='sr-only'>Ambiance</dt><dd className='text-white/80'>{partner.ambianceLabel}</dd></div>
            </div>
            {partner.openingHours && <div className='flex gap-2'>
              <Clock className='mt-0.5 h-4 w-4 shrink-0 text-[#d6bc87]' aria-hidden='true' />
              <div><dt className='sr-only'>Horaires</dt><dd className='whitespace-pre-line text-white/80'>{partner.openingHours}</dd></div>
            </div>}
          </dl>

          {partner.description && <section aria-labelledby='partner-about'>
            <h2 id='partner-about' className='text-lg font-semibold text-white'>Le lieu</h2>
            <p className='mt-2 whitespace-pre-line text-base leading-7 text-white/75'>{partner.description}</p>
          </section>}

          <section aria-labelledby='partner-offers' className='space-y-3'>
            <h2 id='partner-offers' className='text-lg font-semibold text-white'>Avantages membres</h2>
            {partner.offers.length === 0
              ? <p className='text-sm text-white/65'>Aucun avantage en cours pour le moment.</p>
              : <ul className='space-y-3'>
                  {partner.offers.map((offer, index) => {
                    const dates = validity(offer.validFrom, offer.validUntil)
                    return (
                      <li key={`${offer.title}-${index}`} className='rounded-2xl border border-[#d6bc87]/30 bg-[#d6bc87]/[0.06] p-4 sm:p-5'>
                        <h3 className='flex items-start gap-2 text-base font-semibold text-white'>
                          <Tag className='mt-1 h-4 w-4 shrink-0 text-[#d6bc87]' aria-hidden='true' />{offer.title}
                        </h3>
                        {offer.description && <p className='mt-2 whitespace-pre-line text-sm leading-6 text-white/75'>{offer.description}</p>}
                        {offer.promoCode && <div className='mt-4 flex flex-wrap items-center gap-3'>
                          <p className='text-sm text-white/70'>
                            <span className='block text-xs uppercase tracking-[0.14em] text-white/55'>Code promo</span>
                            <code className='mt-1 inline-block select-all rounded-xl border border-dashed border-[#d6bc87]/60 bg-[#0d0e11] px-4 py-2 font-mono text-lg font-semibold tracking-[0.12em] text-[#d6bc87]'>{offer.promoCode}</code>
                          </p>
                          <CopyCodeButton code={offer.promoCode} />
                        </div>}
                        {dates && <p className='mt-3 text-xs text-white/60'>{dates}</p>}
                      </li>
                    )
                  })}
                </ul>}
          </section>

          {galleryPhotos.length > 0 && <section aria-labelledby='partner-gallery'>
            <h2 id='partner-gallery' className='text-lg font-semibold text-white'>En images</h2>
            <ul className='mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3'>
              {galleryPhotos.map((url, index) => <li key={url} className='overflow-hidden rounded-xl border border-white/10'>
                <PartnerPhoto src={url} alt={`${partner.name}, photo ${index + 1}`} />
              </li>)}
            </ul>
          </section>}

          {partner.contactUrl && <a
            href={partner.contactUrl}
            target='_blank'
            rel='noopener noreferrer'
            className='inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#d6bc87] px-5 text-sm font-semibold text-[#141519] transition hover:bg-[#e3cfa4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d6bc87] focus-visible:ring-offset-2 focus-visible:ring-offset-[#141519]'
          >
            Réserver / contacter <ExternalLink className='h-4 w-4' aria-hidden='true' /><span className='sr-only'>(nouvel onglet)</span>
          </a>}
        </div>
      </article>
    </main>
  )
}
