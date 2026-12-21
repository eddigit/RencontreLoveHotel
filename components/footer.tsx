import Link from 'next/link'
import { Heart } from 'lucide-react'
import { commitStamp } from '@/lib/deployment-info'

const commit = commitStamp(process.env.NEXT_PUBLIC_BUILD_VERSION, process.env.NEXT_PUBLIC_COMMIT_DATE)

export function Footer () {
  return (
    <footer className='border-t py-6 md:py-8'>
      <div className='container'>
        <div className='flex flex-col md:flex-row justify-between items-center gap-4 md:gap-8'>
          <div className='flex items-center gap-2'>
            <Heart className='h-5 w-5 text-primary' />
            <span className='font-bold text-lg'>Joug</span>
          </div>

          <nav className='flex flex-wrap justify-center gap-x-8 gap-y-2 text-sm text-muted-foreground'>
            <Link
              href='/about'
              className='hover:text-foreground transition-colors'
            >
              À propos
            </Link>
            <Link
              href='/privacy'
              className='hover:text-foreground transition-colors'
            >
              Confidentialité
            </Link>
            <Link
              href='/community-safety'
              className='hover:text-foreground transition-colors'
            >
              Sécurité
            </Link>
            <Link
              href='/mentions-legales'
              className='hover:text-foreground transition-colors'
            >
              Mentions légales
            </Link>
            <Link
              href='/terms'
              className='hover:text-foreground transition-colors'
            >
              Conditions d'utilisation
            </Link>
            {/*<Link href='#' className='hover:text-foreground transition-colors'>
              Aide & Support
            </Link>
            <Link href='#' className='hover:text-foreground transition-colors'>
              Contact
            </Link>*/}
          </nav>

          <div className='flex w-full min-w-0 flex-col items-end gap-1.5 text-right text-sm text-muted-foreground md:w-auto md:shrink-0'>
            <span>
              &copy; {new Date().getFullYear()} Joug. Tous droits
              réservés.
            </span>
            {commit && (
              <span className='flex flex-wrap items-baseline justify-end gap-x-1.5 text-xs tabular-nums'>
                <span>Commit <code>{commit.shortSha}</code></span>
                {commit.date && <time dateTime={commit.date} title='Heure du commit à Paris' className='whitespace-nowrap'>
                  {commit.parisTime} (Paris)
                </time>}
              </span>
            )}
          </div>
        </div>
      </div>
    </footer>
  )
}
