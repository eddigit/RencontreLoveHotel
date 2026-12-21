export type PartnerReport = { title: string; url: string }
export const reportKeyPrefix = 'channel:partner:'

// Keep only the video ID. Query parameters, tracking tokens, arbitrary
// iframe attributes and playlist parameters never enter the player.
export function youtubeVideoId(input: string): string | null {
  if (typeof input !== 'string' || input.length > 512) return null
  try {
    const url = new URL(input)
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null
    const site = url.hostname.replace(/^www\./, '')
    let id: string | null = null
    if (site === 'youtu.be') id = url.pathname.slice(1)
    if (['youtube.com', 'm.youtube.com', 'youtube-nocookie.com'].includes(site)) {
      id = url.pathname === '/watch' ? url.searchParams.get('v')
        : url.pathname.match(/^\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]+)\/?$/)?.[1] ?? null
    }
    return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null
  } catch { return null }
}

export function asReport(input: unknown): PartnerReport | null {
  if (!input || typeof input !== 'object') return null
  const { title, url } = input as Partial<PartnerReport>
  const id = url && youtubeVideoId(url)
  if (typeof title !== 'string' || !title.trim() || title.trim().length > 100 || !id) return null
  return { title: title.trim(), url: 'https://www.youtube.com/watch?v=' + id }
}

export function parseReport(raw: string | null): PartnerReport | null {
  if (!raw) return null
  try { return asReport(JSON.parse(raw)) } catch { return null }
}
