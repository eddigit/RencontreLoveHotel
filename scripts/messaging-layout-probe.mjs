// Lisibilité de la messagerie (LHR-74) : dimensions réelles, jamais la seule présence d'une classe CSS.
// Même mesure que la surveillance de production (LHR-38, messagerie-mesure.mjs sur VPS2) : garder les deux alignées.
const URL_LONGUE = 'https://exemple.invalid/' + 'rideaux-ouverts-et-soiree-privee/'.repeat(7) + '?reference=' + 'a1b2c3d4e5'.repeat(8)
export const TEXTES = [
  'Bonsoir !',
  'Message fictif assez long pour occuper plusieurs lignes sur un téléphone, avec une fin que l’on doit pouvoir lire en entier sans faire glisser l’écran vers la droite. FIN.',
  'Premier paragraphe fictif.\n\nDeuxième paragraphe, un peu plus long, pour vérifier les retours à la ligne.\n\nTroisième et dernier paragraphe.',
  URL_LONGUE,
  'Anticonstitutionnellement'.repeat(9),
  'Accents : é è ê ë à ç ù œ Æ ñ ß — « guillemets », 100 % & <balise> 😀🎉❤️‍🔥👩‍❤️‍👨🏳️‍🌈 ' + '😀'.repeat(45)
]
export const NOM_LONG = 'photo-fictive-' + 'nom-de-fichier-interminable-'.repeat(3) + 'fin.jpg'

/** À exécuter une fois la conversation affichée. Fait défiler l'historique de haut en bas. */
export const mesurer = page => page.evaluate(async () => {
  const T = 1; const vw = document.documentElement.clientWidth; const vh = window.visualViewport?.height ?? innerHeight
  const log = document.querySelector('[role=log]'); const section = log.closest('section')
  const envoyer = section.querySelector('form button[type=submit]'); const saisie = section.querySelector('form input:not([type=file])')
  const bas = section.querySelector('form').parentElement
  const pause = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const accessible = el => { const r = el.getBoundingClientRect(); if (r.left < -T || r.right > vw + T || r.top < -T || r.bottom > vh + T) return false; const h = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); return !!h && (el.contains(h) || h.contains(el)) }
  const zone = log.getBoundingClientRect(); const lignes = [...log.querySelectorAll('[data-message-id]')]
  const horsEcran = []; const masques = []; const largeurs = []
  for (const ligne of lignes) {
    const bulle = ligne.lastElementChild; const b = bulle.getBoundingClientRect(); largeurs.push(Math.round(b.width))
    if (b.left < Math.max(0, zone.left) - T || b.right > Math.min(vw, zone.right) + T) horsEcran.push(Math.round(b.right))
    const w = document.createTreeWalker(bulle, NodeFilter.SHOW_TEXT); let coupe = false
    while (w.nextNode()) {
      if (!w.currentNode.data.trim() || w.currentNode.parentElement.closest('.sr-only')) continue
      const r = document.createRange(); r.selectNodeContents(w.currentNode)
      for (const x of r.getClientRects()) if (x.width && (x.left < b.left - T || x.right > b.right + T || x.right > vw + T)) coupe = true
      const p = w.currentNode.parentElement; const s = getComputedStyle(p)
      if (s.overflowX !== 'visible' && s.display !== 'inline' && p.scrollWidth > p.clientWidth + T) coupe = true
    }
    if (coupe) masques.push(Math.round(b.width))
  }
  // Dernière bulle : entièrement au-dessus de la barre de saisie quand on est en bas.
  log.style.scrollBehavior = 'auto'; log.scrollTop = log.scrollHeight; await pause()
  const derniere = lignes.at(-1)?.lastElementChild.getBoundingClientRect(); const barre = bas.getBoundingClientRect()
  const entete = section.firstElementChild.getBoundingClientRect()
  return {
    ecran: vw, conversation: Math.round(section.getBoundingClientRect().width), bulles: lignes.length, plusLarge: Math.max(0, ...largeurs),
    horsEcran: horsEcran.length, texteCoupe: masques.length,
    defilementLateral: log.scrollWidth > log.clientWidth + T || document.documentElement.scrollWidth > vw + T || [section, section.parentElement].some(e => e.scrollWidth > e.clientWidth + T),
    envoyer: accessible(envoyer), droiteEnvoyer: Math.round(envoyer.getBoundingClientRect().right), saisie: accessible(saisie),
    derniereMasquee: derniere ? derniere.bottom > barre.top + T : false, enteteVisible: entete.top >= -T && entete.right <= vw + T
  }
})

export const defauts = m => [
  !m.bulles && 'aucun message affiché', m.conversation > m.ecran + 1 && `conversation de ${m.conversation} px pour un écran de ${m.ecran} px`,
  m.horsEcran && `${m.horsEcran} bulle(s) hors écran sur ${m.bulles}`, m.texteCoupe && `${m.texteCoupe} message(s) au texte coupé`,
  m.defilementLateral && 'défilement horizontal', !m.envoyer && 'bouton Envoyer inaccessible', !m.saisie && 'champ de saisie inaccessible',
  m.derniereMasquee && 'dernier message caché par la barre de saisie', !m.enteteVisible && 'en-tête hors écran'
].filter(Boolean)
