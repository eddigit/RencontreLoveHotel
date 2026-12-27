'use client'

import { VerifiedProfileBadge } from '@/components/verified-profile-badge'
import { PresenceDot } from '@/components/presence-dot'
import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { CalendarHeart, Check, Clock, Heart, MessageCircle, Search, Send, Sparkles, X } from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { LhrV2Shell } from '@/components/lhr-v2-shell'
import MainLayout from '@/components/layout/main-layout'
import { useAuth } from '@/contexts/auth-context'
import {
  declineMatchRequest,
  getMemberRelationships,
  removeMatch
} from '@/actions/user-actions'
import { useNotifications } from '@/contexts/notification-context'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { recoverFromStaleServerAction } from '@/lib/server-action-recovery'
import { defaultMemberImage } from '@/lib/default-member-image'
import { displayMemberName } from '@/lib/display-member-name'

type MatchProfile = {
  id: string
  conversationId?: string | null
  name: string
  age?: number
  location?: string
  image: string
  matchScore?: number | null
  online?: boolean
  verified?: boolean
}

type MatchesTab = 'active' | 'incoming' | 'outgoing'

function tabFromSearchParams(searchParams: URLSearchParams): MatchesTab {
  const tab = searchParams.get('tab')
  if (tab === 'incoming' || tab === 'outgoing') return tab
  return 'active'
}

function writeMatchesUrlState(router: ReturnType<typeof useRouter>, tab: MatchesTab) {
  const params = new URLSearchParams()
  if (tab !== 'active') params.set('tab', tab)
  const query = params.toString()
  router.replace(query ? `/matches?${query}` : '/matches', { scroll: false })
}

function toProfile (relationship: any): MatchProfile {
  return {
    id: relationship.other_user_id,
    conversationId: relationship.conversation_id,
    name: displayMemberName(relationship.other_user_name),
    age: relationship.other_user_age,
    location: relationship.other_user_location || 'Paris',
    image: defaultMemberImage({
      avatar: relationship.other_user_avatar,
      status: relationship.other_user_profile_status,
      gender: relationship.other_user_gender
    }),
    matchScore: relationship.match_score,
    verified: relationship.other_user_photo_verified,
    online: Boolean(relationship.other_user_online)
  }
}

function scoreLabel (score?: number | null) {
  if (typeof score !== 'number') return 'Compatibilité'
  return `${Math.round(score)}% compatible`
}

export default function MatchesPage () {
  const { user, isLoading: authLoading } = useAuth()
  const router = useRouter()
  const searchParams = useSearchParams()
  const searchParamString = searchParams.toString()
  const [activeTab, setActiveTab] = useState<MatchesTab>(() => tabFromSearchParams(new URLSearchParams(searchParamString)))
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [matches, setMatches] = useState<MatchProfile[]>([])
  const [incoming, setIncoming] = useState<MatchProfile[]>([])
  const [outgoing, setOutgoing] = useState<MatchProfile[]>([])
  const [acceptingId, setAcceptingId] = useState<string | null>(null)
  const errorRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [removing, setRemoving] = useState<MatchProfile | null>(null)
  const { markResourceAsRead } = useNotifications()

  useEffect(() => {
    if (!authLoading && !user?.id) {
      router.replace('/login')
      return
    }

    if (authLoading) return

    async function fetchMatches () {
      if (!user?.id) return
      setLoading(true)
      setError(null)
      try {
        const overview = await getMemberRelationships(user.id)
        setMatches(overview.accepted.map(toProfile))
        setIncoming(overview.incoming.map(toProfile))
        setOutgoing(overview.outgoing.map(toProfile))
        void markResourceAsRead('/matches')
      } catch (err) {
        if (!recoverFromStaleServerAction(err)) {
          setError('Impossible de charger les matchs pour le moment. Rechargez la page pour réessayer.')
        }
      } finally {
        setLoading(false)
      }
    }

    fetchMatches()
  }, [authLoading, user?.id, router, markResourceAsRead])

  useEffect(() => {
    setActiveTab(tabFromSearchParams(new URLSearchParams(searchParamString)))
  }, [searchParamString])

  // On a phone the message sits above the list: bring it into view so no click looks ignored.
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ block: 'nearest' })
  }, [error])

  function openTab (tab: MatchesTab) {
    setActiveTab(tab)
    writeMatchesUrlState(router, tab)
  }

  // A counter opens its list: on a phone the list starts below the fold, so bring it into view.
  function openList (tab: MatchesTab) {
    openTab(tab)
    listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  async function acceptIncoming (profile: MatchProfile) {
    if (acceptingId) return
    if (!user?.id) return
    setAcceptingId(profile.id)
    setError(null)
    try {
      const response = await fetch('/api/accept-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requesterId: profile.id, receiverId: user.id })
      })
      const contentType = response.headers.get('content-type') || ''
      const data = contentType.includes('application/json')
        ? await response.json()
        : { success: false, error: "La demande n'a pas pu être acceptée." }

      if (response.ok && data.success) {
        setIncoming(items => items.filter(item => item.id !== profile.id))
        setMatches(items => [{ ...profile, conversationId: data.conversationId }, ...items])
        if (data.conversationId) router.push(`/messages/${data.conversationId}`)
        return
      }
      setError(data.error || "La demande n'a pas pu être acceptée.")
    } catch {
      setError("La demande n'a pas pu être acceptée. Vérifiez votre connexion puis réessayez.")
    } finally {
      setAcceptingId(null)
    }
  }

  async function rejectIncoming (profile: MatchProfile) {
    if (!user?.id || busyId) return
    setBusyId(profile.id)
    setError(null)
    try {
      const result = await declineMatchRequest(profile.id, user.id)
      if (result.success) {
        setIncoming(items => items.filter(item => item.id !== profile.id))
        return
      }
      setError(result.error || "La demande n'a pas pu être refusée.")
    } catch (err) {
      if (!recoverFromStaleServerAction(err)) setError("La demande n'a pas pu être refusée. Vérifiez votre connexion puis réessayez.")
    } finally {
      setBusyId(null)
    }
  }

  async function removeAccepted (profile: MatchProfile) {
    if (!user?.id || busyId) return
    setBusyId(profile.id)
    setError(null)
    try {
      const result = await removeMatch(user.id, profile.id)
      if (result.success) {
        setMatches(items => items.filter(item => item.id !== profile.id))
        return
      }
      setError(result.error || "Le match n'a pas pu être supprimé.")
    } catch (err) {
      if (!recoverFromStaleServerAction(err)) setError("Le match n'a pas pu être supprimé. Vérifiez votre connexion puis réessayez.")
    } finally {
      setBusyId(null)
    }
  }

  if (authLoading || !user?.id) return null

  return (
    <MainLayout user={user}>
      <LhrV2Shell
        user={user}
        eyebrow='Relations'
        title='Matchs'
        subtitle='Demandes à traiter, matchs actifs, conversation ouverte et passage naturel vers une rencontre réelle.'
        action={
          <Button asChild className='border border-[#d6bc87]/35 bg-graphite text-graphite-ink hover:bg-graphite-hover'>
            <Link href='/discover'>
              <Search className='mr-2 h-4 w-4' />
              Découvrir
            </Link>
          </Button>
        }
      >
        <div className='grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]'>
          <section className='space-y-5'>
            <div className='grid grid-cols-3 gap-2 sm:gap-3'>
              <StatCard label='Matchs actifs' onOpen={() => openList('active')} value={matches.length} icon={<Heart className='h-5 w-5' />} />
              <StatCard label='Demandes à traiter' onOpen={() => openList('incoming')} value={incoming.length} icon={<Clock className='h-5 w-5' />} />
              <StatCard label='Demandes envoyées' onOpen={() => openList('outgoing')} value={outgoing.length} icon={<Send className='h-5 w-5' />} />
            </div>

            {error && (
              <div role='alert' ref={errorRef} className='rounded-2xl border border-red-400/25 bg-red-500/10 p-4 text-sm text-red-100'>
                {error}
              </div>
            )}

            {loading ? (
              <div className='rounded-2xl border border-white/10 bg-white/[0.04] p-8 text-white/68'>
                Chargement des relations...
              </div>
            ) : (
              <>
              <AlertDialog open={removing !== null} onOpenChange={open => { if (!open) setRemoving(null) }}>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Supprimer ce match ?</AlertDialogTitle>
                    <AlertDialogDescription>Vous ne serez plus en relation avec {removing?.name}. Pour échanger à nouveau, il faudra une nouvelle demande.</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Annuler</AlertDialogCancel>
                    <AlertDialogAction onClick={() => { if (removing) void removeAccepted(removing) }}>Supprimer le match</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
              <Tabs ref={listRef} className='scroll-mt-20' value={activeTab} onValueChange={value => openTab(value as MatchesTab)}>
                <TabsList className='grid h-auto w-full grid-cols-3 rounded-2xl border border-white/10 bg-white/[0.04] p-1'>
                  <TabsTrigger value='active' className='min-h-11 whitespace-normal rounded-xl px-1.5 leading-tight sm:px-3 data-[state=active]:bg-graphite data-[state=active]:text-graphite-ink'>
                    Matchs actifs
                  </TabsTrigger>
                  <TabsTrigger value='incoming' className='min-h-11 whitespace-normal rounded-xl px-1.5 leading-tight sm:px-3 data-[state=active]:bg-graphite data-[state=active]:text-graphite-ink'>
                    Demandes reçues
                  </TabsTrigger>
                  <TabsTrigger value='outgoing' className='min-h-11 whitespace-normal rounded-xl px-1.5 leading-tight sm:px-3 data-[state=active]:bg-graphite data-[state=active]:text-graphite-ink'>
                    Demandes envoyées
                  </TabsTrigger>
                </TabsList>

                <TabsContent value='active' className='mt-5'>
                  <MatchGrid
                    emptyTitle='Aucun match actif'
                    emptyText='Les matchs acceptés apparaîtront ici avec accès au profil et à la messagerie.'
                    profiles={matches}
                    renderActions={profile => (
                      <>
                        <Button asChild className='flex-1 bg-graphite text-graphite-ink hover:bg-graphite-hover'>
                          <Link href={profile.conversationId ? `/messages/${profile.conversationId}` : `/profile/${profile.id}`}>
                            <MessageCircle className='mr-2 h-4 w-4' />
                            Écrire
                          </Link>
                        </Button>
                        <Button onClick={() => setRemoving(profile)} disabled={busyId === profile.id} aria-label='Supprimer le match' title='Supprimer le match' variant='outline' className='border-white/12 bg-white/[0.04]'>
                          <X className='h-4 w-4' />
                        </Button>
                      </>
                    )}
                  />
                </TabsContent>

                <TabsContent value='incoming' className='mt-5'>
                  <MatchGrid
                    emptyTitle='Aucune demande reçue'
                    emptyText='Les demandes à accepter ou refuser seront séparées ici.'
                    profiles={incoming}
                    badge='Demande reçue'
                    renderActions={profile => (
                      <>
                        <Button
                          onClick={() => acceptIncoming(profile)}
                          disabled={acceptingId === profile.id || busyId === profile.id}
                          className='flex-1 bg-[#21b56f] text-white hover:bg-[#27c87c]'
                        >
                          <Check className='mr-2 h-4 w-4' />
                          {acceptingId === profile.id ? 'Acceptation...' : 'Accepter'}
                        </Button>
                        <Button onClick={() => rejectIncoming(profile)} disabled={busyId === profile.id || acceptingId === profile.id} variant='outline' className='flex-1 border-white/12 bg-white/[0.04]'>
                          <X className='mr-2 h-4 w-4' />
                          Refuser
                        </Button>
                      </>
                    )}
                  />
                </TabsContent>

                <TabsContent value='outgoing' className='mt-5'>
                  <MatchGrid
                    emptyTitle='Aucune demande envoyée'
                    emptyText='Les demandes envoyées en attente de réponse apparaîtront ici.'
                    profiles={outgoing}
                    badge='En attente'
                    renderActions={profile => (
                      <Button asChild variant='outline' className='w-full border-white/12 bg-white/[0.04]'>
                        <Link href={`/profile/${profile.id}`}>Voir le profil</Link>
                      </Button>
                    )}
                  />
                </TabsContent>
              </Tabs>
              </>
            )}
          </section>

          <aside className='space-y-4'>
            <div className='rounded-2xl border border-white/10 bg-white/[0.045] p-5'>
              <h3 className='font-black'>Priorité relation</h3>
              <p className='mt-3 text-sm leading-6 text-white/62'>
                Les demandes reçues sont isolées pour action rapide. Une fois acceptée, la relation passe en Conversation ouverte.
              </p>
            </div>
            <div className='rounded-2xl border border-[#c9c7c2]/20 bg-graphite p-5'>
              <h3 className='flex items-center gap-2 font-black'>
                <Sparkles className='h-4 w-4 text-[#ecebe7]' />
                Rencontre réelle
              </h3>
              <p className='mt-3 text-sm leading-6 text-white/62'>
                Après quelques échanges, proposez un événement, un apéro jacuzzi ou une Love Room pour transformer le match en rendez-vous.
              </p>
              <div className='mt-4 grid gap-2'>
                <Button asChild variant='outline' className='border-white/12 bg-white/[0.04]'>
                  <Link href='/events'>
                    <CalendarHeart className='mr-2 h-4 w-4' />
                    Événements
                  </Link>
                </Button>
                <Button asChild variant='outline' className='border-white/12 bg-white/[0.04]'>
                  <Link href='/love-rooms'>Love Rooms</Link>
                </Button>
              </div>
            </div>
          </aside>
        </div>
      </LhrV2Shell>
    </MainLayout>
  )
}

function StatCard ({ label, value, icon, onOpen }: { label: string; value: number; icon: React.ReactNode; onOpen: () => void }) {
  return (
    <button type='button' onClick={onOpen} className='rounded-2xl border border-white/10 bg-white/[0.045] p-3 text-left transition hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d6bc87] sm:p-5'>
      <span className='flex items-center justify-between text-white/58'>
        {icon}
        <span className='text-2xl font-black text-white sm:text-3xl'>{value}</span>
      </span>
      <span className='mt-2 block text-xs font-bold leading-tight text-white/72 sm:mt-3 sm:text-sm'>{label}</span>
    </button>
  )
}

function MatchGrid ({
  profiles,
  emptyTitle,
  emptyText,
  badge,
  renderActions
}: {
  profiles: MatchProfile[]
  emptyTitle: string
  emptyText: string
  badge?: string
  renderActions: (profile: MatchProfile) => React.ReactNode
}) {
  if (profiles.length === 0) {
    return (
      <div className='rounded-2xl border border-white/10 bg-white/[0.04] p-8 text-center'>
        <h3 className='text-xl font-black'>{emptyTitle}</h3>
        <p className='mx-auto mt-2 max-w-md text-sm leading-6 text-white/58'>{emptyText}</p>
      </div>
    )
  }

  return (
    <div className='grid gap-4 md:grid-cols-2'>
      {profiles.map(profile => (
        <article key={profile.id} className='overflow-hidden rounded-2xl border border-white/10 bg-white/[0.045]'>
          <div className='grid sm:grid-cols-[150px_minmax(0,1fr)]'>
            <Link href={`/profile/${profile.id}`} className='relative block min-h-[180px] overflow-hidden bg-white/10'>
              {profile.image.startsWith('http') ? (
                <img src={profile.image} alt={profile.name} className='h-full w-full object-cover' />
              ) : (
                <Image src={profile.image} alt={profile.name} fill className='object-cover' sizes='180px' />
              )}
              <div className='absolute left-3 top-3 rounded-full bg-black/45 px-3 py-1 text-xs font-bold backdrop-blur'>
                {scoreLabel(profile.matchScore)}
              </div>
              {profile.online && (
                <PresenceDot className='bottom-3 right-3' />
              )}
            </Link>
            <div className='p-4'>
              <div className='flex items-start justify-between gap-3'>
                <Link href={`/profile/${profile.id}`} className='block min-h-11 min-w-0 flex-1'>
                  <h3 className='truncate text-lg font-black'>
                    <VerifiedProfileBadge verified={profile.verified} />{profile.name}
                    {profile.age ? `, ${profile.age}` : ''}
                  </h3>
                  <p className='truncate text-sm text-white/58'>{profile.location}</p>
                </Link>
                {badge && <Badge className='shrink-0 rounded-full bg-white/10 text-white'>{badge}</Badge>}
              </div>
              <div className='mt-5 flex gap-2'>{renderActions(profile)}</div>
            </div>
          </div>
        </article>
      ))}
    </div>
  )
}
