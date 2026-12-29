'use client'

import { VerifiedProfileBadge } from '@/components/verified-profile-badge'
import { PresenceDot } from '@/components/presence-dot'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  ArrowUpRight,
  CalendarHeart,
  ChevronDown,
  Radio,
  Video,
  Search
} from 'lucide-react'
import { AdvancedFilters, defaultFilters, FilterOptions } from '@/components/advanced-filters'
import { CommunityWall } from '@/components/community-wall'
import { CommunityFeedbackWidget } from '@/components/community-feedback-widget'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { MemberReferralLink } from '@/components/member-referral-link'
import { LhrV2Shell } from '@/components/lhr-v2-shell'
import { CIRCLE_EVENT_PHOTOS } from '@/lib/event-presentation'
import { CircleAgendaWeek } from '@/components/circle-agenda-week'
import { CircleActivityCards } from '@/components/circle-activity-cards'
import { ProfileVisitors } from '@/components/profile-visitors'
import type { ConversationSummary } from '@/lib/member-relationship-service'
import MainLayout from '@/components/layout/main-layout'
import { useAuth } from '@/contexts/auth-context'
import { useNotifications } from '@/contexts/notification-context'
import { getOnlineCommunityMembers, recordProfileImpressions, searchCommunityMembers } from '@/actions/user-actions'
import { getCommunityHome } from '@/actions/community-home'
import { PRESENCE_HEARTBEAT_MS } from '@/lib/presence-config'
import { defaultMemberImage } from '@/lib/default-member-image'
import { displayMemberName } from '@/lib/display-member-name'
import {
  discoverySnapshotKey,
  orderProfilesFromSnapshot
} from '@/lib/discovery-session-state'

const DESKTOP_PROFILE_BATCH_SIZE = 18
const MIN_PROFILE_COLUMNS = 3
const MAX_PROFILE_COLUMNS = 9

type DiscoverProfile = {
  id: string
  name: string
  age?: number
  location?: string
  image?: string
  avatar?: string | null
  profile_status?: string | null
  bio?: string
  interests?: string[]
  popularity?: number
  matchScore?: number | null
  matchingEligible?: boolean
  online?: boolean
  photo_verified?: boolean
  is_current_user?: boolean
  created_at?: string | Date | null
  status?: string | null
  gender?: string | null
  preferences?: {
    status?: string | null
    gender?: string | null
  } | null
}

type MatchRow = {
  id: string
  user_id_1: string
  user_id_2: string
  user1_photo_verified?: boolean
  user2_photo_verified?: boolean
  user1_name: string
  user1_avatar: string | null
  user1_gender?: string | null
  user1_profile_status?: string | null
  user1_online?: boolean
  user2_name: string
  user2_avatar: string | null
  user2_gender?: string | null
  user2_profile_status?: string | null
  user2_online?: boolean
  match_score?: number | string | null
}

type EventRow = {
  id: string
  title: string
  event_date: string
  event_time?: string
  location: string
  image?: string | null
  category?: string | null
  participant_count?: number | string
}

type CommunityMemberStats = {
  totalMembers: number
}

function isDiscoverStatus(value: string | null): value is FilterOptions['status'] {
  return value === 'all' || value === 'single' || value === 'couple' || value === 'trans'
}

function isDiscoverOrientation(value: string | null): value is FilterOptions['orientation'] {
  return value === 'all' || value === 'hetero' || value === 'homo' || value === 'bi'
}

function isDiscoverCurtainPreference(value: string | null): value is FilterOptions['curtainPreference'] {
  return value === 'all' || value === 'open' || value === 'closed'
}

function discoverFiltersFromSearchParams(searchParams: URLSearchParams): FilterOptions {
  const ageMin = Number(searchParams.get('ageMin') || defaultFilters.ageRange[0])
  const ageMax = Number(searchParams.get('ageMax') || defaultFilters.ageRange[1])
  const distance = Number(searchParams.get('distance') || defaultFilters.distance)
  const status = searchParams.get('status')
  const orientation = searchParams.get('orientation')
  const curtainPreference = searchParams.get('curtainPreference')
  const meetingTypes = new Set((searchParams.get('meetingTypes') || '').split(',').filter(Boolean))

  return {
    ageRange: [
      Number.isFinite(ageMin) ? Math.max(18, Math.min(80, Math.floor(ageMin))) : defaultFilters.ageRange[0],
      Number.isFinite(ageMax) ? Math.max(18, Math.min(80, Math.floor(ageMax))) : defaultFilters.ageRange[1]
    ],
    distance: Number.isFinite(distance) ? Math.max(5, Math.min(100, Math.floor(distance))) : defaultFilters.distance,
    onlineOnly: searchParams.get('onlineOnly') === 'true',
    status: isDiscoverStatus(status) ? status : defaultFilters.status,
    orientation: isDiscoverOrientation(orientation) ? orientation : defaultFilters.orientation,
    meetingTypes: {
      friendly: meetingTypes.has('friendly'),
      romantic: meetingTypes.has('romantic'),
      playful: meetingTypes.has('playful'),
      openCurtains: meetingTypes.has('openCurtains'),
      libertine: meetingTypes.has('libertine')
    },
    curtainPreference: isDiscoverCurtainPreference(curtainPreference)
      ? curtainPreference
      : defaultFilters.curtainPreference
  }
}

function discoverBatchFromSearchParams(searchParams: URLSearchParams) {
  const batch = Number(searchParams.get('batch') || 0)
  return Number.isFinite(batch) ? Math.max(0, Math.floor(batch)) : 0
}

function discoverSearchFromSearchParams(searchParams: URLSearchParams) {
  return searchParams.get('q') || ''
}

function discoverVisitSeedFromSearchParams(searchParams: URLSearchParams) {
  const value = searchParams.get('visit') || ''
  return /^[a-zA-Z0-9-]{8,128}$/.test(value) ? value : ''
}

function writeDiscoverUrlState(
  router: ReturnType<typeof useRouter>,
  filters: FilterOptions,
  search: string,
  batch: number,
  visitSeed: string
) {
  const params = new URLSearchParams()
  const activeMeetingTypes = Object.entries(filters.meetingTypes)
    .filter(([, active]) => active)
    .map(([key]) => key)
  const trimmedSearch = search.trim()

  if (visitSeed) params.set('visit', visitSeed)
  if (trimmedSearch) params.set('q', trimmedSearch)
  if (batch > 0) params.set('batch', String(batch))
  if (filters.onlineOnly) params.set('onlineOnly', 'true')
  if (filters.status !== defaultFilters.status) params.set('status', filters.status)
  if (filters.orientation !== defaultFilters.orientation) params.set('orientation', filters.orientation)
  if (filters.curtainPreference !== defaultFilters.curtainPreference) params.set('curtainPreference', filters.curtainPreference)
  if (filters.ageRange[0] !== defaultFilters.ageRange[0]) params.set('ageMin', String(filters.ageRange[0]))
  if (filters.ageRange[1] !== defaultFilters.ageRange[1]) params.set('ageMax', String(filters.ageRange[1]))
  if (filters.distance !== defaultFilters.distance) params.set('distance', String(filters.distance))
  if (activeMeetingTypes.length > 0) params.set('meetingTypes', activeMeetingTypes.join(','))

  const query = params.toString()
  const path = query ? `/discover?${query}` : '/discover'
  router.replace(path + window.location.hash, { scroll: false })
}

function profileImage (profile?: DiscoverProfile) {
  return defaultMemberImage(profile || {})
}

function mediaImage (src: string, alt: string, className = 'h-full w-full object-cover') {
  if (src.startsWith('http')) {
    return <img src={src} alt={alt} className={className} />
  }
  return <Image src={src} alt={alt} fill className='object-cover' sizes='160px' />
}

function eventDateLabel (value?: string) {
  if (!value) return 'Prochainement'
  return new Date(value).toLocaleDateString('fr-FR', {
    weekday: 'short',
    day: '2-digit',
    month: 'short'
  })
}

function formatCount (value: number) {
  return new Intl.NumberFormat('fr-FR').format(value)
}

function OnlinePresenceCard ({
  members,
  totalMembers,
  loading,
  error,
  compact = false
}: {
  members: DiscoverProfile[]
  totalMembers: number
  loading: boolean
  error: string | null
  compact?: boolean
}) {
  const titleId = compact ? 'mobile-online-members-title' : 'online-members-title'

  return (
    <section
      aria-labelledby={titleId}
      data-presence-card={compact ? 'mobile' : 'desktop'}
      className={compact
        ? 'order-first mx-3 mt-3 min-w-0 rounded-xl border border-white/[0.07] bg-[#0d0e11] p-3 text-[#f1eee8] xl:hidden'
        : 'hidden rounded-xl border border-white/[0.07] bg-[#0d0e11] p-4 xl:block'}
    >
      <div className='flex items-center justify-between gap-2'>
        <h2 id={titleId} className='font-black'>
          Présence en direct
        </h2>
        {compact ? (
          <Link href='/members?onlineOnly=true' className='text-sm font-bold text-[#d6bc87]'>Voir tout</Link>
        ) : (
          <Link href='/members' className='text-sm font-bold text-[#f1eee8] hover:text-[#d6bc87]'>Voir</Link>
        )}
      </div>
      {!compact && (
        <dl className='my-3 flex items-baseline justify-between gap-2 rounded-lg bg-[#191b20] px-3 py-2'>
          <dt className='text-sm text-[#c4beb3]'>Membres du cercle</dt>
          <dd className='text-xl font-semibold text-[#d6bc87]'>{loading || error ? '…' : formatCount(totalMembers)}</dd>
        </dl>
      )}
      {members.length > 0 ? (
        <ul aria-label='Membres actuellement en ligne' className={compact ? 'mt-2 grid max-w-sm grid-cols-5 gap-1' : 'mt-3 space-y-2'}>
          {members.slice(0, 5).map((member) => (
            <li key={member.id} className='min-w-0'>
              <Link
                href={compact && member.is_current_user ? '/profile' : `/profile/${member.id}`}
                className={compact
                  ? 'flex min-w-0 flex-col items-center gap-1 rounded-lg py-1 hover:bg-[#191b20]'
                  : 'flex items-center gap-2 rounded-xl bg-[#121318] p-2 hover:bg-[#0d0e11]'}
              >
                <div className={compact ? 'relative size-11 shrink-0' : 'relative size-9 shrink-0'}>
                  <div className='relative h-full w-full overflow-hidden rounded-full'>
                    {mediaImage(profileImage(member), '')}
                  </div>
                  <PresenceDot className='bottom-0 right-0' />
                </div>
                <span title={displayMemberName(member.name)} className={compact ? 'w-full truncate text-center text-xs font-bold' : 'truncate text-sm font-bold'}>
                  <VerifiedProfileBadge verified={member.photo_verified} />{compact && member.is_current_user ? 'Vous' : displayMemberName(member.name)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className='mt-3 text-sm text-[#aaa69e]'>
          {loading ? 'Chargement de la présence…' : error ? 'Présence temporairement indisponible.' : 'Aucun membre en ligne pour le moment.'}
        </p>
      )}
      <Link href='/chatroulette' className='mt-3 flex min-h-11 items-center gap-2 rounded-xl border border-[#d6bc87]/25 bg-[#d6bc87]/5 px-3 text-sm font-bold text-[#d6bc87] hover:bg-[#d6bc87]/10'>
        <Video aria-hidden className='size-4' /> Chatroulette <ArrowUpRight aria-hidden className='ml-auto size-4' />
      </Link>
      <Link href='/lives' className='mt-3 flex min-h-11 items-center gap-2 rounded-xl border border-[#d6bc87]/25 bg-[#d6bc87]/5 px-3 text-sm font-bold text-[#d6bc87] hover:bg-[#d6bc87]/10'>
        <Radio aria-hidden className='size-4' /> Chaîne Joug <ArrowUpRight aria-hidden className='ml-auto size-4' />
      </Link>
    </section>
  )
}

export default function DiscoverPage () {
  const { user, isLoading } = useAuth()
  const { counts } = useNotifications()
  const router = useRouter()
  const searchParams = useSearchParams()
  // Calculer la visite dès le premier rendu. Le chargement de la présence
  // ne doit pas dépendre d’une seconde navigation vers la même page.
  const [newVisit] = useState(() => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`)
  const initialSearchParams = new URLSearchParams(searchParams.toString())
  const missingVisit = !discoverVisitSeedFromSearchParams(initialSearchParams)
  if (missingVisit) initialSearchParams.set('visit', newVisit)
  const searchParamString = initialSearchParams.toString()

  useEffect(() => {
    if (missingVisit) window.history.replaceState(null, '', `/discover?${searchParamString}${window.location.hash}`)
  }, [missingVisit, searchParamString])
  const [filters, setFilters] = useState<FilterOptions>(() => discoverFiltersFromSearchParams(initialSearchParams))
  const [profiles, setProfiles] = useState<DiscoverProfile[]>([])
  const [onlineMembers, setOnlineMembers] = useState<DiscoverProfile[]>([])
  const [desktopSidebar, setDesktopSidebar] = useState(false)
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1280px)')
    const syncSidebar = () => setDesktopSidebar(desktop.matches)
    syncSidebar()
    desktop.addEventListener('change', syncSidebar)
    return () => desktop.removeEventListener('change', syncSidebar)
  }, [])

  const [threads, setThreads] = useState<ConversationSummary[] | null>(null)
  const [matches, setMatches] = useState<MatchRow[]>([])
  const [events, setEvents] = useState<EventRow[]>([])
  const [memberStats, setMemberStats] = useState<CommunityMemberStats>({
    totalMembers: 0
  })
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState(() => discoverSearchFromSearchParams(initialSearchParams))
  // Results of the last finished search, over every visible member (not only the compatible ones).
  const [searchResults, setSearchResults] = useState<{ query: string; members: DiscoverProfile[]; total: number } | null>(null)
  const [searchFailed, setSearchFailed] = useState(false)
  const [profileBatch, setProfileBatch] = useState(() => discoverBatchFromSearchParams(initialSearchParams))
  const [visitSeed, setVisitSeed] = useState(() => discoverVisitSeedFromSearchParams(initialSearchParams))
  const [profileColumnCount, setProfileColumnCount] = useState(MIN_PROFILE_COLUMNS)
  const [preparingProfiles, setPreparingProfiles] = useState(false)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const feedbackKind = searchParams.get('feedback') === 'bug' ? 'bug' : 'suggestion'
  const feedbackOrigin = searchParams.get('from') || '/discover'
  const [error, setError] = useState<string | null>(null)
  const communityRequest = useRef(0)
  const localBatchNavigationRef = useRef<number | null>(null)
  const profileGridRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (feedbackKind === 'bug') setFeedbackOpen(true)
  }, [feedbackKind])

  const saveProfileOrder = (
    profilesToSave: DiscoverProfile[],
    currentFilters: FilterOptions,
    currentSearch: string,
    batch: number,
    currentVisitSeed: string
  ) => {
    const key = discoverySnapshotKey(
      String(user?.id || ''),
      currentFilters,
      currentSearch,
      batch,
      currentVisitSeed
    )
    try {
      window.sessionStorage.setItem(
        key,
        JSON.stringify(profilesToSave.map(profile => profile.id))
      )
    } catch {
      // Session storage is optional; discovery still works when it is unavailable.
    }
  }

  const restoreProfileOrder = (
    resultProfiles: DiscoverProfile[],
    currentFilters: FilterOptions,
    currentSearch: string,
    batch: number,
    currentVisitSeed: string
  ) => {
    const key = discoverySnapshotKey(
      String(user?.id || ''),
      currentFilters,
      currentSearch,
      batch,
      currentVisitSeed
    )
    try {
      const storedIds = JSON.parse(window.sessionStorage.getItem(key) || '[]')
      const orderedProfiles = Array.isArray(storedIds)
        ? orderProfilesFromSnapshot(resultProfiles, storedIds)
        : resultProfiles
      saveProfileOrder(orderedProfiles, currentFilters, currentSearch, batch, currentVisitSeed)
      return orderedProfiles
    } catch {
      return resultProfiles
    }
  }

  const fetchCommunity = useCallback(
    async (currentFilters?: FilterOptions, batch = 0, currentSearch = '', currentVisitSeed = visitSeed) => {
      if (!user?.id) return

      const request = ++communityRequest.current
      setLoading(true)
      setError(null)
      try {
        const resolvedFilters = currentFilters || filters
        const [profileResult, onlineResult, matchResult, eventResult, statsResult, threadResult] = await getCommunityHome(resolvedFilters, 0, currentVisitSeed)
        if (request !== communityRequest.current) return

        const restoredProfiles = restoreProfileOrder(
          profileResult.profiles || [],
          resolvedFilters,
          currentSearch,
          0,
          currentVisitSeed
        )
        setProfiles(restoredProfiles)
        setOnlineMembers((onlineResult || []) as DiscoverProfile[])
        setMatches((matchResult || []) as MatchRow[])
        setEvents((eventResult || []) as EventRow[])
        setMemberStats(statsResult)
        setThreads(threadResult ?? null)
      } catch (error) {
        if (request !== communityRequest.current) return
        console.error('Error fetching community home:', error)
        setError('Impossible de charger la communauté pour le moment.')
      } finally {
        if (request === communityRequest.current) {
          setLoading(false)
          setPreparingProfiles(false)
        }
      }
    },
    [user?.id, filters, visitSeed]
  )

  // Typing a search rewrites ?q= in the address: that alone must not reload the whole page.
  const communityKey = useMemo(() => {
    const params = new URLSearchParams(searchParamString)
    params.delete('q')
    return params.toString()
  }, [searchParamString])

  useEffect(() => {
    if (isLoading) return
    if (!user) {
      router.push('/login')
      return
    }
    const restoredSearchParams = new URLSearchParams(searchParamString)
    const restoredFilters = discoverFiltersFromSearchParams(restoredSearchParams)
    const restoredSearch = discoverSearchFromSearchParams(restoredSearchParams)
    const restoredBatch = discoverBatchFromSearchParams(restoredSearchParams)
    const restoredVisitSeed = discoverVisitSeedFromSearchParams(restoredSearchParams)
    if (localBatchNavigationRef.current === restoredBatch) {
      localBatchNavigationRef.current = null
      setProfileBatch(restoredBatch)
      setPreparingProfiles(false)
      return
    }
    localBatchNavigationRef.current = null
    setFilters(restoredFilters)
    setSearchQuery(restoredSearch)
    setProfileBatch(restoredBatch)
    setVisitSeed(restoredVisitSeed)
    void fetchCommunity(restoredFilters, 0, restoredSearch, restoredVisitSeed)
    return () => { communityRequest.current += 1 }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, isLoading, router, communityKey])

  useEffect(() => {
    if (!user?.id) return

    const refreshOnlineMembers = async () => {
      const result = await getOnlineCommunityMembers()
      setOnlineMembers((result || []) as DiscoverProfile[])
    }

    const interval = window.setInterval(refreshOnlineMembers, PRESENCE_HEARTBEAT_MS)
    return () => window.clearInterval(interval)
  }, [user?.id])

  useEffect(() => {
    const grid = profileGridRef.current
    if (!grid) return

    const updateColumnCount = () => {
      const availableWidth = grid.clientWidth
      const nextColumnCount = Math.max(
        MIN_PROFILE_COLUMNS,
        Math.min(MAX_PROFILE_COLUMNS, Math.floor((availableWidth + 8) / 110))
      )
      setProfileColumnCount(nextColumnCount)
    }

    const observer = new ResizeObserver(updateColumnCount)
    observer.observe(grid)
    updateColumnCount()
    return () => observer.disconnect()
  }, [isLoading, user?.onboardingCompleted])

  useEffect(() => {
    if (window.location.hash === '#boite-a-idees') setFeedbackOpen(true)
  }, [])

  const handleFilterChange = (newFilters: FilterOptions) => {
    setFilters(newFilters)
    setProfileBatch(0)
    writeDiscoverUrlState(router, newFilters, searchQuery, 0, visitSeed)
  }

  const showAnotherBatch = () => {
    if (
      !user?.id ||
      preparingProfiles ||
      localBatchNavigationRef.current !== null ||
      filteredProfiles.length <= visibleProfileCount
    ) return

    const nextBatch = profileBatch + 1
    setPreparingProfiles(true)
    setError(null)
    try {
      localBatchNavigationRef.current = nextBatch
      setProfileBatch(nextBatch)
      writeDiscoverUrlState(router, filters, searchQuery, nextBatch, visitSeed)
    } catch (error) {
      console.error('Error loading another profile batch:', error)
      setError("Impossible de charger d'autres profils pour le moment.")
      localBatchNavigationRef.current = null
    } finally {
      setPreparingProfiles(false)
    }
  }

  const handleSearchChange = (value: string) => {
    setSearchQuery(value)
  }

  const compatibleProfiles = useMemo(() => (
    profiles
      .filter(profile => profile.matchingEligible !== false && Number(profile.matchScore) > 0)
      .sort((left, right) => {
        // Modern JavaScript sorting is stable, preserving the server's photo/favorite
        // priority for profiles with the same calculated compatibility.
        return Number(right.matchScore) - Number(left.matchScore)
      })
  ), [profiles])

  const trimmedSearch = searchQuery.trim()
  const isSearching = trimmedSearch.length >= 2
  const searchPending = isSearching && !searchFailed && searchResults?.query !== trimmedSearch

  useEffect(() => {
    if (!user?.id) return
    let cancelled = false
    setSearchFailed(false)
    if (!isSearching) setSearchResults(null)
    const timer = window.setTimeout(async () => {
      // The address keeps the text (back button, reload) without starting a navigation.
      const url = new URL(window.location.href)
      if (trimmedSearch !== discoverSearchFromSearchParams(url.searchParams)) {
        if (trimmedSearch) url.searchParams.set('q', trimmedSearch)
        else url.searchParams.delete('q')
        window.history.replaceState(null, '', url)
      }
      if (!isSearching) return
      try {
        const result = await searchCommunityMembers({ search: trimmedSearch, pageSize: 24 })
        if (!cancelled) setSearchResults({ query: trimmedSearch, members: result.members as DiscoverProfile[], total: result.totalCount })
      } catch {
        if (!cancelled) setSearchFailed(true)
      }
    }, 350)
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [isSearching, trimmedSearch, user?.id])

  const filteredProfiles = useMemo(() => {
    if (!isSearching || !searchResults) return compatibleProfiles
    const compatible = new Map(compatibleProfiles.map(profile => [profile.id, profile]))
    return searchResults.members.map(member => compatible.get(member.id) || member)
  }, [compatibleProfiles, isSearching, searchResults])
  const showingSearch = isSearching && Boolean(searchResults)

  const profileBatchSize = Math.min(DESKTOP_PROFILE_BATCH_SIZE, profileColumnCount * 2)
  const visibleProfileCount = (profileBatch + 1) * profileBatchSize
  const newProfiles = showingSearch ? filteredProfiles : filteredProfiles.slice(0, visibleProfileCount)
  const hasMoreProfiles = !showingSearch && filteredProfiles.length > newProfiles.length
  const upcomingEvents = events.slice(0, 3)
  const totalMembersLabel = memberStats.totalMembers > 0 ? formatCount(memberStats.totalMembers) : '...'
  const newProfilesSummary = showingSearch
    ? `${formatCount(searchResults!.total)} ${searchResults!.total === 1 ? 'membre trouvé' : 'membres trouvés'} dans tout le cercle.`
    : memberStats.totalMembers > 0
    ? `${newProfiles.length} profils compatibles affichés parmi ${totalMembersLabel} membres.`
    : `${newProfiles.length} profils compatibles affichés.`

  useEffect(() => {
    if (!user?.id || loading || showingSearch) return
    const currentBatch = filteredProfiles.slice(
      profileBatch * profileBatchSize,
      visibleProfileCount
    )
    if (currentBatch.length === 0) return

    void recordProfileImpressions(
      user.id,
      currentBatch.map(profile => profile.id),
      profileBatch
    )
  }, [filteredProfiles, loading, profileBatch, profileBatchSize, showingSearch, user?.id, visibleProfileCount])
  if (isLoading) {
    return (
      <MainLayout user={user}>
        <LhrV2Shell title='Communauté' subtitle='Chargement de votre espace rencontre.' user={user}>
          <div className='rounded-2xl border border-[#494136] bg-[#0d0e11] p-8 text-[#aaa69e]'>
            Chargement...
          </div>
        </LhrV2Shell>
      </MainLayout>
    )
  }

  if (!user?.onboardingCompleted) {
    return (
      <MainLayout user={user}>
        <LhrV2Shell title='Complétez votre profil' subtitle='Votre profil doit être prêt avant d’entrer dans la communauté.' user={user}>
          <div className='max-w-xl rounded-2xl border border-[#494136] bg-[#0d0e11] p-6 text-[#f1eee8]'>
            <p className='text-[#aaa69e]'>
              Quelques informations sont nécessaires pour proposer des rencontres compatibles.
            </p>
            <Button onClick={() => router.push('/onboarding')} className='mt-5 bg-graphite text-white hover:bg-graphite-hover'>
              Compléter mon profil
            </Button>
          </div>
        </LhrV2Shell>
      </MainLayout>
    )
  }

  const activityCards = (
    <CircleActivityCards
      threads={threads}
      loading={loading}
      unread={counts.messages}
      matches={matches.slice(0, 3).map(match => {
        const first = match.user_id_1 !== user.id
        return {
          id: first ? match.user_id_1 : match.user_id_2,
          name: (first ? match.user1_name : match.user2_name) || 'Membre',
          verified: first ? match.user1_photo_verified : match.user2_photo_verified,
          avatar: first ? match.user1_avatar : match.user2_avatar,
          gender: first ? match.user1_gender : match.user2_gender,
          profileStatus: first ? match.user1_profile_status : match.user2_profile_status
        }
      })}
    />
  )

  return (
    <MainLayout user={user}>
      <OnlinePresenceCard members={onlineMembers} totalMembers={memberStats.totalMembers} loading={loading} error={error} compact />
      <div data-discover-feed className='mx-auto min-h-screen w-full max-w-[1540px] bg-[#121318] px-3 pb-8 pt-3 text-[#f1eee8] sm:px-5 lg:px-7'>
          <h1 className='sr-only'>Mon cercle</h1>
          <div className='mb-3 flex gap-4 text-sm text-[#d6bc87] xl:hidden'>
            <Link href='#agenda-du-cercle'>Agenda ↓</Link>
            <Link href='/boite-a-idees'>Boîte à idées</Link>
          </div>
          <div className='grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(17rem,30%)]'>
            <div className='min-w-0 space-y-5'>
              <section aria-label='Mur de la communauté' className='min-w-0'>
                <CommunityWall currentUserId={user.id} currentUserName={user.name} currentUserAvatar={user.avatar} currentUserGender={user.gender} currentUserProfileStatus={user.profile_status} betweenComposerAndFeed={
                  desktopSidebar ? null : activityCards
                } />
              </section>

              <section id='new-profiles' className='scroll-mt-24'>
                <div className='mb-3 flex flex-wrap items-start justify-between gap-3'>
                  <div>
                    <p className='text-xs font-bold uppercase tracking-[0.16em] text-[#f1eee8]'>Découvrir</p>
                    <h2 className='mt-1 text-lg font-black'>{showingSearch ? 'Résultats de votre recherche' : 'Profils compatibles'}</h2>
                    <p className='mt-1 text-sm leading-5 text-[#aaa69e]'>{newProfilesSummary}</p>
                  </div>
                  <div className='flex items-center gap-2'>
                    <AdvancedFilters value={filters} onFilterChange={handleFilterChange} />
                    <Button
                      type='button'
                      size='sm'
                      variant='outline'
                      aria-label='Voir plus de profils compatibles'
                      onClick={showAnotherBatch}
                      disabled={loading || preparingProfiles || !hasMoreProfiles}
                      className='border-white/[0.07] bg-[#0d0e11] text-[#f1eee8] hover:bg-[#0d0e11]'
                    >
                      {preparingProfiles ? 'Chargement...' : 'Voir plus'}
                    </Button>
                  </div>
                </div>
                <div className='relative mb-3'>
                  <Search className='absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#aaa69e]' />
                  <Input
                    type='text'
                    placeholder='Rechercher un pseudo ou une ville…'
                    aria-label='Rechercher un membre par pseudo ou par ville'
                    value={searchQuery}
                    onChange={(event) => handleSearchChange(event.target.value)}
                    className='h-12 rounded-xl border-white/[0.07] bg-[#0d0e11] pl-11 text-[#f1eee8] placeholder:text-[#aaa69e] focus:border-[#d6bc87]'
                  />
                </div>
                {error && (
                  <div className='rounded-xl border border-red-400/40 bg-red-950/40 p-4 text-sm text-red-100'>
                    {error}
                  </div>
                )}
                <div className='mb-3 flex flex-wrap items-center justify-between gap-2 text-sm'>
                  <span className='text-[#aaa69e]'>{searchFailed ? 'La recherche n’a pas abouti. Modifiez le texte pour réessayer.' : searchPending ? 'Recherche…' : showingSearch ? `${newProfiles.length} affiché${newProfiles.length > 1 ? 's' : ''}` : loading ? 'Actualisation...' : `${newProfiles.length} compatibles affichés`}</span>
                  <Link
                    href={showingSearch ? `/members?search=${encodeURIComponent(trimmedSearch)}` : '/members'}
                    className='inline-flex items-center gap-1 font-bold text-[#f1eee8] hover:text-[#d6bc87]'
                  >
                    {showingSearch && searchResults!.total > newProfiles.length ? `Voir les ${formatCount(searchResults!.total)} résultats` : 'Recherche détaillée'} <ArrowUpRight className='h-4 w-4' />
                  </Link>
                </div>
                <div
                  ref={profileGridRef}
                  className='grid gap-2'
                  style={{ gridTemplateColumns: `repeat(${profileColumnCount}, minmax(0, 1fr))` }}
                >
                  {newProfiles.map((profile) => (
                    <Link
                      key={profile.id}
                      href={`/profile/${profile.id}`}
                      className='group flex min-w-0 flex-col items-center gap-2 overflow-hidden text-center rounded-xl border border-white/[0.07] bg-[#0d0e11] p-2 transition hover:border-[#d6bc87]'
                    >
                      <div className='relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-white/10'>
                        {mediaImage(profileImage(profile), profile.name)}
                        {profile.online && (
                          <PresenceDot className='right-1 top-1' />
                        )}
                      </div>
                      <div className='w-full min-w-0'>
                        <div className='truncate text-sm font-black'>
                          <VerifiedProfileBadge verified={profile.photo_verified} />{displayMemberName(profile.name)}
                          {profile.age ? `, ${profile.age}` : ''}
                        </div>
                        <div className='truncate text-xs text-[#aaa69e]'>
                          {profile.location || profile.bio || 'Voir le profil'}
                        </div>
                        {typeof profile.matchScore === 'number' && Number.isFinite(profile.matchScore) && (
                          <div title="Indice d’affinité calculé à partir des préférences renseignées" className='mt-0.5 text-xs text-[#d6bc87]'>{Math.round(profile.matchScore)} % compatible</div>
                        )}
                      </div>
                    </Link>
                  ))}
                </div>
                {showingSearch && newProfiles.length === 0 && (
                  <p className='mt-3 rounded-xl border border-white/[0.07] bg-[#0d0e11] p-4 text-sm text-[#aaa69e]'>Aucun membre ne correspond à « {searchResults!.query} ». Vérifiez l’orthographe du pseudo ou de la ville.</p>
                )}
                {!loading && !showingSearch && newProfiles.length === 0 && (
                  <div className='mt-3 rounded-xl border border-white/[0.07] bg-[#0d0e11] p-4 text-sm text-[#aaa69e]'>
                    Aucun profil compatible ne correspond à vos critères pour le moment. Ajustez vos préférences de matching pour élargir la sélection.
                    <Link href='/profile?tab=profile#matching-preferences' className='mt-2 block font-bold text-[#d6bc87] hover:text-[#f1eee8]'>
                      Ajuster mes préférences de matching
                    </Link>
                  </div>
                )}
              </section>

              <ProfileVisitors />
              <MemberReferralLink />
              <section id='boite-a-idees' className='scroll-mt-24 rounded-xl border border-white/[0.07] bg-[#0d0e11]'>
                <button
                  type='button'
                  onClick={() => setFeedbackOpen((open) => !open)}
                  aria-expanded={feedbackOpen}
                  className='flex w-full items-center justify-between gap-4 p-4 text-left'
                >
                  <span>
                    <span className='block font-black'>Une idée ou un problème à signaler ?</span>
                    <span className='mt-0.5 block text-sm text-[#aaa69e]'>
                      Votre retour aide à améliorer la communauté.
                    </span>
                  </span>
                  <ChevronDown
                    className={`h-5 w-5 shrink-0 text-[#f1eee8] transition ${feedbackOpen ? 'rotate-180' : ''}`}
                  />
                </button>
                {feedbackOpen && (
                  <div className='border-t border-white/[0.07] p-4'>
                    <CommunityFeedbackWidget initialKind={feedbackKind} originPage={feedbackOrigin} />
                  </div>
                )}
              </section>
            </div>

            <aside aria-label='Activité du cercle' className='min-w-0 space-y-5'>
              {desktopSidebar && activityCards}
              <div id='agenda-du-cercle' aria-label='Agenda et présence' className='min-w-0 scroll-mt-20 space-y-5'>
              <OnlinePresenceCard members={onlineMembers} totalMembers={memberStats.totalMembers} loading={loading} error={error} />
              <section aria-labelledby='next-event-title' className='rounded-xl border border-white/[0.07] bg-[#0d0e11] p-4'>
                <div className='flex items-center justify-between gap-2'>
                  <h2 id='next-event-title' className='flex items-center gap-2 font-black'>
                    <CalendarHeart className='h-4 w-4 text-[#d6bc87]' /> Agenda
                  </h2>
                  <Link href='/events' className='text-sm font-bold text-[#f1eee8] hover:text-[#d6bc87]'>
                    Tout voir
                  </Link>
                </div>
                <CircleAgendaWeek events={events} />
                {upcomingEvents.length > 0 ? (
                  <div className='mt-3 space-y-3'>
                    {upcomingEvents.map((event) => (
                      <Link
                        key={event.id}
                        href={`/events/${event.id}`}
                        className='flex items-center gap-2 rounded-xl bg-[#121318] p-3 hover:bg-[#0d0e11]'
                      >
                        <span className='relative size-12 shrink-0 overflow-hidden rounded-lg'>
                          {mediaImage(event.image || CIRCLE_EVENT_PHOTOS.gathering, '')}
                        </span>
                        <div className='min-w-0'>
                          <div className='text-sm font-bold'>{event.title}</div>
                          <p className='mt-1 text-xs text-[#aaa69e]'>
                            {eventDateLabel(event.event_date)}
                            {event.event_time ? ` · ${event.event_time.slice(0, 5)}` : ''} · {event.location}
                          </p>
                          {event.participant_count != null && (
                            <span className='mt-1 block text-xs text-[#d6bc87]'>
                              {Number(event.participant_count)} inscrit{Number(event.participant_count) > 1 ? 's' : ''} · Voir le rendez-vous →
                            </span>
                          )}
                        </div>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <div className='mt-3'>
                    <Link href='/events' className='relative block aspect-[2.6] overflow-hidden rounded-lg' aria-label='Découvrir les événements à venir'>
                      <Image src={CIRCLE_EVENT_PHOTOS.gathering} alt='' fill sizes='(min-width: 1280px) 300px, 100vw' className='object-cover object-[center_35%]' />
                      <span className='absolute inset-0 flex items-end bg-gradient-to-t from-black/85 via-transparent to-transparent p-3 text-sm font-semibold text-white'>Événements à venir →</span>
                    </Link>
                    <p className='mt-2 text-sm text-[#aaa69e]'>{loading ? 'Chargement de l’agenda…' : error ? 'Agenda temporairement indisponible.' : 'Aucune date annoncée pour le moment.'}</p>
                  </div>
                )}
                <Link
                  href='/lieux'
                  className='mt-3 inline-flex items-center gap-1 text-sm font-bold text-[#f1eee8] hover:text-[#d6bc87]'
                >
                  Guide des lieux <ArrowUpRight className='h-4 w-4' />
                </Link>
                <Link href='/events/new' className='mt-4 block rounded-lg border border-white/10 py-2 text-center text-sm font-semibold hover:bg-[#191b20]'>Proposer un événement</Link>
              </section>
              <Link href='/community-safety' className='block rounded-xl bg-[#0d0e11] p-4 text-sm text-[#f1eee8] hover:bg-[#191b20]'>Confidentialité et sécurité du cercle ↗</Link>
              </div>
            </aside>
          </div>
        </div>
    </MainLayout>
  )
}
