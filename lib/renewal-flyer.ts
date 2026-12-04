export const RENEWAL_FLYER = {
  url: '/joug-retour-au-cercle.jpg',
  mediaType: 'image' as const,
  fileName: 'Love Hotel Rencontre devient Joug Rencontre.jpg',
  mimeType: 'image/jpeg',
  sizeBytes: 78735
}

export function renewalEmailHtml(paragraphs: string, siteUrl: string, preferencesUrl: string) {
  const image = new URL(RENEWAL_FLYER.url, siteUrl).href
  return `<!doctype html><html lang="fr"><body style="margin:0;background:#101115">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#101115"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#191b20" style="max-width:600px;color:#f3f0e9;font:16px/1.6 Arial,sans-serif">
<tr><td><img width="600" src="${image}" alt="Joug — Love Hotel Rencontre devient Joug Rencontre" style="display:block;width:100%;height:auto"></td></tr>
<tr><td style="padding:28px">${paragraphs}
<p style="margin:24px 0"><a href="${siteUrl}" style="display:inline-block;background:#dfc68b;color:#101115;padding:12px 20px;border-radius:8px;text-decoration:none">Retrouver mon cercle</a></p>
<p style="font-size:13px;color:#cbc7c0">Vous recevez les actualités de Joug Rencontre avec votre accord. <a href="${preferencesUrl}" style="color:#dfc68b">Gérer mon abonnement aux actualités</a></p>
</td></tr></table></td></tr></table></body></html>`
}
