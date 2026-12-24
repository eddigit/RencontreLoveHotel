import type { Instrumentation } from 'next'

// The condition must wrap the import: Next.js also compiles this file for the middleware.
export async function register () {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    (await import('./instrumentation-node')).registerIncidents()
  }
}

export const onRequestError: Instrumentation.onRequestError = async (...args) => {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await (await import('./instrumentation-node')).recordRequestError(...args)
  }
}
