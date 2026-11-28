// Generates app/themes.css: the Ivoire and Blanc themes, as a layer over the
// hard-coded dark colours. The Nuit theme is the site as written; nothing here
// applies to it. Run `npm run themes` after adding colour classes; a test
// fails when the generated file is out of date.
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const palette = createRequire(import.meta.url)('tailwindcss/colors')
const PALETTE_NAMES = 'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose'

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..')
const OUTPUT = join(ROOT, 'app/themes.css')
const SOURCE_DIRS = ['app', 'components']

const GRAPHITE = { graphite: '20232a', 'graphite-hover': '2b3039', 'graphite-ink': 'efe3c7' }
const GROUND_HEXES = new Set(['0d0e11', '04070b', '0a0f15', '101113', '121317', '121318', '0d0e13', '101115'])
const BREAKPOINTS = { sm: 640, md: 768, lg: 1024, xl: 1280, '2xl': 1536 }
const PSEUDO = { hover: ':hover', focus: ':focus', 'focus-visible': ':focus-visible', 'focus-within': ':focus-within', active: ':active', disabled: ':disabled' }

const TOKEN = new RegExp(String.raw`(?<![\w\-/[.:])((?:[a-z0-9-]+(?:\[[^\]\s]*\])?:)*)(bg|text|border-[tblrxy]|border|ring|divide|outline|fill|stroke|from|via|to|shadow|decoration|caret)-(white|black|graphite-hover|graphite-ink|graphite|\[#[0-9a-fA-F]{3,8}\]|(?:${PALETTE_NAMES})-\d{2,3})(?:\/(\d+|\[[\d.]+\]))?(?![\w\-/[\]])`, 'g')

function walk (dir, files = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) walk(path, files)
    else if (/\.(tsx|ts)$/.test(name)) files.push(path)
  }
  return files
}

function parseColor (raw) {
  if (raw === 'white') return { hex: 'ffffff', embeddedAlpha: 1 }
  if (raw === 'black') return { hex: '000000', embeddedAlpha: 1 }
  if (GRAPHITE[raw]) return { hex: GRAPHITE[raw], embeddedAlpha: 1, graphite: raw }
  if (!raw.startsWith('[')) {
    const [name, shade] = raw.split('-')
    const value = palette[name]?.[shade]
    return value ? { hex: value.slice(1).toLowerCase(), embeddedAlpha: 1 } : null
  }
  let hex = raw.slice(2, -1).toLowerCase()
  if (hex.length === 3 || hex.length === 4) hex = hex.split('').map(c => c + c).join('')
  const embeddedAlpha = hex.length === 8 ? parseInt(hex.slice(6), 16) / 255 : 1
  return { hex: hex.slice(0, 6), embeddedAlpha }
}

function describe (hex) {
  const [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
  const lin = v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  const luminance = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
  const max = Math.max(r, g, b); const min = Math.min(r, g, b); const delta = max - min
  const lightness = (max + min) / 2
  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1))
  let hue = 0
  if (delta !== 0) {
    if (max === r) hue = ((g - b) / delta) % 6
    else if (max === g) hue = (b - r) / delta + 2
    else hue = (r - g) / delta + 4
    hue = (hue * 60 + 360) % 360
  }
  let family = 'neutral'
  if (saturation > 0.3 && delta > 0.15) {
    if (hue >= 16 && hue <= 62) family = 'gold'
    else if (hue >= 300 && hue < 350) family = 'pink'
    else if (hue >= 110 && hue <= 175) family = 'green'
    else if (hue < 16 || hue >= 350) family = 'red'
    else if (hue >= 255 && hue < 300) family = 'purple'
    else if (hue >= 185 && hue < 255) family = 'blue'
  }
  return { luminance, saturation, family }
}

const alphaText = a => (a >= 0.995 ? '' : ` / ${Number(a.toFixed(3))}`)
const tone = (name, a = 1) => `rgb(var(--jt-${name})${alphaText(a)})`

/** Returns the light-theme value for one colour use, or null to leave it as written. */
function lightValue (kind, color, alpha) {
  const { hex, graphite } = color
  const { luminance, family } = describe(hex)
  const neutralish = family === 'neutral' || family === 'purple'

  if (kind === 'text' || kind === 'fill' || kind === 'stroke' || kind === 'decoration' || kind === 'caret') {
    if (graphite === 'graphite-ink') return tone('ink', alpha)
    if (luminance < 0.12) return null
    if (family === 'gold') return tone('gold', alpha < 0.6 ? 0.8 : 1)
    if (family === 'pink') return tone('pink')
    if (family === 'green') return tone('green')
    if (family === 'red') return tone('red')
    if (family === 'blue') return tone('blue')
    if (hex === 'ffffff') return alpha >= 0.78 ? tone('ink') : tone('muted')
    return luminance > 0.75 && alpha >= 0.78 ? tone('ink') : tone('muted')
  }

  if (kind === 'bg') {
    if (hex === 'ffffff') return alpha < 0.5 ? tone('veil', Math.min(alpha, 0.12)) : null
    if (hex === '000000') return alpha < 0.5 ? tone('veil', alpha * 0.3) : null
    if (graphite === 'graphite') return tone('soft', alpha)
    if (graphite === 'graphite-hover') return tone('soft2', alpha)
    if (luminance >= 0.2) return null
    if (family === 'purple') return alpha < 0.6 ? tone('soft', Math.max(alpha, 0.5)) : null
    if (!neutralish) return alpha < 0.6 ? tone(family, 0.1) : null
    if (GROUND_HEXES.has(hex)) return tone('ground', alpha)
    return tone(luminance <= 0.014 ? 'surface' : 'soft', alpha)
  }

  if (kind === 'border' || kind === 'ring' || kind === 'divide' || kind === 'outline') {
    if (hex === 'ffffff') return alpha >= 0.995 ? tone('ink') : tone('veil', Math.min(alpha + 0.08, 0.3))
    if (family === 'gold') return tone('goldline', alpha)
    if (family === 'pink' || family === 'red' || family === 'green' || family === 'blue') return luminance < 0.12 ? tone('line') : null
    if (luminance < 0.35) return tone('line', alpha >= 0.3 ? 1 : alpha * 2)
    return tone('ink', alpha)
  }

  if (kind === 'shadow') return hex === '000000' ? tone('ink', alpha * 0.3) : null

  if (kind === 'from' || kind === 'via' || kind === 'to') {
    if (hex === '000000' || family !== 'neutral' || luminance >= 0.2) return null
    return tone(GROUND_HEXES.has(hex) ? 'ground' : 'surface', alpha)
  }
  return null
}

/** A solid dark or saturated surface whose content keeps the dark-theme colours. */
function isIsland (kind, color, alpha) {
  const { luminance, family } = describe(color.hex)
  if (kind === 'from' || kind === 'via' || kind === 'to') {
    return luminance < 0.2 && alpha >= 0.3 && (color.hex === '000000' || family !== 'neutral')
  }
  if (kind !== 'bg') return false
  if (color.hex === '000000') return alpha >= 0.5
  if (family === 'neutral' || family === 'gold') return false
  if (luminance < 0.2) return alpha >= 0.6
  return alpha >= 0.85 && luminance < 0.4
}

function declaration (kind, value) {
  if (kind === 'text') return `color: ${value}`
  if (kind === 'bg') return `background-color: ${value}`
  if (kind === 'border' || kind === 'divide') return `border-color: ${value}`
  if (kind.startsWith('border-')) {
    const sides = { t: ['top'], b: ['bottom'], l: ['left'], r: ['right'], x: ['left', 'right'], y: ['top', 'bottom'] }[kind.slice(7)]
    return sides.map(side => `border-${side}-color: ${value}`).join('; ')
  }
  if (kind === 'ring') return `--tw-ring-color: ${value}`
  if (kind === 'outline') return `outline-color: ${value}`
  if (kind === 'fill') return `fill: ${value}`
  if (kind === 'stroke') return `stroke: ${value}`
  if (kind === 'decoration') return `text-decoration-color: ${value}`
  if (kind === 'caret') return `caret-color: ${value}`
  if (kind === 'shadow') return `--tw-shadow-color: ${value}; --tw-shadow: var(--tw-shadow-colored)`
  if (kind === 'from') return `--tw-gradient-from: ${value} var(--tw-gradient-from-position)`
  if (kind === 'to') return `--tw-gradient-to: ${value} var(--tw-gradient-to-position)`
  if (kind === 'via') return `--tw-gradient-stops: var(--tw-gradient-from), ${value} var(--tw-gradient-via-position), var(--tw-gradient-to)`
  return null
}

const escapeClass = name => name.replace(/[^a-zA-Z0-9_-]/g, char => `\\${char}`)

/** Builds the selector for a class with its Tailwind variants, or null when a variant is not supported. */
function selectorFor (token, variants, kind) {
  let selector = `.${escapeClass(token)}`
  let media = null
  let prefix = ''
  for (const variant of variants) {
    if (BREAKPOINTS[variant]) media = BREAKPOINTS[variant]
    else if (PSEUDO[variant]) selector += PSEUDO[variant]
    else if (variant === 'placeholder') selector += '::placeholder'
    else if (variant === 'group-hover') prefix = '.group:hover '
    else if (variant === 'last') selector += ':last-child'
    else if (variant === 'first') selector += ':first-child'
    else if (variant === 'aria-pressed' || variant === 'aria-selected' || variant === 'aria-checked') selector += `[${variant}="true"]`
    else if (variant === 'file') selector += '::file-selector-button'
    else if (/^(data|aria)-\[[\w-]+=[\w-]+\]$/.test(variant)) {
      const [, type, key, value] = variant.match(/^(data|aria)-\[([\w-]+)=([\w-]+)\]$/)
      selector += `[${type}-${key}="${value}"]`
    } else return null
  }
  if (kind === 'divide') selector += ' > :not([hidden]) ~ :not([hidden])'
  return { selector: prefix + selector, media }
}

function collect () {
  const uses = new Map()
  for (const dir of SOURCE_DIRS) {
    for (const file of walk(join(ROOT, dir))) {
      const text = readFileSync(file, 'utf8')
      for (const match of text.matchAll(TOKEN)) {
        const [token, variantText, rawKind, rawColor, rawAlpha] = match
        if (!uses.has(token)) uses.set(token, { token, variantText, rawKind, rawColor, rawAlpha })
      }
    }
  }
  return [...uses.values()].sort((a, b) => a.token.localeCompare(b.token))
}

const THEME_SCOPE = 'html:is(.ivoire, .blanc)'

const HEAD = `/* GENERATED by scripts/build-light-themes.mjs — do not edit by hand. Run: npm run themes */

html.ivoire {
  --jt-ground: 241 233 216; --jt-surface: 251 247 238; --jt-soft: 230 219 197; --jt-soft2: 220 207 180;
  --jt-rail: 236 227 207; --jt-line: 213 198 168; --jt-ink: 28 26 23; --jt-muted: 95 90 80; --jt-veil: 28 26 23;
  --jt-gold: 110 82 23; --jt-goldline: 168 134 62; --jt-pink: 163 18 79; --jt-green: 15 107 63; --jt-red: 155 28 28; --jt-blue: 26 82 140;
  --background: 41 47% 90%; --foreground: 36 10% 10%; --card: 42 62% 96%; --card-foreground: 36 10% 10%;
  --popover: 42 62% 96%; --popover-foreground: 36 10% 10%; --primary: 41 65% 26%; --primary-foreground: 42 62% 96%;
  --secondary: 40 40% 84%; --secondary-foreground: 36 10% 10%; --muted: 40 40% 84%; --muted-foreground: 40 9% 34%;
  --accent: 40 39% 78%; --accent-foreground: 36 10% 10%; --border: 40 35% 75%; --input: 40 35% 75%; --ring: 41 65% 26%;
}

html.blanc {
  --jt-ground: 255 255 255; --jt-surface: 245 245 243; --jt-soft: 235 235 232; --jt-soft2: 222 222 218;
  --jt-rail: 250 250 249; --jt-line: 226 226 222; --jt-ink: 20 20 20; --jt-muted: 92 92 88; --jt-veil: 20 20 20;
  --jt-gold: 110 82 23; --jt-goldline: 168 134 62; --jt-pink: 163 18 79; --jt-green: 15 107 63; --jt-red: 155 28 28; --jt-blue: 26 82 140;
  --background: 0 0% 100%; --foreground: 0 0% 8%; --card: 60 9% 96%; --card-foreground: 0 0% 8%;
  --popover: 0 0% 100%; --popover-foreground: 0 0% 8%; --primary: 41 65% 26%; --primary-foreground: 0 0% 100%;
  --secondary: 60 7% 92%; --secondary-foreground: 0 0% 8%; --muted: 60 7% 92%; --muted-foreground: 60 2% 35%;
  --accent: 60 6% 86%; --accent-foreground: 0 0% 8%; --border: 60 6% 88%; --input: 60 6% 88%; --ring: 41 65% 26%;
}

${THEME_SCOPE} {
  color-scheme: light;
  background: rgb(var(--jt-ground));
  --joug-gold-edge: linear-gradient(90deg, transparent 12%, rgb(var(--jt-goldline) / 0.75) 50%, transparent 88%) center bottom / 100% 1px no-repeat;
  --joug-graphite-light: radial-gradient(ellipse 52% 150% at 52% -22%, rgb(var(--jt-goldline) / 0.34), transparent 78%);
  --joug-gold-light: radial-gradient(ellipse 4rem 125% at 0% 50%, rgb(214 188 135 / 0.45), transparent 85%);
}

${THEME_SCOPE} body { background: rgb(var(--jt-ground)); color: rgb(var(--jt-ink)); }
`

function build () {
  const rules = []
  const byMedia = new Map()
  const islands = new Set(['[class*="bg-[linear-gradient"]', '[class*="bg-[radial-gradient"]', '[data-theme-island]', '.gradient-bg', '.profile-gradient', '.card-gradient', '.profile-card', '.live-badge'])
  const skipped = []

  for (const use of collect()) {
    const color = parseColor(use.rawColor)
    if (!color) continue
    const alpha = (use.rawAlpha ? (use.rawAlpha.startsWith('[') ? Number(use.rawAlpha.slice(1, -1)) : Number(use.rawAlpha) / 100) : 1) * color.embeddedAlpha
    const variants = use.variantText ? use.variantText.slice(0, -1).split(/:(?![^[]*\])/) : []
    if (variants.length === 0 && isIsland(use.rawKind, color, alpha)) islands.add(`[class~="${use.token}"]`)
    const value = lightValue(use.rawKind === 'border' || use.rawKind.startsWith('border-') ? 'border' : use.rawKind, color, alpha)
    if (!value) continue
    const target = selectorFor(use.token, variants, use.rawKind)
    const body = declaration(variants.includes('placeholder') && use.rawKind === 'text' ? 'text' : use.rawKind, value)
    if (!target || !body) { skipped.push(use.token); continue }
    const rule = `${THEME_SCOPE} ${target.selector} { ${body} }`
    if (target.media) {
      if (!byMedia.has(target.media)) byMedia.set(target.media, [])
      byMedia.get(target.media).push(rule)
    } else rules.push(rule)
  }

  const islandList = [...islands].sort().join(',\n  ')
  const islandBlock = `/* Surfaces that stay dark or saturated keep the Nuit colours for what they contain. */
${THEME_SCOPE} :is(
  ${islandList}
) {
  --jt-ground: 13 14 17; --jt-surface: 25 27 32; --jt-soft: 32 35 42; --jt-soft2: 43 48 57; --jt-rail: 16 17 19;
  --jt-line: 73 65 54; --jt-ink: 241 238 232; --jt-muted: 201 199 194; --jt-veil: 255 255 255;
  --jt-gold: 214 188 135; --jt-goldline: 214 188 135; --jt-pink: 255 59 139; --jt-green: 148 255 201; --jt-red: 255 179 178; --jt-blue: 125 211 252;
}
`
  const mediaBlocks = [...byMedia.entries()].sort((a, b) => a[0] - b[0])
    .map(([width, list]) => `@media (min-width: ${width}px) {\n  ${list.join('\n  ')}\n}`)
  const css = [HEAD, islandBlock, rules.join('\n'), ...mediaBlocks, ''].join('\n')
  return { css, skipped, count: rules.length + [...byMedia.values()].flat().length }
}

const { css, skipped, count } = build()
if (process.argv.includes('--check')) {
  const current = (() => { try { return readFileSync(OUTPUT, 'utf8') } catch { return '' } })()
  if (current !== css) {
    console.error('app/themes.css is out of date. Run: npm run themes')
    process.exit(1)
  }
} else {
  writeFileSync(OUTPUT, css)
  console.log(`themes.css: ${count} rules, ${skipped.length} skipped${skipped.length ? ` (${skipped.join(', ')})` : ''}`)
}
