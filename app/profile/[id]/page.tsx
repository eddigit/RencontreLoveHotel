import { StaffActivityDates } from '@/components/staff-activity-dates'
import { ProfilePictogram } from '@/components/profile-pictogram'
import { fantasyOptions } from '@/lib/member-profile-types'
import { getPublicProfileVerified } from '@/actions/photo-verification-actions'
import { VerifiedProfileBadge } from '@/components/verified-profile-badge'
import { parseProfileTags } from '@/lib/profile-likes-dislikes'
import { DesireIcon } from '@/components/desire-icon'
import { MemberProfileView, ProfileMessageDialog } from '@/components/member-profile-view'
import styles from '@/components/member-profile-view.module.css'
import { readCover } from '@/lib/profile-cover'
import { meetingCategories, selectedMeetingCategories } from '@/lib/meeting-categories'
import { publicDesires } from '@/lib/public-desires'
import { directoryProfileTypeLabel, seekingProfileTypeOptions } from '@/lib/member-profile-types'
import { PresenceDot } from '@/components/presence-dot'
import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getServerSession } from 'next-auth/next'
import { CalendarHeart, Heart, MapPin, Wine, ChevronRight, Images, LockKeyhole, MessagesSquare, UserRound, Sparkles, Pencil } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import MainLayout from '@/components/layout/main-layout'
import { MatchRequestButton } from '@/components/match-request-button'
import { MatchRequestDecision } from '@/components/match-request-decision'
import { ProfileMessageForm } from '@/components/profile-message-form'
import { UserGallery } from '@/components/UserGallery'
import { MemberPrivateAlbum } from '@/components/member-private-album'
import { MemberSafetyMenu } from '@/components/member-safety-menu'
import { MemberProfileBackButton } from '@/components/member-profile-back-button'
import { ProfileVisitTracker } from '@/components/profile-visit-tracker'
import { PostMeetingWordForm } from '@/components/post-meeting-word'
import { PublicPostMeetingWordsClient } from '@/components/public-post-meeting-words'
import { getPublicPostMeetingWords, submitPostMeetingWord } from '@/actions/post-meeting-word-actions'
import { sql } from '@/lib/db'
import { authOptions } from '@/lib/auth'
import { MediaViewerTrigger } from '@/components/media-viewer'
import { defaultMemberImage } from '@/lib/default-member-image'
import { displayMemberName } from '@/lib/display-member-name'
import { isUserRecentlySeen } from '@/lib/presence'
import {
  getMatchStatus,
  getUserProfile
} from '@/actions/user-actions'

type SessionUser = {
  id?: string
  name?: string | null
  email?: string | null
  image?: string | null
  role?: string
  avatar?: string
  onboardingCompleted?: boolean
}

function normalizeProfileRouteId(id: string) {
  try {
    return decodeURIComponent(id || '').trim()
  } catch {
    return ''
  }
}

export default async function ProfilePage ({
  params
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const profileId = normalizeProfileRouteId(id)
  if (!profileId || profileId.length > 128) notFound()

  const userProfileData = await getUserProfile(profileId)
  if (!userProfileData || !userProfileData.user) notFound()

  const profile = userProfileData.user
  const photos = userProfileData.photos || []
  const session = await getServerSession(authOptions)
  const currentUser = session?.user as SessionUser
  const avatar = defaultMemberImage(profile)
  const sharedIntents: string[] = Array.isArray(profile.relationship_intents) ? profile.relationship_intents : []
  const fantasies = fantasyOptions.filter(option => sharedIntents.includes(option.value))
  const interests = parseProfileTags(profile.interests)
  const likes = parseProfileTags(profile.likes)
  const dislikes = parseProfileTags(profile.dislikes)
  const targets = parseProfileTags(profile.seeking_profile_types)
  const lookingFor = seekingProfileTypeOptions.filter(option => targets.includes(option.value)).map(option => option.label)
  const categories = selectedMeetingCategories(parseProfileTags(profile.relationship_intents), profile.bdsm_roles_public === true, parseProfileTags(profile.bdsm_roles))
  const desires = publicDesires(profile).filter(desire => !meetingCategories.some(category => category.value === desire.value))
  const profileOnline = isUserRecentlySeen(profile.last_seen_at)

  let matchStatus: any = null
  let isRequester = false
  if (currentUser?.id && currentUser.id !== profile.user_id) {
    matchStatus = await getMatchStatus(String(currentUser.id), String(profile.user_id))
    isRequester = matchStatus && matchStatus.user_id_1 === currentUser.id
  }

  const [existingThread] = currentUser?.id && matchStatus?.status === 'accepted'
    ? await sql.query<Array<{ id: string }>>(
        `SELECT c.id FROM conversations c
         JOIN conversation_participants me ON me.conversation_id = c.id AND me.user_id = $1
         JOIN conversation_participants peer ON peer.conversation_id = c.id AND peer.user_id = $2
         WHERE (SELECT COUNT(*) FROM conversation_participants cp WHERE cp.conversation_id = c.id) = 2
         ORDER BY c.updated_at DESC NULLS LAST, c.id LIMIT 1`,
        [currentUser.id, profile.user_id]
      )
    : []

  const photoVerified = await getPublicProfileVerified(String(profile.user_id))
  const publicPostMeetingWords = await getPublicPostMeetingWords(String(profile.user_id)).catch(() => [])
  const owner = currentUser?.id === profile.user_id
  const canShowActions = currentUser && !owner
  const selected = meetingCategories.filter(category => categories.includes(category.value))
  const galleryCount = photos.length
  const wordCount = publicPostMeetingWords.length


  const contact = canShowActions ? (
    <>
    {matchStatus === null && (
      <MatchRequestButton
        currentUserId={String(currentUser.id)}
        profileUserId={String(profile.user_id)}
      />
    )}

    {matchStatus && matchStatus.status === 'pending' && isRequester && (
      <Button disabled className='min-h-11 flex-1 items-center rounded-2xl bg-[#111821] text-[#c9c7c2] sm:w-auto'>
        Demande envoyée
      </Button>
    )}

    {matchStatus && matchStatus.status === 'pending' && !isRequester && (
      <MatchRequestDecision requesterId={String(profile.user_id)} receiverId={String(currentUser.id)} />
    )}

    {matchStatus && matchStatus.status === 'expired' && (
      <div className='flex flex-col gap-2'>
        <p className='text-sm text-[#c9c7c2]'>
          {isRequester
            ? 'Votre demande est restée sans réponse pendant 30 jours et a expiré.'
            : 'Ce membre vous avait envoyé une demande. Elle a expiré après 30 jours : proposez-lui un nouveau match.'}
        </p>
        <MatchRequestButton
          currentUserId={String(currentUser.id)}
          profileUserId={String(profile.user_id)}
        />
      </div>
    )}

    {matchStatus && matchStatus.status === 'accepted' && (
      existingThread ? (
        <Button asChild><Link href={`/messages/${existingThread.id}`}>Ouvrir notre conversation</Link></Button>
      ) : <ProfileMessageDialog><ProfileMessageForm recipientId={profile.user_id} /></ProfileMessageDialog>
    )}

    {matchStatus && matchStatus.status === 'rejected' && (
      <div className='rounded-2xl border border-red-400/25 bg-red-500/10 p-3 text-sm text-red-100'>
        Match refusé
      </div>
    )}

    </>
  ) : (
    <Link href='/profile' className={styles.own}><Pencil size={16} /> Modifier mon profil</Link>
  )

  return (
    <MainLayout session={session} user={currentUser}>
      <div className='mx-auto w-full max-w-[1216px] px-1 pb-8 text-[#ecebe7] sm:px-6'>
        <div className='flex flex-wrap items-center justify-between gap-2 py-3'>
          <MemberProfileBackButton />
          {owner && <Link href='/profile' className='inline-flex min-h-11 items-center gap-2 text-sm min-[741px]:hidden'><Pencil size={16} /> Modifier mon profil</Link>}
          {canShowActions && <ProfileVisitTracker profileUserId={String(profile.user_id)} />}
          {currentUser?.role === 'admin' && profile.user_id && <StaffActivityDates key={profile.user_id} memberId={profile.user_id} />}
        </div>
        <MemberProfileView
          key={profile.user_id}
          initial={readCover(profile)}
          owner={owner}
          identity={<>
            <div className='relative size-32 shrink-0 rounded-full bg-[#141519] ring-4 ring-[#141519]'>
              <MediaViewerTrigger media={{ url: avatar, media_type: 'image', file_name: `Photo de ${displayMemberName(profile.name)}` }} label='Voir la photo de profil en entier' className='relative block size-full rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d6bc87]'>
                {avatar.startsWith('http') ? (
                  <img data-member-photo src={avatar} alt={displayMemberName(profile.name)} className='h-full w-full rounded-full object-cover object-[center_35%]' />
                ) : (
                  <Image data-member-photo src={avatar} alt={displayMemberName(profile.name)} fill
                    className='rounded-full object-cover object-[center_35%]' sizes='128px' priority />
                )}
              </MediaViewerTrigger>
              {profileOnline && <PresenceDot className='bottom-[8%] right-[8%]' />}
            </div>
            <div className={styles.name}>
              <h1 className='flex min-w-0 justify-center whitespace-nowrap text-2xl font-bold tracking-tight items-center'>
                <VerifiedProfileBadge verified={photoVerified} />
                <span className='truncate' title={displayMemberName(profile.name)}>{displayMemberName(profile.name)}</span>
                {profile.age ? <span className='shrink-0'>{`, ${profile.age}`}</span> : null}
              </h1>
              <div className={styles.tags}>
                <span>{directoryProfileTypeLabel(profile)}</span>
                {profile.location && <span><MapPin size={14} />{profile.location}</span>}
                {profileOnline && <span className={styles.online}>En ligne</span>}
              </div>
            </div>
          </>}
          contact={contact}
          more={canShowActions && <div className='grid gap-3'>
            <h3 className='font-semibold'>Entrer en contact</h3>
            <Button asChild variant='outline'><Link href='/love-rooms'><Wine size={16} className='mr-2' />Proposer une Love Room</Link></Button>
            <Button asChild variant='outline'><Link href='/events'><CalendarHeart size={16} className='mr-2' />Inviter à un Événement</Link></Button>
            <details><summary className='cursor-pointer py-2 text-sm font-semibold'>Signaler ou bloquer ce profil</summary>
              <MemberSafetyMenu targetUserId={String(profile.user_id)} />
            </details>
          </div>}
          navigation={<nav aria-label='Sections du profil' className={`${styles.nav} flex-nowrap gap-1 overflow-x-auto [&_a]:shrink-0`}>
            <a href='#descriptif'><UserRound size={17} />Présentation</a>
            <a href='#gouts'><Heart size={17} />Goûts et limites</a>
            <a href='#galerie'><Images size={17} />Photos <small>{galleryCount}</small></a>
            <a href='#mots'><MessagesSquare size={17} />Avis <small>{wordCount}</small></a>
          </nav>}
          presentation={<section id='descriptif' className={styles.overview}>
            <article className={styles.block}>
              <h2>Quelques mots sur moi</h2>
              <p className='whitespace-pre-line'>{profile.bio?.trim() || 'Ce membre n’a pas encore rédigé sa présentation.'}</p>
              <hr />
              <h3>Ce que je recherche</h3>
              {!!lookingFor.length && <p>{lookingFor.join(' · ')}</p>}
              {selected.length + desires.length > 0 ? <ul className={styles.chips} aria-label='Catégories et envies de rencontre'>
                {selected.map(category => <li key={category.value}><Heart size={15} />{category.label}</li>)}
                {desires.map(({value,label}) => <li key={value}><Sparkles size={15} />{label}</li>)}
              </ul> : !lookingFor.length && <p>Non renseigné</p>}
              <hr />
              <div className={styles.heading}><h3>Mes centres d’intérêt</h3><a href='#gouts'>Mes goûts <ChevronRight size={15} /></a></div>
              {interests.length ? <ul className={`${styles.chips} ${styles.interests}`}>{interests.map(interest => <li key={interest}>{interest}</li>)}</ul> : <p>Non renseignés</p>}
            </article>
            <div className={styles.stack}>
              <section className={styles.block}>
                <div className={styles.heading}><h2>Galerie</h2><a href='#galerie'>{galleryCount > 1 ? `Voir les ${galleryCount} photos` : galleryCount ? 'Voir la photo' : 'Voir la galerie'} <ChevronRight size={15} /></a></div>
                <div className={styles.preview}><UserGallery photos={photos} preview /></div>
                <hr />
                <a className={styles.album} href={owner ? '/profile?tab=photos' : '#album-prive'}>
                  <LockKeyhole size={20} /><span>Album protégé<small>{owner ? 'Gérer mes photos et mes accès' : 'Accès privé sur autorisation'}</small></span><ChevronRight size={17} />
                </a>
              </section>
              <section className={styles.block}>
                <div className={styles.heading}><h3>Après la rencontre</h3><a href='#mots'>{wordCount} avis <ChevronRight size={15} /></a></div>
                <p className='line-clamp-3'>{wordCount ? `« ${publicPostMeetingWords[0].message} »` : 'Aucun mot publié pour le moment.'}</p>
              </section>
            </div>
          </section>}
          tastes={<section id='gouts' className={styles.overview}>
            <div className={styles.block}>
              <h2>Goûts et envies</h2>
              <hr /><h3>J’aime</h3><p>{likes.length ? likes.join(' · ') : 'Non renseigné'}</p>
              {!!desires.length && <><hr /><h3>Envies de rencontre</h3><ul className={styles.chips}>
                {desires.map(({value,label}) => <li key={value}><DesireIcon value={value} className='size-6' />{label}</li>)}
              </ul></>}
              {!!fantasies.length && <><hr /><h3>Envies et fantasmes</h3><ul className={styles.chips}>
                {fantasies.map(option => <li key={option.value}><ProfilePictogram value={option.value} />{option.label}</li>)}
              </ul></>}
            </div>
            <div className={styles.block}><h2>Mes limites</h2><hr /><h3>Je préfère éviter</h3>
              <p>{dislikes.length ? dislikes.join(' · ') : 'Non renseigné'}</p>
              <hr /><p>Les préférences exprimées ici ne valent pas consentement.</p>
            </div>
          </section>}
          gallery={<section id='galerie' className={styles.gallery}>
            <div className={styles.block}><h2>Galerie publique</h2><div className='mt-4'><UserGallery photos={photos} /></div></div>
            {canShowActions ? <MemberPrivateAlbum ownerId={String(profile.user_id)} /> : <Link id='album-prive' href='/profile?tab=photos' className={styles.block}>Gérer mes photos et mon album protégé</Link>}
          </section>}
          reviews={<section id='mots' className={styles.overview}>
            <div className={styles.block}>
              <h2>Commentaires après rencontre</h2>
              {wordCount ? <PublicPostMeetingWordsClient words={publicPostMeetingWords} /> : <p>Aucun mot publié pour le moment.</p>}
              {canShowActions && <details className='mt-3'><summary className='cursor-pointer py-2 text-sm font-semibold'>Laisser un mot après une rencontre</summary><PostMeetingWordForm recipientUserId={String(profile.user_id)} onSubmit={submitPostMeetingWord} /></details>}
            </div>
            <div className={styles.block}><h3>Visibilité des avis</h3><p>Seuls les mots rendus publics avec l’accord des deux personnes apparaissent sur cette fiche.</p></div>
          </section>}
        />
      </div>
    </MainLayout>
  )
}
