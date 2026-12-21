export type LiveEvent = { id:string, title:string, image:string|null, date:string }
export type AudienceMember = {id:string, name:string}
export type Broadcast = {
  room:string, event:LiveEvent, host:AudienceMember, started:string, viewers:number, mic:boolean
}
export type Directory = {
  canBroadcast:boolean, relay:string, voice:boolean, me:string, events:LiveEvent[], lives:Broadcast[]
}
export type Seat = {room:string, seat:string}
export type Comment = {id:string, author:string, name:string, sent:string, body:string}
export type LiveState = {
  comments:Comment[], mic:boolean, liked:boolean, likes:number, viewers:number,
  audience:AudienceMember[], started:string
}
export const audienceLimit = 32
