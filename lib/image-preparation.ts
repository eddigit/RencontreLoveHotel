'use client'

/**
 * Prépare une photo dans le navigateur avant l'envoi : quel que soit son poids
 * ou ses dimensions d'origine, elle est redimensionnée et recompressée en JPEG
 * pour tenir sous la limite d'envoi. Les photos déjà légères dans un format
 * accepté partent telles quelles.
 */

export const DEFAULT_UPLOAD_TARGET_BYTES = 3 * 1024 * 1024
export const DEFAULT_MAX_DIMENSION = 2560

const PASS_THROUGH_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const QUALITIES = [0.88, 0.8, 0.72, 0.64]
const SCALE_STEPS = [1, 0.8, 0.64, 0.5, 0.4]

export class ImagePreparationError extends Error {}

export function isHeicFile(file: File) {
  return (
    /^image\/hei[cf](-sequence)?$/i.test(file.type) ||
    /\.hei[cf]$/i.test(file.name)
  )
}

type DecodedImage = {
  source: CanvasImageSource
  width: number
  height: number
  release: () => void
}

async function decodeWithBitmap(file: File): Promise<DecodedImage | null> {
  if (typeof createImageBitmap !== 'function') return null
  try {
    const bitmap = await createImageBitmap(file, {
      imageOrientation: 'from-image'
    } as ImageBitmapOptions)
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      release: () => bitmap.close()
    }
  } catch {
    return null
  }
}

async function decodeWithImageElement(
  file: File
): Promise<DecodedImage | null> {
  if (
    typeof Image === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  )
    return null
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.decoding = 'async'
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('decode'))
      image.src = url
    })
    if (!image.naturalWidth || !image.naturalHeight) {
      URL.revokeObjectURL(url)
      return null
    }
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      release: () => URL.revokeObjectURL(url)
    }
  } catch {
    URL.revokeObjectURL(url)
    return null
  }
}

function unreadableMessage(file: File) {
  if (isHeicFile(file)) {
    return 'Cette photo HEIC n’a pas pu être lue par votre navigateur. Sur iPhone, ouvrez Réglages › Appareil photo › Formats et choisissez « Le plus compatible », ou envoyez la photo depuis Safari.'
  }
  return 'Ce fichier n’est pas une image lisible. Choisissez une photo (JPG, PNG, WebP ou HEIC).'
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  quality: number
): Promise<Blob | null> {
  return new Promise(resolve => {
    try {
      canvas.toBlob(blob => resolve(blob), 'image/jpeg', quality)
    } catch {
      resolve(null)
    }
  })
}

function jpegName(name: string) {
  const base = name.replace(/\.[^./\\]+$/, '').trim() || 'photo'
  return `${base}.jpg`
}

export async function prepareImageForUpload(
  file: File,
  {
    maxBytes = DEFAULT_UPLOAD_TARGET_BYTES,
    maxDimension = DEFAULT_MAX_DIMENSION
  }: { maxBytes?: number; maxDimension?: number } = {}
): Promise<File> {
  if (
    PASS_THROUGH_TYPES.has(file.type) &&
    file.size > 0 &&
    file.size <= maxBytes
  ) {
    return file
  }

  const decoded =
    (await decodeWithBitmap(file)) ?? (await decodeWithImageElement(file))
  if (!decoded) throw new ImagePreparationError(unreadableMessage(file))

  try {
    if (typeof document === 'undefined') {
      throw new ImagePreparationError(unreadableMessage(file))
    }
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    if (!context) throw new ImagePreparationError(unreadableMessage(file))

    const baseScale = Math.min(
      1,
      maxDimension / Math.max(decoded.width, decoded.height)
    )

    for (const step of SCALE_STEPS) {
      const scale = baseScale * step
      canvas.width = Math.max(1, Math.round(decoded.width * scale))
      canvas.height = Math.max(1, Math.round(decoded.height * scale))
      // Fond blanc : le JPEG n'a pas de transparence (PNG détourés).
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.imageSmoothingEnabled = true
      context.imageSmoothingQuality = 'high'
      context.drawImage(decoded.source, 0, 0, canvas.width, canvas.height)

      for (const quality of QUALITIES) {
        const blob = await canvasToBlob(canvas, quality)
        if (blob && blob.size > 0 && blob.size <= maxBytes) {
          return new File([blob], jpegName(file.name), {
            type: 'image/jpeg',
            lastModified: Date.now()
          })
        }
      }
    }

    throw new ImagePreparationError(
      'La photo n’a pas pu être allégée. Essayez une autre photo.'
    )
  } finally {
    decoded.release()
  }
}
