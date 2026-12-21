import { ProtectedRoute } from '@/components/protected-route'
import { Chatroulette } from './roulette'

export const metadata = { title: 'Chatroulette · Joug', robots: { index: false, follow: false } }

export default function ChatroulettePage() {
  return <ProtectedRoute><Chatroulette /></ProtectedRoute>
}
