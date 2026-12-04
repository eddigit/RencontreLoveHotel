'use client'

import { RENEWAL_FLYER, renewalEmailHtml } from '@/lib/renewal-flyer'
import { AdminFlyer, uploadFlyer } from '@/components/admin-flyer'
import { ANIMATION_TEMPLATES, COMMUNITY_TEMPLATES } from '@/lib/animation-templates'
import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Activity, AlertTriangle, Clock3, Mail, MailCheck, MessageSquare, RefreshCw, Search, Star, Users } from 'lucide-react'
import { getAdminMemberEngagementStats, type AdminMemberEngagementStats, type AdminStatsPeriodDays } from '@/actions/admin-stats-actions'
import { getAdminWebAudience, type AdminWebAudience } from '@/actions/admin-web-audience-actions'
import { starSelectedMembers } from '@/actions/admin-member-selection-actions'
import { createEmailTemplate, createEmailCampaignDraft, previewEmailAudience, type EmailAudiencePreview } from '@/actions/email-campaign-actions'
import { sendInternalMessageToMembers } from '@/actions/notification-actions'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { displayMemberName } from '@/lib/display-member-name'

const PERIODS: Array<{ value: AdminStatsPeriodDays; label: string }> = [
  { value: 7, label: '7 jours' },
  { value: 30, label: '30 jours' },
  { value: 90, label: '90 jours' }
]

const EMAIL_REASON_LABELS: Record<string, string> = {
  campaign_opted_in: 'accord donné',
  missing_campaign_opt_in: 'accord jamais donné',
  opted_out: 'refus enregistré',
  suppressed: 'adresse supprimée',
  banned_or_inactive: 'compte inactif'
}

type SortKey = 'activeDays' | 'successfulLogins' | 'messagesSent' | 'messagesReceived' | 'deliveredMessages' | 'readMessages' | 'unreadMessages' | 'repliedConversations' | 'lastSeenAt'
type ProfileFilter = 'all' | 'woman' | 'man' | 'couple'
type PhotoFilter = 'all' | 'with' | 'without'

/** One-click selections. Each sets the filters, then selects every member they keep. */
const SELECTION_SHORTCUTS: Array<{ id: string; label: string; activity: 'all' | 'active'; profile: ProfileFilter; photo: PhotoFilter }> = [
  { id: 'active', label: 'Les actifs', activity: 'active', profile: 'all', photo: 'all' },
  { id: 'active-photo', label: 'Actifs avec photo', activity: 'active', profile: 'all', photo: 'with' },
  { id: 'women', label: 'Les femmes', activity: 'all', profile: 'woman', photo: 'all' },
  { id: 'couples', label: 'Les couples', activity: 'all', profile: 'couple', photo: 'all' },
  { id: 'men', label: 'Les hommes', activity: 'all', profile: 'man', photo: 'all' },
  { id: 'photo', label: 'Avec photo', activity: 'all', profile: 'all', photo: 'with' },
  { id: 'no-photo', label: 'Sans photo', activity: 'all', profile: 'all', photo: 'without' }
]

export const INTERNAL_MESSAGE_TEMPLATES: Array<{ id: string; label: string; title: string; body: string }> = [
  {
    ...ANIMATION_TEMPLATES.find(model => model.id === 'renewal')!,
    id: 'rename',
    label: 'Nouveau nom : Joug Rencontre'
  },
  {
    id: 'come-back',
    label: 'Relance : revenez nous voir',
    title: 'Du nouveau vous attend sur Joug Rencontre',
    body: 'Bonjour,\n\nCela fait un moment que nous ne vous avons pas vu. De nouveaux membres ont rejoint le cercle et de nouvelles sorties sont proposées.\n\nConnectez-vous pour découvrir les profils qui vous correspondent et répondre à vos messages.\n\nL’équipe Joug'
  },
  {
    id: 'photo',
    label: 'Ajoutez une photo',
    title: 'Une photo personnelle change tout',
    body: 'Bonjour,\n\nLes fiches avec une photo personnelle sont les seules mises en avant, et ce sont elles qui reçoivent des messages.\n\nAjoutez la vôtre depuis votre profil : vous choisissez qui peut la voir.\n\nL’équipe Joug'
  },
  {
    id: 'news-consent',
    label: 'Recevoir nos nouvelles par e-mail',
    title: 'Souhaitez-vous recevoir nos nouvelles par e-mail ?',
    body: 'Bonjour,\n\nPour être prévenu des soirées, des nouveaux lieux partenaires et des nouveautés de Joug Rencontre, cochez « Actualités et invitations » dans les préférences e-mail de votre profil.\n\nVous pourrez vous désinscrire à tout moment, en un clic.\n\nL’équipe Joug'
  },
  ...COMMUNITY_TEMPLATES
]

function Metric({ label, value, tone = 'text-foreground' }: { label: string; value: number | null; tone?: string }) {
  return <div className='rounded-lg border border-border/60 bg-background/60 p-3'><div className={`text-2xl font-bold ${tone}`}>{value?.toLocaleString('fr-FR') ?? '—'}</div><div className='mt-1 text-xs text-muted-foreground'>{label}</div></div>
}

export function AdminMemberEngagementStats() {
  const [periodDays, setPeriodDays] = useState<AdminStatsPeriodDays>(30)
  const [data, setData] = useState<AdminMemberEngagementStats | null>(null)
  const [audience, setAudience] = useState<AdminWebAudience | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState<SortKey>('activeDays')
  const [sortAscending, setSortAscending] = useState(false)
  const [activityFilter, setActivityFilter] = useState<'all' | 'active' | 'messages'>('all')
  const [profileFilter, setProfileFilter] = useState<ProfileFilter>('all')
  const [photoFilter, setPhotoFilter] = useState<PhotoFilter>('all')
  const [newsFilter, setNewsFilter] = useState<'all' | 'optedIn' | 'optedOut'>('all')
  const [emailCategory, setEmailCategory] = useState<'all' | 'messages' | 'matches' | 'events'>('all')
  const [page, setPage] = useState(0)
  const pageSize = 50
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [panel, setPanel] = useState<'none' | 'message' | 'email'>('none')
  const [messageTitle, setMessageTitle] = useState('')
  const [messageBody, setMessageBody] = useState('')
  const [flyer, setFlyer] = useState<File | null>(null)
  const [renewalFlyer, setRenewalFlyer] = useState(false)
  const [emailModel, setEmailModel] = useState('')
  const [emailPreview, setEmailPreview] = useState<EmailAudiencePreview | null>(null)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  const requestId = useRef(0)
  const refresh = useCallback(async () => {
    const id = ++requestId.current
    setLoading(true)
    try {
      const [result, webAudience] = await Promise.all([
        getAdminMemberEngagementStats(periodDays),
        getAdminWebAudience(periodDays).catch(() => null)
      ])
      if (id !== requestId.current) return
      setAudience(webAudience)
      setData(result)
      setError(null)
    } catch (refreshError) {
      if (id !== requestId.current) return
      console.error('Statistiques de fréquentation indisponibles:', refreshError)
      setError('Les statistiques de fréquentation sont momentanément indisponibles.')
    } finally {
      if (id === requestId.current) setLoading(false)
    }
  }, [periodDays])

  useEffect(() => { refresh() }, [refresh])

  const members = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('fr-FR')
    const searched = !term || !data
      ? data?.members || []
      : data.members.filter(member => `${member.name || ''} ${member.email}`.toLocaleLowerCase('fr-FR').includes(term))
    const filtered = searched.filter(member => (activityFilter === 'all' || (activityFilter === 'active' && member.activeDays > 0) || (activityFilter === 'messages' && (member.messagesSent > 0 || member.messagesReceived > 0))) && (profileFilter === 'all' || member.profileCategory === profileFilter) && (photoFilter === 'all' || member.hasPhoto === (photoFilter === 'with')) && (newsFilter === 'all' || (newsFilter === 'optedIn' && member.emailNewsOptIn === true) || (newsFilter === 'optedOut' && member.emailNewsOptIn === false)) && (emailCategory === 'all' || member.emailActivityCategories?.[emailCategory] === true))
    const direction = sortAscending ? -1 : 1
    const primary = (left: typeof filtered[number], right: typeof filtered[number]) => sortBy === 'lastSeenAt'
      ? (right.lastSeenAt || '').localeCompare(left.lastSeenAt || '')
      : right[sortBy] - left[sortBy]
    return [...filtered].sort((left, right) => direction * primary(left, right) || (right.lastSeenAt || '').localeCompare(left.lastSeenAt || '') || (left.name || left.email).localeCompare(right.name || right.email, 'fr'))
  }, [data, search, sortBy, sortAscending, activityFilter, profileFilter, photoFilter, newsFilter, emailCategory])
  const pageCount = Math.max(1, Math.ceil(members.length / pageSize))
  const currentPage = Math.min(page, pageCount - 1)
  const visibleMembers = members.slice(currentPage * pageSize, (currentPage + 1) * pageSize)

  const selectedIds = useMemo(() => Array.from(selected), [selected])
  const memberLabel = useCallback((id: string) => {
    const member = data?.members.find(candidate => candidate.userId === id)
    return member ? (member.name ? displayMemberName(member.name) : member.email) : id
  }, [data])

  function toggleMember(id: string) {
    setSelected(current => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
    setEmailPreview(null)
  }
  function selectFiltered() { setSelected(new Set(members.slice(0, 500).map(member => member.userId))); setEmailPreview(null) }
  /** Apply a shortcut: show the group in the table and select every reachable member of it. */
  function applyShortcut(shortcut: typeof SELECTION_SHORTCUTS[number]) {
    setSearch(''); setNewsFilter('all'); setEmailCategory('all'); setPage(0)
    setActivityFilter(shortcut.activity); setProfileFilter(shortcut.profile); setPhotoFilter(shortcut.photo)
    const group = (data?.members || []).filter(member => member.role !== 'admin' && member.reachable &&
      (shortcut.activity === 'all' || member.activeDays > 0) &&
      (shortcut.profile === 'all' || member.profileCategory === shortcut.profile) &&
      (shortcut.photo === 'all' || member.hasPhoto === (shortcut.photo === 'with')))
      .sort((left, right) => right.activeDays - left.activeDays || (right.lastSeenAt || '').localeCompare(left.lastSeenAt || ''))
    setSelected(new Set(group.slice(0, 500).map(member => member.userId)))
    setEmailPreview(null)
    setFeedback({ tone: 'ok', text: `${Math.min(group.length, 500).toLocaleString('fr-FR')} membre(s) sélectionné(s) : ${shortcut.label.toLocaleLowerCase('fr-FR')}${group.length > 500 ? ' (limité aux 500 plus actifs)' : ''}.` })
  }
  function applyTemplate(id: string) {
    const template = INTERNAL_MESSAGE_TEMPLATES.find(candidate => candidate.id === id)
    setRenewalFlyer(id === 'rename')
    if (template) { setMessageTitle(template.title); setMessageBody(template.body) }
  }
  function clearSelection() { setSelected(new Set()); setPanel('none'); setEmailPreview(null) }

  async function runAction(action: () => Promise<string>) {
    setBusy(true)
    setFeedback(null)
    try {
      setFeedback({ tone: 'ok', text: await action() })
    } catch (actionError) {
      setFeedback({ tone: 'error', text: actionError instanceof Error ? actionError.message : 'Action impossible.' })
    } finally {
      setBusy(false)
    }
  }

  function starSelection() {
    if (!window.confirm(`Mettre en avant ${selectedIds.length} membre(s) ? Les fiches sans photo personnelle seront ignorées.`)) return
    runAction(async () => {
      const result = await starSelectedMembers(selectedIds)
      const withoutPhoto = result.withoutPhotoIds.map(memberLabel)
      return `${result.starredCount} fiche(s) mise(s) en avant, ${result.alreadyStarredCount} l’étaient déjà.` +
        (withoutPhoto.length ? ` Sans photo personnelle, non mises en avant : ${withoutPhoto.join(', ')}.` : '')
    })
  }

  function sendMessage() {
    if (!window.confirm(`Envoyer ce message interne à ${selectedIds.length} membre(s) ? Aucun e-mail ne part.`)) return
    runAction(async () => {
      const result = await sendInternalMessageToMembers({ userIds: selectedIds, title: messageTitle, description: messageBody, renewalFlyer, flyer: await uploadFlyer(flyer) })
      setRenewalFlyer(false); setFlyer(null); setPanel('none'); setMessageTitle(''); setMessageBody('')
      return `Message interne envoyé à ${result.recipientCount} membre(s)` + (result.skippedCount ? `, ${result.skippedCount} écarté(s) (compte inactif ou vous-même).` : '.')
    })
  }

  function checkEmailAudience() {
    setPanel('email')
    runAction(async () => {
      const preview = await previewEmailAudience({ audience: 'manual', userIds: selectedIds })
      setEmailPreview(preview)
      return `${preview.eligible} membre(s) sur ${preview.total} recevraient une campagne e-mail.`
    })
  }

  function createEmailDraft() {
    runAction(async () => {
      const model = ANIMATION_TEMPLATES.find(item => item.id === emailModel && item.channels.includes('email'))
      const paragraphs = model ? model.body.split('\n\n').map(text => '<p>' + text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') + '</p>').join('') : ''
      const template = model && await createEmailTemplate({
        name: model.label, slug: model.id + '-' + crypto.randomUUID(), subject: model.title,
        bodyText: model.body, bodyHtml: model.id === 'renewal' ? renewalEmailHtml(paragraphs, location.origin, location.origin + '/profile?tab=emails') : paragraphs
      })
      const { preview } = await createEmailCampaignDraft({
        templateId: template?.id,
        name: `Sélection du ${new Date().toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' })} (${selectedIds.length} membres)`,
        audienceFilter: { audience: 'manual', userIds: selectedIds }
      })
      return `Brouillon créé pour ${preview.eligible} destinataire(s). Retrouvez le brouillon dans Campagnes e-mail.`
    })
  }

  function changeSearch(value: string) { setSearch(value); setPage(0) }
  function changeSort(value: SortKey) { setSortBy(value); setSortAscending(false); setPage(0) }
  /** Column header click: largest first, then smallest first on a second click. */
  function sortByColumn(value: SortKey) { setSortAscending(sortBy === value ? !sortAscending : false); setSortBy(value); setPage(0) }
  const sortHeader = (key: SortKey, label: string, align: 'right' | 'left' = 'right') => <th className={`px-3 py-3 ${align === 'right' ? 'text-right' : ''}`} aria-sort={sortBy === key ? (sortAscending ? 'ascending' : 'descending') : 'none'}><button type='button' onClick={() => sortByColumn(key)} className={`inline-flex min-h-8 items-center gap-1 whitespace-nowrap hover:text-foreground ${sortBy === key ? 'font-bold text-foreground' : ''}`} title={`Trier par ${label.toLocaleLowerCase('fr-FR')}`}>{label}<span aria-hidden='true'>{sortBy === key ? (sortAscending ? '▲' : '▼') : '↕'}</span></button></th>
  function changeActivity(value: 'all' | 'active' | 'messages') { setActivityFilter(value); setPage(0) }
  function changeProfile(value: ProfileFilter) { setProfileFilter(value); setPage(0) }
  function changePhoto(value: PhotoFilter) { setPhotoFilter(value); setPage(0) }
  function changeNews(value: 'all' | 'optedIn' | 'optedOut') { setNewsFilter(value); setPage(0) }
  function changeEmailCategory(value: 'all' | 'messages' | 'matches' | 'events') { setEmailCategory(value); setPage(0) }

  return <Card className='mb-8 overflow-hidden border-primary/20' data-testid='admin-member-engagement-stats'>
    <CardHeader className='border-b border-border/60'>
      <div className='flex flex-col justify-between gap-4 lg:flex-row lg:items-start'>
        <div>
          <CardTitle className='flex items-center gap-2 text-xl'><Activity className='h-5 w-5 text-emerald-500' />Fréquentation et messages par membre</CardTitle>
          <CardDescription className='mt-2'>Comptes, présence, réceptions et lectures sur la période — sans aucun contenu de message.</CardDescription>
        </div>
        <div className='flex flex-wrap gap-2'>
          {PERIODS.map(period => <Button key={period.value} size='sm' variant={period.value === periodDays ? 'default' : 'outline'} onClick={() => setPeriodDays(period.value)}>{period.label}</Button>)}
          <Button variant='outline' size='sm' onClick={refresh} disabled={loading} aria-label='Actualiser les statistiques de fréquentation'><RefreshCw className={`mr-2 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />Actualiser</Button>
        </div>
      </div>
    </CardHeader>
    <CardContent className='space-y-5 pt-6'>
      {error ? <div className='flex gap-3 rounded-lg border border-red-500/20 bg-red-500/10 p-4 text-red-500'><AlertTriangle className='h-5 w-5' />{error}</div> : !data ? <div className='h-72 animate-pulse rounded-xl bg-muted' /> : <>
        <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-5'>
          <Metric label='Comptes enregistrés' value={data.accounts.total} tone='text-sky-500' />
          <Metric label='Comptes actifs' value={data.accounts.active} tone='text-emerald-500' />
          <Metric label='En ligne maintenant' value={data.accounts.online} tone='text-emerald-500' />
          <Metric label='Messages envoyés' value={data.messageReceiptsAvailable ? data.messages.sent : null} tone='text-[#d6bc87]' />
          <Metric label='Messages lus' value={data.messageReceiptsAvailable ? data.messages.read : null} tone='text-[#d6bc87]' />
        </div>

        {audience?.status === 'ok' ? <div className='rounded-lg border border-border/60 bg-background/60 p-4' data-testid='admin-web-audience'>
          <h3 className='font-semibold'>Audience web sur {audience.periodDays} jours</h3>
          <p className='mt-1 text-xs text-muted-foreground'>Visiteurs anonymes mesurés par Vercel, sans cookie. Un visiteur n’est pas un membre : ces chiffres ne se rattachent à aucun compte.</p>
          <div className='mt-3 grid gap-3 sm:grid-cols-2'>
            <Metric label='Visiteurs' value={audience.visitors} tone='text-sky-500' />
            <Metric label='Pages vues' value={audience.pageviews} tone='text-sky-500' />
          </div>
          <div className='mt-4 grid gap-4 text-sm md:grid-cols-2'>
            <div><h4 className='mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground'>Pages les plus vues</h4><ul className='space-y-1'>{audience.topPages.map(row => <li key={row.label} className='flex justify-between gap-3'><span className='truncate'>{row.label}</span><span className='shrink-0 text-muted-foreground'>{row.visitors.toLocaleString('fr-FR')} visiteurs · {row.pageviews.toLocaleString('fr-FR')} vues</span></li>)}</ul></div>
            <div><h4 className='mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground'>Provenance</h4><ul className='space-y-1'>{audience.topSources.map(row => <li key={row.label} className='flex justify-between gap-3'><span className='truncate'>{row.label}</span><span className='shrink-0 text-muted-foreground'>{row.visitors.toLocaleString('fr-FR')} visiteurs</span></li>)}</ul></div>
          </div>
        </div> : <div className='rounded-lg border border-amber-500/25 bg-graphite p-4 text-sm text-amber-700 dark:text-amber-300'>
          <div className='flex gap-2 font-semibold'><AlertTriangle className='mt-0.5 h-4 w-4 shrink-0' />Audience web</div>
          <p className='mt-1'>{audience?.status === 'unavailable' ? 'Vercel n’a pas répondu : les chiffres d’audience ne sont pas affichés.' : 'Les chiffres d’audience s’afficheront ici dès qu’un jeton de lecture Vercel sera enregistré dans la configuration du site.'} <a className='font-semibold underline' href={data.anonymousVisitors.audienceUrl} target='_blank' rel='noreferrer'>Ouvrir Vercel Analytics</a>.</p>
        </div>}

        {!data.presenceAvailable || !data.presenceHistoryAvailable || !data.authAuditAvailable || !data.messageReceiptsAvailable ? <div className='rounded-lg border border-dashed border-amber-500/40 p-4 text-sm text-amber-700 dark:text-amber-300'>
          {!data.presenceAvailable ? 'La présence courante est indisponible. ' : ''}{!data.presenceHistoryAvailable ? "L’historique journalier de présence n’est pas encore disponible : les jours actifs n’incluent que les traces de connexion, de message et la dernière présence. " : ''}{!data.authAuditAvailable ? "L’historique d’authentification n’est pas disponible. " : ''}{!data.messageReceiptsAvailable ? 'Les reçus de livraison et de lecture sont indisponibles.' : ''}
        </div> : null}

        <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-5'>
          <Metric label='Réceptions 1:1' value={data.messageReceiptsAvailable ? data.members.reduce((total, member) => total + member.messagesReceived, 0) : null} tone='text-sky-500' />
          <Metric label='Livrés' value={data.messageReceiptsAvailable ? data.messages.delivered : null} tone='text-emerald-500' />
          <Metric label='En attente de livraison' value={data.messageReceiptsAvailable ? data.messages.pendingDelivery : null} tone='text-amber-500' />
          <Metric label='Non lus' value={data.messageReceiptsAvailable ? data.messages.unread : null} tone='text-orange-500' />
          <Metric label='Connexions réussies' value={data.authAuditAvailable ? data.members.reduce((total, member) => total + member.successfulLogins, 0) : null} tone='text-[#d6bc87]' />
        </div>
        <p className='text-xs text-muted-foreground'>Un message lu compte comme livré, y compris pour les anciens échanges sans accusé de livraison. Les états de livraison, lecture et réponse sont rattachés à un membre uniquement pour les conversations à deux participants. « Réponses 1:1 » compte les conversations où le membre a répondu après un message reçu pendant la période. Les conversations de groupe sont exclues ; les totaux généraux restent distincts.</p>

        <div className='flex flex-col justify-between gap-3 sm:flex-row sm:items-center'>
          <div><h3 className='flex items-center gap-2 font-semibold'><Users className='h-4 w-4 text-sky-500' />Membres identifiés</h3><p className='text-xs text-muted-foreground'>Jours actifs = jour distinct avec connexion réussie, message envoyé ou présence enregistrée.</p></div>
          <div className='flex w-full flex-wrap gap-2 sm:w-auto'><select value={activityFilter} onChange={event => changeActivity(event.target.value as 'all' | 'active' | 'messages')} aria-label='Filtrer par activité' className='h-10 rounded-md border border-input bg-background px-3 text-sm'><option value='all'>Toute activité</option><option value='active'>Actifs</option><option value='messages'>Avec messages</option></select><select value={profileFilter} onChange={event => changeProfile(event.target.value as ProfileFilter)} aria-label='Filtrer par type de profil' className='h-10 rounded-md border border-input bg-background px-3 text-sm'><option value='all'>Tous les profils</option><option value='woman'>Femmes</option><option value='man'>Hommes</option><option value='couple'>Couples</option></select><select value={photoFilter} onChange={event => changePhoto(event.target.value as PhotoFilter)} aria-label='Filtrer par photo' className='h-10 rounded-md border border-input bg-background px-3 text-sm'><option value='all'>Photo : tous</option><option value='with'>Avec photo</option><option value='without'>Sans photo</option></select><select value={newsFilter} onChange={event => changeNews(event.target.value as 'all' | 'optedIn' | 'optedOut')} aria-label='Filtrer par actualités e-mail' disabled={!data.emailPreferencesAvailable} className='h-10 rounded-md border border-input bg-background px-3 text-sm'><option value='all'>Actualités : tous</option><option value='optedIn'>Actualités : oui</option><option value='optedOut'>Actualités : non</option></select><select value={emailCategory} onChange={event => changeEmailCategory(event.target.value as 'all' | 'messages' | 'matches' | 'events')} aria-label='Filtrer par catégorie e-mail' disabled={!data.emailPreferencesAvailable} className='h-10 rounded-md border border-input bg-background px-3 text-sm'><option value='all'>E-mails : catégories</option><option value='messages'>E-mails messages</option><option value='matches'>E-mails matchs</option><option value='events'>E-mails événements</option></select><label className='sr-only' htmlFor='member-stat-sort'>Trier les membres</label><select id='member-stat-sort' value={sortBy} onChange={event => changeSort(event.target.value as SortKey)} className='h-10 rounded-md border border-input bg-background px-3 text-sm'><option value='activeDays'>Plus actifs</option><option value='messagesReceived'>Plus de reçus 1:1</option><option value='readMessages'>Plus de lus 1:1</option><option value='unreadMessages'>Plus de non lus 1:1</option><option value='repliedConversations'>Plus de réponses 1:1</option></select><div className='relative min-w-0 flex-1 sm:w-72'><Search className='absolute left-3 top-3 h-4 w-4 text-muted-foreground' /><Input value={search} onChange={event => changeSearch(event.target.value)} placeholder='Trouver un membre…' aria-label='Trouver un membre par nom ou email' className='pl-9' /></div></div>
        </div>
        <div className='rounded-lg border border-primary/30 bg-background/60 p-4' data-testid='member-selection-bar'>
          <div className='mb-3 flex flex-wrap items-center gap-2' data-testid='member-selection-shortcuts'>
            <span className='mr-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground'>Sélection rapide</span>
            {SELECTION_SHORTCUTS.map(shortcut => <Button key={shortcut.id} size='sm' variant='secondary' onClick={() => applyShortcut(shortcut)}>{shortcut.label}</Button>)}
          </div>
          <div className='flex flex-wrap items-center gap-2'>
            <span className='mr-2 text-sm font-semibold'>{selected.size.toLocaleString('fr-FR')} membre(s) sélectionné(s)</span>
            <Button size='sm' variant='outline' onClick={selectFiltered} disabled={members.length === 0}>Sélectionner les {Math.min(members.length, 500).toLocaleString('fr-FR')} filtrés</Button>
            <Button size='sm' variant='ghost' onClick={clearSelection} disabled={selected.size === 0}>Tout désélectionner</Button>
            <span className='flex-1' />
            <Button size='sm' onClick={() => setPanel(panel === 'message' ? 'none' : 'message')} disabled={selected.size === 0 || busy}><MessageSquare className='mr-2 h-4 w-4' />Message interne</Button>
            <Button size='sm' variant='outline' onClick={starSelection} disabled={selected.size === 0 || busy}><Star className='mr-2 h-4 w-4' />Mettre en avant</Button>
            <Button size='sm' variant='outline' onClick={checkEmailAudience} disabled={selected.size === 0 || busy}><Mail className='mr-2 h-4 w-4' />Audience e-mail</Button>
          </div>
          {panel === 'message' && selected.size > 0 ? <div className='mt-4 space-y-3'>
            <select defaultValue='' onChange={event => { applyTemplate(event.target.value); event.target.value = '' }} aria-label='Choisir un modèle de message' className='h-10 w-full rounded-md border border-input bg-background px-3 text-sm'><option value='' disabled>Partir d’un modèle…</option>{INTERNAL_MESSAGE_TEMPLATES.map(template => <option key={template.id} value={template.id}>{template.label}</option>)}</select>
            {renewalFlyer && !flyer && <img src={RENEWAL_FLYER.url} alt="Flyer Joug joint au message" className="max-w-xs rounded-lg" />}
            <AdminFlyer file={flyer} onChange={setFlyer} />
            <Input value={messageTitle} onChange={event => setMessageTitle(event.target.value)} maxLength={180} placeholder='Titre de la notification' aria-label='Titre du message interne' />
            <textarea value={messageBody} onChange={event => setMessageBody(event.target.value)} maxLength={2000} rows={4} placeholder='Message affiché dans la messagerie du membre' aria-label='Texte du message interne' className='w-full rounded-md border border-input bg-background px-3 py-2 text-sm' />
            <div className='flex items-center justify-between gap-3'><p className='text-xs text-muted-foreground'>Le message arrive dans la messagerie du site avec une notification. Aucun e-mail n’est envoyé.</p><Button size='sm' onClick={sendMessage} disabled={busy || messageTitle.trim().length < 3 || messageBody.trim().length < 8}>Envoyer à {selected.size} membre(s)</Button></div>
          </div> : null}
          {panel === 'email' && emailPreview ? <div className='mt-4 space-y-2 text-sm'>
            <p><strong>{emailPreview.eligible}</strong> destinataire(s) autorisé(s) sur {emailPreview.total} sélectionné(s). Une campagne ne part qu’aux membres ayant donné leur accord.</p>
            <ul className='list-disc pl-5 text-muted-foreground'>{Object.entries(emailPreview.reasons).map(([reason, count]) => <li key={reason}>{count} — {EMAIL_REASON_LABELS[reason] || reason}</li>)}</ul>
            <label className='block'>Modèle de l’e-mail
              <select value={emailModel} onChange={event => setEmailModel(event.target.value)} className='block w-full rounded-md border border-input bg-background p-2'>
                <option value=''>Brouillon sans modèle</option>
                {ANIMATION_TEMPLATES.filter(item => item.channels.includes('email')).map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </label>
            <Button size='sm' variant='outline' onClick={createEmailDraft} disabled={busy || emailPreview.eligible === 0}>Créer un brouillon de campagne</Button>
          </div> : null}
          {feedback ? <p role='status' className={`mt-3 text-sm ${feedback.tone === 'ok' ? 'text-emerald-500' : 'text-red-500'}`}>{feedback.text}</p> : null}
        </div>
        <p aria-live='polite' className='text-sm text-muted-foreground'>{members.length.toLocaleString('fr-FR')} compte(s) correspondant aux filtres</p>
        <div className='overflow-x-auto rounded-lg border border-border/70'>
          <table className='w-full min-w-[1180px] text-sm'>
            <thead className='bg-muted/50 text-left text-xs text-muted-foreground'><tr><th className='w-10 px-3 py-3'><span className='sr-only'>Sélection</span></th><th className='px-4 py-3'>Membre</th>{sortHeader('activeDays', 'Jours actifs')}{sortHeader('successfulLogins', 'Connexions')}{sortHeader('messagesSent', 'Envoyés')}{sortHeader('messagesReceived', 'Reçus')}{sortHeader('deliveredMessages', 'Livrés')}{sortHeader('readMessages', 'Lus / non lus')}{sortHeader('repliedConversations', 'Réponses 1:1')}<th className='px-3 py-3'>Actualités</th><th className='px-3 py-3'>Alertes e-mail</th>{sortHeader('lastSeenAt', 'Dernière activité', 'left')}</tr></thead>
            <tbody className='divide-y divide-border/60'>{visibleMembers.map(member => <tr key={member.userId} className={selected.has(member.userId) ? 'bg-primary/10' : 'hover:bg-muted/30'}>
              <td className='px-3 py-3'><input type='checkbox' className='h-4 w-4' checked={selected.has(member.userId)} onChange={() => toggleMember(member.userId)} aria-label={`Sélectionner ${member.name ? displayMemberName(member.name) : member.email}`} /></td>
              <td className='px-4 py-3'><div className='font-medium'>{member.name ? displayMemberName(member.name) : member.email}</div><div className='text-xs text-muted-foreground'>{member.name ? member.email : ''}</div><div className='text-xs text-muted-foreground'>{{ woman: 'Femme', man: 'Homme', couple: 'Couple', other: 'Profil non précisé' }[member.profileCategory]} · {member.hasPhoto ? 'avec photo' : 'sans photo'}{member.reachable ? '' : ' · compte inactif'}</div><Link href={`/admin/users?member=${member.userId}`} className='text-xs text-primary hover:underline'>Voir le portrait</Link></td>
              <td className='px-3 py-3 text-right font-medium'>{member.activeDays}</td><td className='px-3 py-3 text-right'>{data.authAuditAvailable ? member.successfulLogins : '—'}</td><td className='px-3 py-3 text-right'>{data.messageReceiptsAvailable ? member.messagesSent : '—'}</td><td className='px-3 py-3 text-right'>{data.messageReceiptsAvailable ? member.messagesReceived : 'Indisponible'}</td><td className='px-3 py-3 text-right'>{data.messageReceiptsAvailable ? member.deliveredMessages : 'Indisponible'}</td><td className='px-3 py-3 text-right'>{data.messageReceiptsAvailable ? `${member.readMessages} / ${member.unreadMessages}` : 'Indisponible'}</td><td className='px-3 py-3 text-right'>{data.messageReceiptsAvailable ? member.repliedConversations : 'Indisponible'}</td><td className='px-3 py-3'>{member.emailNewsOptIn === null ? 'Indisponible' : member.emailNewsOptIn ? 'Oui' : 'Non'}</td>
              <td className='px-3 py-3'>{member.emailActivityCategories ? ([
                member.emailActivityCategories.messages && 'Messages',
                member.emailActivityCategories.matches && 'Matchs',
                member.emailActivityCategories.events && 'Événements'
              ].filter(Boolean).join(', ') || 'Aucune') : 'Indisponible'}</td>
              <td className='px-4 py-3'>{member.online ? <Badge>En ligne</Badge> : member.lastSeenAt ? <span className='whitespace-nowrap text-xs'>{new Date(member.lastSeenAt).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span> : <Badge variant='secondary'>Jamais vue</Badge>}</td>
            </tr>)}</tbody>
          </table>
          {members.length === 0 ? <div className='p-5 text-sm text-muted-foreground'>Aucun membre ne correspond à cette recherche.</div> : null}
        </div>
        {members.length > pageSize ? <div className='flex items-center justify-between gap-3 text-sm'><span className='text-muted-foreground'>{members.length.toLocaleString('fr-FR')} membres · page {currentPage + 1} / {pageCount}</span><div className='flex gap-2'><Button size='sm' variant='outline' disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Précédent</Button><Button size='sm' variant='outline' disabled={currentPage >= pageCount - 1} onClick={() => setPage(currentPage + 1)}>Suivant</Button></div></div> : null}
        <p className='flex items-center gap-2 text-xs text-muted-foreground'><Clock3 className='h-3.5 w-3.5' />Période glissante de {data.periodDays} jours, arrêtée à {new Date(data.periodEnd).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })}. <MailCheck className='ml-2 h-3.5 w-3.5' />Aucun texte, pièce jointe ou contenu de message n’est récupéré.</p>
      </>}
    </CardContent>
  </Card>
}
