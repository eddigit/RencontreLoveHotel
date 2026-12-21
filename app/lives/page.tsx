import { ProtectedRoute } from '@/components/protected-route'
import { LiveHub } from './hub'
import './lives.css'

export const metadata={title:'Les lives du cercle · Joug',robots:{index:false,follow:false}}

export default async function LivesPage({searchParams}:{searchParams:Promise<{event?:string}>}) {
  const {event}=await searchParams
  return <ProtectedRoute><LiveHub key={event} eventId={event}/></ProtectedRoute>
}
