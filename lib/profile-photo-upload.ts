'use client'

import { upload } from '@vercel/blob/client'
import {
  validateImageUploadFile,
  type AllowedImageType
} from '@/lib/upload-validation'
import {
  ImagePreparationError,
  prepareImageForUpload
} from '@/lib/image-preparation'

export type ProfilePhotoPurpose = 'avatar' | 'gallery'

type ProfilePhotoUploadResult = {
  success: true
  id?: string
  url: string
}

const CONFIRM_ATTEMPTS = 3

class RetryablePhotoError extends Error {}

export async function parsePhotoUploadResponse(
  response: Response
): Promise<ProfilePhotoUploadResult> {
  const responseText = await response.text()
  let result: Partial<ProfilePhotoUploadResult> & { error?: string } = {}

  if (responseText) {
    try {
      result = JSON.parse(responseText)
    } catch {
      result = {}
    }
  }

  if (!response.ok || !result.success || !result.url) {
    if (response.status === 413) {
      throw new Error(
        'Photo trop lourde. Réessayez : elle sera allégée automatiquement.'
      )
    }
    throw new Error(
      result.error ||
      "La photo n'a pas pu être envoyée. Vérifiez votre connexion et réessayez."
    )
  }

  return {
    success: true,
    id: result.id,
    url: result.url
  }
}

function readableUploadError(error: unknown) {
  const message = error instanceof Error ? error.message : ''
  const normalized = message.toLowerCase()

  if (
    normalized.includes('too large') ||
    normalized.includes('maximum size') ||
    normalized.includes('payload_too_large')
  ) {
    return 'Photo trop lourde. Réessayez : elle sera allégée automatiquement.'
  }
  if (
    normalized.includes('content type') ||
    normalized.includes('mime')
  ) {
    return 'Format photo non reconnu. Choisissez une autre photo.'
  }
  if (
    normalized.includes('failed to fetch') ||
    normalized.includes('network') ||
    normalized.includes('load failed')
  ) {
    return "La connexion a été interrompue pendant l'envoi. Vérifiez votre réseau et réessayez."
  }

  return message ||
    "La photo n'a pas pu être envoyée. Vérifiez votre connexion et réessayez."
}

function wait(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

// La confirmation est idempotente côté serveur (avatar : mise à jour ;
// galerie : la photo déjà enregistrée est renvoyée telle quelle), on peut
// donc la rejouer si le serveur a eu un incident passager.
async function confirmUploadedPhoto(
  purpose: ProfilePhotoPurpose,
  url: string
) {
  let lastError: unknown
  for (let attempt = 1; attempt <= CONFIRM_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch('/api/photos/client-upload', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ purpose, url })
      })
      if (response.status >= 500 && attempt < CONFIRM_ATTEMPTS) {
        throw new RetryablePhotoError(`HTTP ${response.status}`)
      }
      return await parsePhotoUploadResponse(response)
    } catch (error) {
      lastError = error
      const transient =
        error instanceof RetryablePhotoError || error instanceof TypeError
      if (!transient || attempt >= CONFIRM_ATTEMPTS) break
      await wait(400 * attempt)
    }
  }
  throw lastError
}

export async function uploadProfilePhoto({
  file,
  purpose,
  userId,
  onProgress
}: {
  file: File
  purpose: ProfilePhotoPurpose
  userId: string
  onProgress?: (percentage: number) => void
}): Promise<ProfilePhotoUploadResult> {
  let prepared: File
  try {
    prepared = await prepareImageForUpload(file)
  } catch (error) {
    if (error instanceof ImagePreparationError) throw error
    throw new Error(
      "La photo n'a pas pu être préparée. Essayez une autre photo."
    )
  }

  const validation = await validateImageUploadFile(prepared)
  if (!validation.ok) throw new Error(validation.error)

  try {
    const pathname = [
      'user-photos',
      encodeURIComponent(userId),
      `${Date.now()}-${crypto.randomUUID()}.${validation.extension}`
    ].join('/')
    const blob = await upload(pathname, prepared, {
      access: 'private',
      contentType: prepared.type as AllowedImageType,
      handleUploadUrl: '/api/photos/client-upload',
      clientPayload: JSON.stringify({ purpose }),
      onUploadProgress: progress => onProgress?.(Math.round(progress.percentage))
    })

    return await confirmUploadedPhoto(purpose, blob.url)
  } catch (error) {
    throw new Error(readableUploadError(error))
  }
}
