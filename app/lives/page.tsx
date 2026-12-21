import { ProtectedRoute } from '@/components/protected-route'
import { LiveHub } from './hub'
import './lives.css'

export const metadata={title:'La chaîne Joug · Lives et reportages',robots:{index:false,follow:false}}

export default async function LivesPage({searchParams}:{searchParams:Promise<{event?:string,section?:string}>}) {
  const {event,section}=await searchParams
  return <ProtectedRoute><LiveHub key={event||section} eventId={event} reports={section==='reportages'}/></ProtectedRoute>
}
