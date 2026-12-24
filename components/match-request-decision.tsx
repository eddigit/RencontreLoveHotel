'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { declineMatchRequest } from '@/actions/user-actions'
import { recoverFromStaleServerAction } from '@/lib/server-action-recovery'

/** Accept or refuse a received request from the member's page. Every outcome is shown to the member. */
export function MatchRequestDecision ({ requesterId, receiverId }: { requesterId: string; receiverId: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState<'accept' | 'decline' | null>(null)
  const [error, setError] = useState('')
  const [declined, setDeclined] = useState(false)

  async function accept () {
    if (busy) return
    setBusy('accept')
    setError('')
    try {
      const response = await fetch('/api/accept-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requesterId, receiverId })
      })
      const data = await response.json().catch(() => null)
      if (response.ok && data?.success && data.conversationId) {
        router.push(`/messages/${data.conversationId}`)
        return
      }
      setError(data?.error || "La demande n'a pas pu être acceptée. Réessayez dans un instant.")
      if (response.status === 409) router.refresh()
    } catch {
      setError("La demande n'a pas pu être acceptée. Vérifiez votre connexion puis réessayez.")
    } finally {
      setBusy(null)
    }
  }

  async function decline () {
    if (busy) return
    setBusy('decline')
    setError('')
    try {
      const result = await declineMatchRequest(requesterId, receiverId)
      if (result.success) {
        setDeclined(true)
        router.refresh()
        return
      }
      setError(result.error || "La demande n'a pas pu être refusée.")
      router.refresh()
    } catch (err) {
      if (!recoverFromStaleServerAction(err)) {
        setError("La demande n'a pas pu être refusée. Vérifiez votre connexion puis réessayez.")
      }
    } finally {
      setBusy(null)
    }
  }

  if (declined) return <p role='status' className='text-sm text-[#c9c7c2]'>Demande refusée.</p>

  return (
    <div className='flex flex-col gap-2'>
      <div className='flex gap-2'>
        <Button type='button' onClick={accept} disabled={busy !== null} className='w-full rounded-2xl bg-graphite text-graphite-ink hover:bg-graphite-hover'>
          {busy === 'accept' ? 'Acceptation…' : 'Accepter'}
        </Button>
        <Button type='button' onClick={decline} disabled={busy !== null} variant='outline' className='w-full rounded-2xl border-[#111821] bg-[#0a0f15] text-[#ecebe7] hover:bg-[#111821]'>
          {busy === 'decline' ? 'Refus…' : 'Refuser'}
        </Button>
      </div>
      {error && <p role='alert' className='text-sm text-red-400'>{error}</p>}
    </div>
  )
}
