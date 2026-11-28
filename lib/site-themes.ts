/**
 * The three appearances. `dark` is the site as written (shown as "Nuit");
 * Ivoire and Blanc are applied by app/themes.css.
 */
export const SITE_THEMES = [
  { id: 'dark', label: 'Nuit', color: '#0d0e11' },
  { id: 'ivoire', label: 'Ivoire', color: '#f1e9d8' },
  { id: 'blanc', label: 'Blanc', color: '#ffffff' }
] as const

export const SITE_THEME_IDS = SITE_THEMES.map(theme => theme.id)

export function themeColor (theme: string | undefined) {
  return SITE_THEMES.find(option => option.id === theme)?.color ?? SITE_THEMES[0].color
}
