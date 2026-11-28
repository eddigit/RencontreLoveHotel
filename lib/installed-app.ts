'use client'

import { useEffect, useState } from 'react'

/** True when the site runs as an installed app (home-screen icon), not in a browser tab. */
export function isInstalledApp () {
  if (typeof window === 'undefined') return false
  const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  return iosStandalone || window.matchMedia('(display-mode: standalone)').matches
}

/**
 * True inside the app installed on an iPhone or iPad. There, Google sign-in
 * opens in a separate iOS window whose session never reaches the app, so
 * members must sign in with Google in Safari before installing.
 */
export function useIosInstalledApp () {
  const [value, setValue] = useState(false)
  useEffect(() => {
    setValue(isInstalledApp() && /iPhone|iPad|iPod/i.test(window.navigator.userAgent))
  }, [])
  return value
}
