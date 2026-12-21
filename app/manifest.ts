import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Joug Rencontre',
    short_name: 'Joug',
    description: 'Le cercle des rencontres, des sorties et des lieux partenaires.',
    lang: 'fr',
    // Opens on the member space; a signed-out visitor is sent to the login page.
    start_url: '/discover?source=application',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    categories: ['social', 'lifestyle'],
    background_color: '#0d0e11',
    theme_color: '#101115',
    icons: [
      { src: '/icons/joug-192.png?v=masque', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/joug-512.png?v=masque', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/joug-maskable-192.png?v=masque', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/joug-maskable-512.png?v=masque', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
    ],
    shortcuts: [
      { name: 'Mes messages', short_name: 'Messages', url: '/messages', icons: [{ src: '/icons/joug-192.png?v=masque', sizes: '192x192', type: 'image/png' }] },
      { name: 'Mon cercle', short_name: 'Cercle', url: '/discover', icons: [{ src: '/icons/joug-192.png?v=masque', sizes: '192x192', type: 'image/png' }] },
      { name: 'Événements', short_name: 'Événements', url: '/events', icons: [{ src: '/icons/joug-192.png?v=masque', sizes: '192x192', type: 'image/png' }] }
    ]
  }
}
