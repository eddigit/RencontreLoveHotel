export type LiveMember = { id: string, name: string }
export type LiveMessage = { id: string, author: string, name: string, body: string }
export type Partner = LiveMember & {camera: boolean, accepted: boolean, typing: boolean}
export type Lobby = {canParticipate: boolean, available: number, cameras: number, relay: string, voice: boolean}
export type Encounter = {
  seat: string, camera: boolean, pair: string | null, partner: Partner | null,
  accepted: boolean, messages: LiveMessage[]
}

export function swipeStep(dx: number, dy: number) {
  if (Math.abs(dx) < 48 || Math.abs(dx) <= Math.abs(dy) * 1.4) return 0
  return dx < 0 ? 1 : -1
}
