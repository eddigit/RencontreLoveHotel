/** True when the site runs as an installed app (home-screen icon), not in a browser tab. */
export function isInstalledApp () {
  if (typeof window === 'undefined') return false
  const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  return iosStandalone || window.matchMedia('(display-mode: standalone)').matches
}

export const RETURN_TO_APP_PARAM = 'retour'
export const RETURN_TO_APP_VALUE = 'application'

/**
 * Google sign-in leaves the site, so an installed app hands it to the phone's
 * in-app browser. The marker lets the landing page tell the member how to get
 * back to the app.
 */
export function googleCallbackUrl () {
  return isInstalledApp() ? `/discover?${RETURN_TO_APP_PARAM}=${RETURN_TO_APP_VALUE}` : '/discover'
}
