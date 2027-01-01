'use server'

import { createNotificationInternal } from '@/lib/notification-service'
import { verifiedPhotoPredicateSql } from '@/lib/photo-verification-badge'
import { sql } from '@/lib/db'
import { validateImageFile } from '@/lib/image-upload-validation'
import { requireCurrentUser } from '@/lib/server-auth'
import { SYNTHETIC_MEMBER_IDS } from '@/lib/synthetic-accounts'
import { putMemberMedia } from '@/lib/member-media'
import { enforceMemberContent } from '@/lib/content-safety-service'
import { evaluateAntiSolicitation, type ModerationPolicyRule } from '@/lib/anti-solicitation-policy'

type WallPostType = 'profil' | 'evenement' | 'dispo_rideaux_ouverts'
type WallStatus = 'active' | 'hidden' | 'removed'
type ModerationSeverity = 'low' | 'medium' | 'high' | 'critical'
type WallSourceType = 'wall_post' | 'wall_comment'

type CommunityWallFeedOptions = {
  limit?: number
}

type CreateWallPostInput = {
  type: string
  body?: string
  eventId?: string | null
  durationHours?: number
  venue?: string
  guestCapacity?: number
  image?: File | null
}

export type CommunityWallPost = {
  id: string
  user_id: string
  type: WallPostType
  body: string
  image_url?: string | null
  image_mime_type?: string | null
  image_size_bytes?: number | string | null
  event_id?: string | null
  expires_at?: string | Date | null
  status: WallStatus
  created_at: string | Date
  updated_at?: string | Date
  author_name?: string | null
  author_photo_verified?: boolean
  author_gender?: string | null
  author_profile_status?: string | null
  author_avatar?: string | null
  author_location?: string | null
  event_title?: string | null
  event_date?: string | Date | null
  event_time?: string | null
  comment_count?: number | string
  like_count?: number | string
  has_liked?: boolean
  has_reported?: boolean
}

export type CommunityWallComment = {
  id: string
  post_id: string
  user_id: string
  body: string
  status: WallStatus
  created_at: string | Date
  author_name?: string | null
  author_photo_verified?: boolean
  author_gender?: string | null
  author_profile_status?: string | null
  author_avatar?: string | null
  has_reported?: boolean
}

const validPostTypes: WallPostType[] = [
  'profil',
  'evenement',
  'dispo_rideaux_ouverts'
]

function normalizeBody(
  body: string | undefined,
  maxLength: number,
  label: string,
  options: { allowEmpty?: boolean } = {}
) {
  const normalized = (body || '').trim()

  if (!normalized && !options.allowEmpty) {
    throw new Error(`${label} requis`)
  }

  if (normalized.length > maxLength) {
    throw new Error(`${label} limite a ${maxLength} caracteres`)
  }

  return normalized
}

function getNonEmptyFile(value: unknown) {
  if (typeof File === 'undefined') return null
  return value instanceof File && value.size > 0 ? value : null
}

function getFormDataString(formData: FormData, key: string) {
  const value = formData.get(key)
  return typeof value === 'string' ? value : undefined
}

function normalizeCreateWallPostInput(input: CreateWallPostInput | FormData): CreateWallPostInput {
  if (input instanceof FormData) {
    const duration = getFormDataString(input, 'durationHours')
    return {
      type: getFormDataString(input, 'type') || '',
      body: getFormDataString(input, 'body') || '',
      eventId: getFormDataString(input, 'eventId') || null,
      durationHours: duration ? Number(duration) : undefined,
      venue: getFormDataString(input, 'venue'),
      guestCapacity: Number(getFormDataString(input, 'guestCapacity')) || undefined,
      image: getNonEmptyFile(input.get('image'))
    }
  }

  return {
    ...input,
    image: getNonEmptyFile(input.image)
  }
}

function normalizePostType(type: string | undefined): WallPostType {
  if (!type || !validPostTypes.includes(type as WallPostType)) {
    throw new Error("Type d'annonce invalide")
  }

  return type as WallPostType
}

function normalizeDurationHours(durationHours: number | undefined) {
  if (durationHours !== 24 && durationHours !== 48) {
    throw new Error('Choisissez une disponibilite de 24 h ou 48 h')
  }

  return durationHours
}

function excerptText(body: string) {
  return body.length > 280 ? `${body.slice(0, 277)}...` : body
}

/**
 * Same weighted scale as private messages (whole words, plural and feminine
 * forms, sum of weights). The wall is public, so a score that only opens a
 * case in a private message (>= 3) hides the publication until an
 * administrator has reviewed it. A lone low-weight word changes nothing.
 */
async function evaluateWallModeration(body: string) {
  const rules = await sql.query<ModerationPolicyRule[]>(
    `
      SELECT id, keyword, category, weight, phrase, active
      FROM moderation_keywords
      WHERE active = true
    `,
    []
  )

  const evaluation = evaluateAntiSolicitation(body, rules)
  const matchedIds = new Set(evaluation.matchedRuleIds)
  return {
    held: evaluation.outcome !== 'allow',
    severity: evaluation.severity as ModerationSeverity,
    score: evaluation.score,
    keywords: rules.filter(rule => matchedIds.has(rule.id)).map(rule => rule.keyword)
  }
}

async function queueWallModeration(input: {
  sourceType: WallSourceType
  sourceId: string
  userId: string | null
  severity: ModerationSeverity
  reason: string
  matchedKeywords?: string[]
  excerpt?: string | null
  metadata?: Record<string, unknown>
}) {
  await sql.query(
    `
      INSERT INTO moderation_queue (
        source_type, source_id, user_id, severity, status,
        reason, matched_keywords, excerpt, metadata
      )
      VALUES ($1, $2, $3, $4, 'new', $5, $6::text[], $7, $8::jsonb)
    `,
    [
      input.sourceType,
      input.sourceId,
      input.userId,
      input.severity,
      input.reason,
      input.matchedKeywords || [],
      input.excerpt || null,
      JSON.stringify(input.metadata || {})
    ]
  )
}

async function validateLinkedEvent(eventId: string) {
  const [event] = await sql.query<Array<{ id: string }>>(
    `
      SELECT id, title, event_date, event_time
      FROM events
      WHERE id = $1
        AND publication_status = 'published'
        AND (event_date::timestamp + event_time) > NOW()
      LIMIT 1
    `,
    [eventId]
  )

  if (!event) {
    throw new Error('Selectionnez un evenement publie a venir')
  }
}

export async function getCommunityWallFeed(
  options: CommunityWallFeedOptions = {}
): Promise<CommunityWallPost[]> {
  const user = await requireCurrentUser()
  const limit = Math.min(Math.max(Number(options.limit || 30), 1), 50)

  return await sql.query<CommunityWallPost[]>(
    `
      SELECT
        wp.id,
        wp.user_id,
        wp.type,
        wp.body,
        wp.image_url,
        wp.image_mime_type,
        wp.image_size_bytes,
        wp.event_id,
        wp.expires_at,
        wp.status,
        wp.created_at,
        wp.updated_at,
        u.name AS author_name,
        COALESCE((
          SELECT photo.url FROM photos photo WHERE photo.user_id = u.id AND photo.is_primary IS TRUE
          ORDER BY photo.created_at DESC, photo.id LIMIT 1
        ), NULLIF(TRIM(u.avatar), '')) AS author_avatar,
        ${verifiedPhotoPredicateSql()} AS author_photo_verified,
        up.gender AS author_gender,
        up.status AS author_profile_status,
        up.location AS author_location,
        e.title AS event_title,
        e.event_date,
        e.event_time,
        COUNT(wc.id) FILTER (WHERE wc.status = 'active') AS comment_count,
        (SELECT COUNT(*) FROM wall_post_likes wl WHERE wl.post_id = wp.id) AS like_count,
        EXISTS (
          SELECT 1 FROM wall_post_likes wl WHERE wl.post_id = wp.id AND wl.user_id = $1
        ) AS has_liked,
        EXISTS (
          SELECT 1
          FROM wall_reports wr
          WHERE wr.target_type = 'post'
            AND wr.target_id = wp.id
            AND wr.reporter_id = $1
        ) AS has_reported
      FROM wall_posts wp
      JOIN users u ON u.id = wp.user_id
      LEFT JOIN user_profiles up ON up.user_id = u.id
      LEFT JOIN events e ON e.id = wp.event_id
      LEFT JOIN wall_comments wc ON wc.post_id = wp.id
      WHERE wp.status = 'active'
        AND (wp.user_id <> ALL($2::uuid[]) OR $1 = ANY($2::uuid[]))
        AND (wp.type <> 'dispo_rideaux_ouverts' OR wp.expires_at > NOW())
        AND (
          wp.type <> 'evenement'
          OR wp.event_id IS NULL
          OR (e.event_date::timestamp + e.event_time) > NOW()
        )
      GROUP BY wp.id, u.id, up.gender, up.status, u.name, u.avatar, up.location, up.display_profile, e.title, e.event_date, e.event_time
      ORDER BY wp.created_at DESC
      LIMIT ${limit}
    `,
    // Publications made by the automatic checks are never shown to a real member.
    [user.id, SYNTHETIC_MEMBER_IDS]
  )
}

export async function getWallComments(input: {
  postId: string
}): Promise<CommunityWallComment[]> {
  const user = await requireCurrentUser()

  return await sql.query<CommunityWallComment[]>(
    `
      SELECT
        wc.id,
        wc.post_id,
        wc.user_id,
        wc.body,
        wc.status,
        wc.created_at,
        u.name AS author_name,
        COALESCE((
          SELECT photo.url FROM photos photo WHERE photo.user_id = u.id AND photo.is_primary IS TRUE
          ORDER BY photo.created_at DESC, photo.id LIMIT 1
        ), NULLIF(TRIM(u.avatar), '')) AS author_avatar,
        ${verifiedPhotoPredicateSql()} AS author_photo_verified,
        up.gender AS author_gender,
        up.status AS author_profile_status,
        EXISTS (
          SELECT 1
          FROM wall_reports wr
          WHERE wr.target_type = 'comment'
            AND wr.target_id = wc.id
            AND wr.reporter_id = $2
        ) AS has_reported
      FROM wall_comments wc
      JOIN users u ON u.id = wc.user_id
      LEFT JOIN user_profiles up ON up.user_id = u.id
      JOIN wall_posts wp ON wp.id = wc.post_id
      WHERE wc.post_id = $1
        AND wc.status = 'active'
        AND wp.status = 'active'
      ORDER BY wc.created_at ASC
    `,
    [input.postId, user.id]
  )
}

export async function getWallEventOptions() {
  await requireCurrentUser()

  return await sql.query<Array<{ id: string; title: string; event_date?: string | Date; event_time?: string }>>(
    `
      SELECT id, title, event_date, event_time
      FROM events
      WHERE publication_status = 'published'
        AND (event_date::timestamp + event_time) > NOW()
      ORDER BY event_date ASC, event_time ASC
      LIMIT 20
    `,
    []
  )
}

export async function createWallPost(input: CreateWallPostInput | FormData) {
  const user = await requireCurrentUser()
  const normalizedInput = normalizeCreateWallPostInput(input)
  const type = normalizePostType(normalizedInput.type)
  const imageFile = normalizedInput.image || null
  const imageValidation = imageFile ? await validateImageFile(imageFile) : null

  if (imageValidation && !imageValidation.ok) {
    throw new Error(imageValidation.error)
  }

  const image = imageValidation?.ok ? imageValidation.image : null
  const body = normalizeBody(normalizedInput.body, 500, 'Annonce', {
    allowEmpty: Boolean(image)
  })

  if (body) {
    await enforceMemberContent({
      actorUserId: user.id,
      surface: 'wall_post',
      content: body
    })
  }

  const [{ count }] = await sql.query<Array<{ count: string | number }>>(
    `
      SELECT COUNT(*) AS count
      FROM wall_posts
      WHERE user_id = $1
        AND created_at >= NOW() - INTERVAL '24 hours'
        AND status <> 'removed'
    `,
    [user.id]
  )

  if (Number(count || 0) >= 3) {
    throw new Error('Limite atteinte : 3 annonces par 24 h')
  }

  let eventId: string | null = null
  let expiresAt: Date | null = null
  let venue: string | null = null
  let guestCapacity: number | null = null

  if (type === 'evenement' && normalizedInput.eventId) {
    eventId = normalizedInput.eventId
    await validateLinkedEvent(eventId)
  }

  if (type === 'dispo_rideaux_ouverts') {
    const durationHours = normalizeDurationHours(normalizedInput.durationHours)
    expiresAt = new Date(Date.now() + durationHours * 60 * 60 * 1000)
    // The database refuses this type without a place, a start and a number of guests.
    if (normalizedInput.venue !== 'chatelet' && normalizedInput.venue !== 'pigalle') {
      throw new Error('Choisissez un lieu : Châtelet ou Pigalle')
    }
    venue = normalizedInput.venue
    guestCapacity = Number(normalizedInput.guestCapacity)
    if (!Number.isInteger(guestCapacity) || guestCapacity < 1 || guestCapacity > 8) {
      throw new Error('Indiquez un nombre de places entre 1 et 8')
    }
  }

  const moderation = body ? await evaluateWallModeration(body) : null
  const status: WallStatus = moderation?.held ? 'hidden' : 'active'
  let imageUrl: string | null = null

  if (imageFile && image) {
    const blob = await putMemberMedia(
      `community-wall/${user.id}/${Date.now()}.${image.extension}`,
      imageFile,
      { contentType: image.mimeType }
    )
    imageUrl = blob.url
  }

  const [post] = await sql.query<Array<{ id: string; status: WallStatus }>>(
    `
      INSERT INTO wall_posts (
        user_id, type, body, event_id, expires_at, status,
        image_url, image_mime_type, image_size_bytes,
        venue, guest_capacity, starts_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, CASE WHEN $10::text IS NULL THEN NULL ELSE NOW() END)
      RETURNING id, status
    `,
    [
      user.id,
      type,
      body,
      eventId,
      expiresAt,
      status,
      imageUrl,
      image?.mimeType || null,
      image?.sizeBytes || null,
      venue,
      guestCapacity
    ]
  )

  if (moderation?.held) {
    await queueWallModeration({
      sourceType: 'wall_post',
      sourceId: post.id,
      userId: user.id,
      severity: moderation.severity,
      reason: 'Mot-cle detecte dans une annonce du mur',
      matchedKeywords: moderation.keywords,
      excerpt: excerptText(body),
      metadata: { type, imageUrl, score: moderation.score }
    })
  }

  return { success: true, postId: post.id, status: post.status }
}

/**
 * Tells the author their post is appreciated, never by whom: the wall shows a count only.
 * One notice per post until it is read, and at most one a day, so likes cannot flood anyone.
 * Nothing is sent when either member has blocked the other.
 */
async function notifyWallPostLiked(post: { id: string; user_id: string; body: string | null }, likerId: string) {
  try {
    const [silenced] = await sql.query<Array<{ silenced: number }>>(
      `
        SELECT 1 AS silenced
        WHERE EXISTS (
          SELECT 1 FROM notifications
          WHERE user_id = $1
            AND type = 'like'
            AND metadata->>'wall_post_id' = $2
            AND (COALESCE(read, false) = false OR created_at > NOW() - INTERVAL '1 day')
        ) OR EXISTS (
          SELECT 1 FROM user_blocks
          WHERE (blocker_id = $1 AND blocked_id = $3) OR (blocker_id = $3 AND blocked_id = $1)
        )
      `,
      [post.user_id, post.id, likerId]
    )
    if (silenced) return

    const text = (post.body || '').replace(/\s+/g, ' ').trim()
    const excerpt = text.length > 80 ? `${text.slice(0, 80).trimEnd()}…` : text
    await createNotificationInternal({
      userId: post.user_id,
      type: 'like',
      title: 'Votre publication plaît',
      description: excerpt ? `Nouveau « J’aime » sur : ${excerpt}` : 'Nouveau « J’aime » sur votre publication du mur.',
      link: '/discover',
      metadata: { wall_post_id: post.id }
    })
  } catch (error) {
    // The like itself is saved: a failed notice must not make it look lost.
    console.error('Wall like notification failed:', error)
  }
}

/** Sets the member's like to the requested state; repeating the call changes nothing. */
export async function setWallPostLike(input: { postId: string; liked: boolean }) {
  const user = await requireCurrentUser()

  const [post] = await sql.query<Array<{ id: string; user_id: string; body: string | null }>>(
    `
      SELECT id, user_id, body
      FROM wall_posts
      WHERE id = $1
        AND status = 'active'
        AND (type <> 'dispo_rideaux_ouverts' OR expires_at > NOW())
      LIMIT 1
    `,
    [input.postId]
  )

  if (!post) {
    throw new Error('Annonce introuvable ou expiree')
  }

  const changed = await sql.query<Array<{ post_id: string }>>(
    input.liked
      ? 'INSERT INTO wall_post_likes (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING post_id'
      : 'DELETE FROM wall_post_likes WHERE post_id = $1 AND user_id = $2 RETURNING post_id',
    [post.id, user.id]
  )

  if (input.liked && changed.length > 0 && post.user_id !== user.id) {
    await notifyWallPostLiked(post, user.id)
  }

  const [{ count }] = await sql.query<Array<{ count: string | number }>>(
    'SELECT COUNT(*) AS count FROM wall_post_likes WHERE post_id = $1',
    [post.id]
  )

  return { liked: input.liked, likeCount: Number(count) }
}

export async function addWallComment(input: {
  postId: string
  body: string
}) {
  const user = await requireCurrentUser()
  const body = normalizeBody(input.body, 300, 'Commentaire')

  await enforceMemberContent({
    actorUserId: user.id,
    surface: 'wall_comment',
    content: body
  })

  const [{ count }] = await sql.query<Array<{ count: string | number }>>(
    `
      SELECT COUNT(*) AS count
      FROM wall_comments
      WHERE user_id = $1
        AND created_at >= NOW() - INTERVAL '1 hour'
        AND status <> 'removed'
    `,
    [user.id]
  )

  if (Number(count || 0) >= 20) {
    throw new Error('Limite atteinte : 20 commentaires par heure')
  }

  const [post] = await sql.query<Array<{ id: string; status: WallStatus }>>(
    `
      SELECT id, status
      FROM wall_posts
      WHERE id = $1
        AND status = 'active'
        AND (type <> 'dispo_rideaux_ouverts' OR expires_at > NOW())
      LIMIT 1
    `,
    [input.postId]
  )

  if (!post) {
    throw new Error("Annonce introuvable ou expiree")
  }

  const moderation = await evaluateWallModeration(body)
  const status: WallStatus = moderation.held ? 'hidden' : 'active'

  const [comment] = await sql.query<Array<{ id: string; status: WallStatus }>>(
    `
      INSERT INTO wall_comments (post_id, user_id, body, status)
      VALUES ($1, $2, $3, $4)
      RETURNING id, status
    `,
    [input.postId, user.id, body, status]
  )

  if (moderation.held) {
    await queueWallModeration({
      sourceType: 'wall_comment',
      sourceId: comment.id,
      userId: user.id,
      severity: moderation.severity,
      reason: 'Mot-cle detecte dans un commentaire du mur',
      matchedKeywords: moderation.keywords,
      excerpt: excerptText(body),
      metadata: { postId: input.postId, score: moderation.score }
    })
  }

  return { success: true, commentId: comment.id, status: comment.status }
}

async function reportWallTarget(input: {
  targetType: 'post' | 'comment'
  targetId: string
  reason?: string
}) {
  const user = await requireCurrentUser()

  await sql.query(
    `
      INSERT INTO wall_reports (target_type, target_id, reporter_id, reason)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (target_type, target_id, reporter_id) DO NOTHING
    `,
    [input.targetType, input.targetId, user.id, input.reason?.trim() || null]
  )

  const [{ count }] = await sql.query<Array<{ count: string | number }>>(
    `
      SELECT COUNT(*) AS count
      FROM wall_reports
      WHERE target_type = $1
        AND target_id = $2
    `,
    [input.targetType, input.targetId]
  )

  const reportCount = Number(count || 0)
  const sourceType: WallSourceType = input.targetType === 'post'
    ? 'wall_post'
    : 'wall_comment'
  const tableName = input.targetType === 'post' ? 'wall_posts' : 'wall_comments'
  const [target] = await sql.query<Array<{ user_id: string }>>(
    `SELECT user_id FROM ${tableName} WHERE id = $1 LIMIT 1`,
    [input.targetId]
  )

  if (!target) {
    throw new Error('Contenu introuvable')
  }

  const hidden = reportCount >= 3
  if (hidden) {
    await sql.query(
      `UPDATE ${tableName} SET status = 'hidden' WHERE id = $1`,
      [input.targetId]
    )
  }

  await queueWallModeration({
    sourceType,
    sourceId: input.targetId,
    userId: target.user_id,
    severity: hidden ? 'medium' : 'low',
    reason: input.reason?.trim() || 'Signalement membre',
    matchedKeywords: [],
    excerpt: null,
    metadata: {
      reportCount,
      reporterId: user.id,
      autoHidden: hidden
    }
  })

  return { success: true, hidden, reportCount }
}

export async function reportWallPost(input: {
  postId: string
  reason?: string
}) {
  return reportWallTarget({
    targetType: 'post',
    targetId: input.postId,
    reason: input.reason
  })
}

export async function reportWallComment(input: {
  commentId: string
  reason?: string
}) {
  return reportWallTarget({
    targetType: 'comment',
    targetId: input.commentId,
    reason: input.reason
  })
}

export async function removeOwnWallPost(input: {
  postId: string
}) {
  const user = await requireCurrentUser()
  const [post] = await sql.query<Array<{ user_id: string }>>(
    `SELECT user_id FROM wall_posts WHERE id = $1 LIMIT 1`,
    [input.postId]
  )

  if (!post) {
    throw new Error('Annonce introuvable')
  }

  if (post.user_id !== user.id && user.role !== 'admin') {
    throw new Error("Seul l'auteur peut supprimer cette annonce")
  }

  await sql.query(
    `
      UPDATE wall_posts
      SET status = 'removed',
          updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
    `,
    [input.postId]
  )

  return { success: true }
}
