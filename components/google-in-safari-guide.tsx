/**
 * Shown instead of the Google button inside the app installed on an iPhone,
 * where iOS keeps the Google session out of the app.
 */
export function GoogleInSafariGuide ({ action = 'connecter' }: { action?: 'connecter' | 'inscrire' }) {
  return (
    <div className='rounded-xl border border-[#d6bc87]/35 bg-[#1a1c21] p-4 text-left text-sm leading-6 text-white/80'>
      <p className='font-bold text-white'>Vous utilisez Google ?</p>
      <p className='mt-1'>
        Sur iPhone, Google ne peut pas vous {action === 'inscrire' ? 'inscrire' : 'connecter'} depuis l’application installée. Faites-le une fois dans Safari :
      </p>
      <ol className='mt-2 list-decimal space-y-1 pl-5'>
        <li>Supprimez l’icône Joug de votre écran d’accueil.</li>
        <li>Ouvrez <span className='font-semibold text-white'>rencontrelovehotel.com</span> dans Safari et {action === 'inscrire' ? 'inscrivez-vous' : 'connectez-vous'} avec Google.</li>
        <li>Touchez Partager, puis « Sur l’écran d’accueil ».</li>
      </ol>
      <p className='mt-2'>L’application s’ouvrira alors déjà connectée. Avec un e-mail et un mot de passe, vous pouvez vous connecter ici directement.</p>
    </div>
  )
}
