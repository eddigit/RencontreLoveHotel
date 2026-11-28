/**
 * The three appearances. `dark` is the site as written (shown as "Nuit");
 * Ivoire and Blanc are applied by app/themes.css.
 */
export const SITE_THEMES = [
  { id: 'dark', label: 'Nuit', color: '#0d0e11', chrome: '#101115' },
  { id: 'ivoire', label: 'Ivoire', color: '#f1e9d8', chrome: '#ece3cf' },
  { id: 'blanc', label: 'Blanc', color: '#ffffff', chrome: '#fafaf9' }
] as const

export const SITE_THEME_IDS = SITE_THEMES.map(theme => theme.id)

/**
 * Colour of the browser and phone status bar: the top edge of the header, so
 * the bar and the header read as one surface.
 */
export function themeColor (theme: string | undefined) {
  return SITE_THEMES.find(option => option.id === theme)?.chrome ?? SITE_THEMES[0].chrome
}
