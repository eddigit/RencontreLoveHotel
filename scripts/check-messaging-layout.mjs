// Contrôle avant livraison (LHR-74) : affiche la vraie page de conversation dans un vrai navigateur,
// avec des messages fictifs, et mesure les bulles. Aucun réseau, aucune base, aucun membre.
// LAYOUT_ENGINES=chromium,webkit rend ces moteurs obligatoires ; sinon chromium obligatoire, webkit s'il est installé.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import postcss from 'postcss'
import tailwindcss from 'tailwindcss'
import loadConfig from 'tailwindcss/loadConfig.js'
import { readFileSync } from 'node:fs'
import * as playwright from 'playwright-core'
import { TEXTES, NOM_LONG, mesurer, defauts } from './messaging-layout-probe.mjs'

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..')
const WIDTHS = [[320, 568], [360, 800], [375, 812], [390, 844], [412, 915], [430, 932], [768, 1024], [1024, 768], [1280, 800], [1440, 900]]
const PIXEL = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="#565c68"/></svg>')

const messages = TEXTES.concat('').flatMap((content, i) => ['moi', 'autre'].map((sender_id, j) => ({
  id: `m${i}${j}`, sender_id, content, is_read: true, created_at: new Date(Date.UTC(2026, 0, 1, 12, i * 2 + j)).toISOString(),
  attachments: content ? [] : [{ url: PIXEL, media_type: 'image', file_name: NOM_LONG }, { url: '/fictif.mp4', media_type: 'video', file_name: NOM_LONG, size_bytes: 1000 }, { url: '/fictif.mp3', media_type: 'audio', file_name: NOM_LONG }]
})))
const summary = { id: 'c', other_user_id: 'autre', other_user_name: 'Pseudo-fictif-vraiment-très-très-long-pour-un-petit-écran', other_user_online: true, other_user_photo_verified: true }

// Seules les frontières de l'application (serveur, session, routeur) sont remplacées ; la page et ses styles sont les vrais.
const MOCKS = [
  [/^next-auth\/react$/, "const s={data:{user:{id:'moi',role:'user'}},status:'authenticated'};export const useSession=()=>s"],
  [/^next\/navigation$/, "const r={push(){},replace(){},refresh(){}};export const usePathname=()=>'/messages/c';export const useRouter=()=>r;export const useSearchParams=()=>new URLSearchParams()"],
  [/^next\/link$/, "import React from 'react';export default ({href,prefetch,...p})=>React.createElement('a',{href:String(href),...p})"],
  [/^next\/image$/, "import React from 'react';export default ({fill,priority,unoptimized,...p})=>React.createElement('img',p)"],
  [/^@\/contexts\/notification-context$/, 'const n={markResourceAsRead(){},markVoiceAsHeard(){}};export const useNotifications=()=>n'],
  [/^@\/contexts\/auth-context$/, "const a={user:{id:'moi'},isLoading:false};export const useAuth=()=>a"],
  [/conversation-thread$/, 'export const getConversationThread=async()=>window.__fil'],
  [/conversation-actions$/, `const vide=async()=>[];export const acknowledgeConversationMessageDelivery=vide,getConversationMessagesAfter=vide,getConversationMessagesBefore=vide,getConversationMessageReceipts=vide,markConversationMessagesAsRead=vide,sendMessage=vide;export const getConversationSummary=async()=>window.__fil.summary;export const getUserConversations=async()=>[{id:'c',other_user_id:'autre',other_user_name:window.__fil.summary.other_user_name,last_message:window.__fil.messages[7].content,last_message_date:null,other_user_avatar:null,has_unread_messages:true}]`],
  [/^@\/actions\/member-safety-actions$/, 'export const reportMember=async()=>{}'],
  [/^@\/actions\/member-activity-dates$/, 'export const getStaffMemberActivityDates=async()=>null']
]

async function bundle () {
  const { outputFiles } = await build({
    stdin: {
      contents: `import React,{Suspense} from 'react';import {createRoot} from 'react-dom/client';import Page from './app/messages/[id]/page.tsx';
        const params=Promise.resolve({id:'c'});createRoot(document.querySelector('main')).render(<Suspense><Page params={params}/></Suspense>)`,
      resolveDir: ROOT, loader: 'tsx'
    },
    bundle: true, write: false, format: 'iife', jsx: 'automatic', logLevel: 'error', tsconfig: join(ROOT, 'tsconfig.json'),
    define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}' },
    plugins: [{
      name: 'frontieres',
      setup (b) {
        MOCKS.forEach(([filter], index) => b.onResolve({ filter }, () => ({ path: String(index), namespace: 'factice' })))
        b.onLoad({ filter: /.*/, namespace: 'factice' }, ({ path }) => ({ contents: MOCKS[path][1], loader: 'js', resolveDir: ROOT }))
      }
    }]
  })
  return outputFiles[0].text
}

async function styles () {
  const config = loadConfig(join(ROOT, 'tailwind.config.ts'))
  const content = ['./app/messages/**/*.tsx', './components/**/*.{ts,tsx}', './lib/**/*.ts', './app/globals.css'].map(glob => join(ROOT, glob))
  const css = readFileSync(join(ROOT, 'app/globals.css'), 'utf8').replace(/@import url\([^)]*\);?/g, '')
  return (await postcss([tailwindcss({ ...config, content })]).process(css, { from: join(ROOT, 'app/globals.css') })).css
}

async function launch (name) {
  const own = existsSync(playwright[name].executablePath())
  if (own) return playwright[name].launch()
  return name === 'chromium' ? playwright.chromium.launch({ channel: 'chrome' }) : null
}

const required = (process.env.LAYOUT_ENGINES || 'chromium').split(',')
const [script, css] = await Promise.all([bundle(), styles()])
const html = `<!doctype html><html lang="fr" class="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body>
<div data-chat-thread="true" class="site-shell min-h-screen overflow-x-hidden bg-[#0d0e11] text-white"><div class="mx-auto grid min-h-screen w-full max-w-[1920px] gap-4 px-2 py-2 sm:px-3 lg:grid-cols-[220px_minmax(0,1fr)] lg:px-4 lg:py-4">
<aside class="hidden lg:flex"></aside><div data-site-panel class="min-w-0 overflow-hidden rounded-2xl border"><header style="height:52px"></header><main></main></div></div></div></body></html>`

async function controle (name) {
  const browser = await launch(name).catch(error => { throw new Error(`${name} ne démarre pas (${String(error.message).split('\n')[0]}). Installez Chrome ou lancez « npx playwright-core install ${name} ».`) })
  if (!browser) {
    if (required.includes(name)) throw new Error(`${name} absent : « npx playwright-core install ${name} ».`)
    console.log(`${name} : non installé, non contrôlé`)
    return 0
  }
  try {
    const failures = await Promise.all(WIDTHS.map(async ([width, height]) => {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 1100, isMobile: width < 1100 })
      const errors = []; page.on('pageerror', error => errors.push(error.message))
      await page.route('**/*', route => route.abort())
      await page.setContent(html, { waitUntil: 'domcontentloaded' })
      await page.evaluate(fil => { window.__fil = fil }, { messages, summary })
      await page.addScriptTag({ content: script })
      await page.locator('[data-message-id]').first().waitFor({ timeout: 10000 }).catch(() => { throw new Error(`page de conversation non affichée à ${width} px : ${errors[0] || 'aucun message'}`) })
      await page.waitForTimeout(300)
      const m = await mesurer(page); const d = defauts(m)
      console.log(`${d.length ? 'NON' : 'OK '} ${name} ${width} px : conversation ${m.conversation} px, ${m.horsEcran}/${m.bulles} bulle(s) hors écran${d.length ? ` — ${d.join(' ; ')}` : ''}`)
      return d.length
    }))
    return failures.filter(Boolean).length
  } finally { await browser.close() }
}

try {
  const total = (await Promise.all([...new Set([...required, 'chromium', 'webkit'])].map(controle))).reduce((a, b) => a + b, 0)
  if (total) { console.error(`Messagerie illisible sur ${total} format(s) : livraison refusée.`); process.exitCode = 1 }
} catch (error) { console.error(error.message); process.exitCode = 1 }
