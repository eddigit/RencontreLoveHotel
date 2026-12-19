import type { AnimationHistory } from '@/actions/animation-actions'
import { relaunch } from '@/lib/member-relaunch'
import { ANIMATION_AUDIENCES, findAnimationTemplate } from '@/lib/animation-templates'

const dateFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Paris' })
const count = (value: number) => value.toLocaleString('fr-FR')

export function AnimationHistoryList ({ history }: { history: AnimationHistory | null }) {
  return (
    <section aria-labelledby='animation-history-heading' className='rounded-2xl border border-white/10 bg-white/[.04] p-5'>
      <h3 id='animation-history-heading' className='mb-4 text-lg font-bold'>Envois précédents</h3>
      {!history || !history.available ? (
        <p role='status' className='text-sm text-white/70'>L’historique n’est pas disponible pour le moment (la table d’historique n’est peut-être pas encore installée).</p>
      ) : history.entries.length === 0 ? (
        <p className='text-sm text-white/70'>Aucun envoi pour l’instant.</p>
      ) : (
        <ol className='space-y-3'>
          {history.entries.map(entry => {
            const template = findAnimationTemplate(entry.templateId)
            const audience = ANIMATION_AUDIENCES.find(item => item.id === entry.audience)
            return (
              <li key={entry.id} className='rounded-xl border border-white/10 p-4'>
                <div className='flex flex-wrap items-baseline justify-between gap-2'>
                  <p className='font-semibold'>{entry.templateId === relaunch.id ? 'Relance des membres' : template?.label ?? entry.templateId} · {audience?.label ?? entry.audience}</p>
                  <time dateTime={entry.createdAt} className='text-sm text-white/65'>{dateFormat.format(new Date(entry.createdAt))}</time>
                </div>
                <p className='mt-1 break-words text-sm text-white/75'>« {entry.title} »</p>
                <ul className='mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm'>
                  {entry.channels.includes('internal') && <li>Messages internes : {count(entry.internalSentCount)}</li>}
                  {entry.channels.includes('email') && (
                    <li>E-mails : {count(entry.emailSentCount)} envoyés, {count(entry.emailFailedCount)} échecs, {count(entry.emailSkippedCount)} écartés</li>
                  )}
                </ul>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
