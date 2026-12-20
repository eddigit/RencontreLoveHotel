// Store only a coarse hint, never a user agent. Tablets must not inflate phone reach.
export function pushDeviceKind (agent: string, touchPoints: number) {
  if (/iPad|Tablet|Kindle|Silk\//i.test(agent) || (/Macintosh/i.test(agent) && touchPoints > 1)) return 'tablet'
  if (/iPhone|Windows Phone|Android.*Mobile/i.test(agent)) return 'phone'
  if (/Android/i.test(agent)) return 'tablet'
  if (/Windows NT|Macintosh|X11|CrOS/i.test(agent)) return 'computer'
  return 'unknown'
}
