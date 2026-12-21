import { execFileSync } from 'node:child_process'

// Freeze the checked-out revision in the page bundle. A tab left open must
// continue to identify its own code even after another release goes live.
function buildCommit () {
  const expected = process.env.VERCEL_GIT_COMMIT_SHA || process.env.GIT_COMMIT
  const sha = expected && /^[a-f0-9]{40}$/i.test(expected) ? expected : ''
  try {
    const [head, date] = execFileSync('git', ['log', '-1', '--format=%H %cI'], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']
    }).trim().split(' ')
    if (!expected || sha === head) return { sha: head, date }
  } catch { /* A source archive may lack Git metadata. */ }
  return { sha, date: '' }
}

const commit = buildCommit()

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: {
    // Build metadata only: this is deliberately a short commit identifier,
    // never runtime configuration or a user-specific value.
    NEXT_PUBLIC_BUILD_VERSION: commit.sha.slice(0, 12) || 'local',
    NEXT_PUBLIC_COMMIT_DATE: commit.date
  },
  outputFileTracingIncludes: {
    '/admin/idees': ['./migrations/20261124_community_feedback_canonical.sql'],
    '/discover': ['./migrations/20261124_community_feedback_canonical.sql']
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  images: {
    unoptimized: true,
    domains: ['cmxmnsgbmhgpgxopmtua.supabase.co'],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'cmxmnsgbmhgpgxopmtua.supabase.co',
        pathname: '/storage/v1/object/public/**',
      },
      {
        protocol: 'https',
        hostname: '*.public.blob.vercel-storage.com',
        pathname: '/**',
      },
    ],
  },
}

export default nextConfig
