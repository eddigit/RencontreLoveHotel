export type CropArea = { x: number; y: number; width: number; height: number }

export const CROPPED_PHOTO_SIZE = 1280

/** Keeps the selection inside the picture: rounding must never add an empty border. */
export function clampCropArea(area: CropArea, width: number, height: number): CropArea {
  const side = Math.max(1, Math.min(Math.round(Math.min(area.width, area.height)), width, height))
  return {
    x: Math.min(Math.max(0, Math.round(area.x)), width - side),
    y: Math.min(Math.max(0, Math.round(area.y)), height - side),
    width: side,
    height: side
  }
}

/** Draws the selected square of an already decoded picture into a new JPEG file. */
export async function cropPhoto(image: HTMLImageElement, area: CropArea, name: string): Promise<File> {
  const crop = clampCropArea(area, image.naturalWidth, image.naturalHeight)
  const side = Math.min(CROPPED_PHOTO_SIZE, crop.width)
  const canvas = document.createElement('canvas')
  canvas.width = side
  canvas.height = side
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Le recadrage est indisponible dans ce navigateur.')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, side, side)
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, side, side)
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.9))
  if (!blob?.size) throw new Error('Le recadrage n’a pas abouti. Réessayez.')
  return new File([blob], `${name.replace(/\.[^./\\]+$/, '') || 'photo'}.jpg`, { type: 'image/jpeg', lastModified: Date.now() })
}
