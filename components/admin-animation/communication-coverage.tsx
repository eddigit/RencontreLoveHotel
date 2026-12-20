import type { CommunicationCoverage as Coverage } from '@/lib/communication-coverage'

function Metric({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className='rounded-2xl border border-white/10 bg-white/[0.035] p-4'>
      <p className='break-words text-xs font-bold uppercase tracking-wide text-[#d6bc87]'>{label}</p>
      <p className='mt-2 text-2xl font-black text-white'>{value.toLocaleString('fr-FR')}</p>
      {hint ? <p className='mt-1 text-xs leading-5 text-white/55'>{hint}</p> : null}
    </div>
  )
}

export function CommunicationCoverage({ coverage }: { coverage: Coverage }) {
  const n = (value: number) => value.toLocaleString('fr-FR')
  const share = coverage.activeMembers ? (coverage.unionMembers / coverage.activeMembers).toLocaleString('fr-FR', { style: 'percent', maximumFractionDigits: 2 }) : '—'
  return (
    <section aria-labelledby='communication-coverage-title' className='rounded-3xl border border-[#d6bc87]/30 bg-[#191819] p-5 text-white sm:p-6'>
      <h3 id='communication-coverage-title' className='text-lg font-bold'>Membres joignables hors de Joug</h3>
      <p className='mt-2 text-sm text-white/75'><strong className='mr-2 text-3xl text-[#d6bc87]'>{n(coverage.unionMembers)} / {n(coverage.activeMembers)}</strong>
        {share} des comptes actifs, sans doublons, hors expéditeur et comptes bannis
      </p>
      <div className='mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4'>
        <Metric label='Notifications' value={coverage.pushMembers} hint={`Dont ${n(coverage.pushPhoneMembers)} sur téléphone identifié`} />
        <Metric label='E-mail' value={coverage.emailMembers} hint='Accord de campagne confirmé et adresse vérifiée, non bloquée' />
        <Metric label='Les deux' value={coverage.bothMembers} hint='Déjà inclus dans le total' />
        <Metric label='Aucun des deux' value={coverage.neitherMembers} hint='Messagerie interne uniquement' />
      </div>
      <div className='mt-4 space-y-1 text-sm text-white/75'>
        <p>Réponses à la fenêtre · <strong>{n(coverage.promptResponses)}</strong> · Activations en attente · <strong>{n(coverage.pendingActivations)}</strong></p>
        <p>Appareils abonnés · {n(coverage.pushDevices)} · Comptes avec appareil de type inconnu · {n(coverage.pushLegacyMembers)}</p>
        <p>Accords e-mail à vérifier, exclus du calcul e-mail · {n(coverage.consentReviewExcluded)}</p>
      </div>
    </section>
  )
}
