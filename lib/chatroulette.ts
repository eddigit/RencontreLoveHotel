export type LiveRoom = { id: string, host: string, name: string }
export type LiveMember = { id: string, name: string }
export type LiveMessage = { id: string, author: string, name: string, body: string }
export type LiveLobby = { rooms: LiveRoom[], canBroadcast: boolean }
export type LiveState = { messages: LiveMessage[], viewers: LiveMember[], count: number }

// Keep the room identity stable when someone else leaves or starts streaming.
export function adjacentRoom(rooms: LiveRoom[], current: string | undefined, step: 1 | -1) {
  const index = rooms.findIndex(room => room.id === current)
  return index < 0 ? rooms[0] : rooms[(index + step + rooms.length) % rooms.length]
}

export function swipeStep(dx: number, dy: number) {
  if (Math.abs(dx) < 48 || Math.abs(dx) <= Math.abs(dy) * 1.4) return 0
  return dx < 0 ? 1 : -1
}
