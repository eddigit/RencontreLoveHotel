import { describe, expect, it, vi, beforeEach } from 'vitest'
import { adjacentRoom, swipeStep } from '@/lib/chatroulette'
import { isProtectedPagePath, isAuthenticatedApiPath, isPublicPath, requiresVerifiedEmail } from '@/lib/route-access'
import { joinLive, leaveLive, liveChat, liveLobby, liveState, socketGrant, startLive } from '@/lib/chatroulette-service'
import { POST as command } from '@/app/api/chatroulette/commands'
import { POST as grant } from '@/app/api/live-relay/route'

const {query, session, moderation} = vi.hoisted(() => ({query:vi.fn(), session:vi.fn(), moderation:vi.fn()}))
vi.mock('@/lib/db', () => ({ sql:{ query } }))
vi.mock('@/lib/auth', () => ({authOptions:{}}))
vi.mock('next-auth/next', () => ({getServerSession: session}))
vi.mock('@/lib/moderation-case-service', () => ({evaluateMessageModeration:moderation}))

const origin = 'https://test.invalid'
const id = '91024f1b-f3de-4698-aef5-6d3b684f48fd'
const room = '8d2b24d7-0c80-4f4d-a539-0e319932aa04'
const challenge = 'a'.repeat(64)
const post = (body: object, from = origin) => new Request(origin + '/api/chatroulette', {
  method:'POST', headers:{'content-type':'application/json',origin:from}, body:JSON.stringify(body)
})

describe('Chatroulette Joug', () => {
  beforeEach(() => {
    query.mockReset()
    session.mockReset().mockResolvedValue({user:{id,email_verified:true}})
    moderation.mockReset().mockResolvedValue({outcome:'allow'})
  })
  it('protège la page et les commandes et isole la preuve du relais', () => {
    expect(isProtectedPagePath('/chatroulette')).toBe(true)
    expect(isAuthenticatedApiPath('/api/chatroulette')).toBe(true)
    for (const path of ['/chatroulette','/api/chatroulette']) {
      expect(isPublicPath(path)).toBe(false)
      expect(requiresVerifiedEmail(path)).toBe(true)
    }
    expect(isPublicPath('/api/live-relay')).toBe(true)
    expect(isPublicPath('/api/live-relay/other')).toBe(false)
  })
  it('défile dans les deux sens et ignore les gestes verticaux ou trop courts', () => {
    const rooms = ['a','b','c'].map(id => ({id,host:id,name:id}))
    expect(adjacentRoom(rooms,'c',1)?.id).toBe('a')
    expect(adjacentRoom(rooms,'a',-1)?.id).toBe('c')
    expect(adjacentRoom([], 'a', 1)).toBeUndefined()
    expect(adjacentRoom(rooms,'parti',1)).toEqual(rooms[0])
    expect([swipeStep(-60,3),swipeStep(85,1),swipeStep(-33,4),swipeStep(-98,120)]).toEqual([1,-1,0,0])
  })
  it('refuse une autre origine, une autre identité ou un accord absent', async () => {
    expect((await command(post({action:'list'},'https://other.invalid'))).status).toBe(403)
    expect((await command(post({action:'start',challenge}))).status).toBe(400)
    expect((await command(post({action:'join',challenge,room,rules:true,host:id}))).status).toBe(400)
    session.mockResolvedValueOnce(null)
    expect((await command(post({action:'list'}))).status).toBe(401)
    session.mockResolvedValueOnce({user:{id,email_verified:false}})
    expect((await command(post({action:'list'}))).status).toBe(401)
    expect(query).not.toHaveBeenCalled()
  })
  it('contrôle le profil et les blocages à chaque renouvellement de la vidéo', async () => {
    query.mockResolvedValue([])
    await expect(startLive(id,challenge)).rejects.toMatchObject({status:403})
    await expect(liveLobby(id)).rejects.toMatchObject({status:403})
    await expect(joinLive(id,room,challenge)).rejects.toMatchObject({status:410})
    await expect(liveState(id,room,null)).rejects.toMatchObject({status:410})
    expect(await socketGrant(challenge)).toBeUndefined()
    for (const [q] of query.mock.calls) {
      expect(q).toContain('adult_confirmed')
      expect(q).toContain("interval '18 years'")
      expect(q).toContain("verification.status = 'approved'")
      expect(q).toContain('email_verified IS TRUE')
      expect(q).toContain('is_banned IS NOT TRUE')
    }
    expect(query.mock.calls[4][0]).toContain('user_blocks')
    expect(query.mock.calls[4][0]).toContain("interval '20 seconds'")
  })
  it('n’autorise jamais une vidéo avec un simple identifiant de salon', async () => {
    expect((await grant(post({proof:challenge}))).status).toBe(403)
    const verify = (proof:string) => grant(new Request(origin+'/api/live-relay',{method:'POST',
      headers:{'content-type':'application/json'},body:JSON.stringify({proof})}))
    expect((await verify(room)).status).toBe(403)
    expect(query).not.toHaveBeenCalled()
    query.mockResolvedValueOnce([]).mockResolvedValueOnce([{room,host:false}])
    expect((await verify(challenge)).status).toBe(403)
    expect(await (await verify(challenge)).json()).toEqual({room,host:false})
    expect(query.mock.calls[0][1][0]).not.toBe(challenge)
  })
  it('ne ferme que sa participation, y compris si un ancien onglet se ferme en retard', async () => {
    await leaveLive(id,room,id)
    expect(query).toHaveBeenCalledWith(expect.stringContaining('user_id=$1 AND room_id=$2 AND id=$3'),[id,room,id])
    await leaveLive(id,room,null)
    expect(query).toHaveBeenCalledWith(expect.stringContaining('host_id=$1 AND id=$2'),[id,room])
  })
  it('filtre les coordonnées, les sollicitations et les messages hors salon', async () => {
    await expect(liveChat(id,room,null,'Mon mail test@example.org')).rejects.toMatchObject({status:422})
    moderation.mockResolvedValueOnce({outcome:'hold'})
    await expect(liveChat(id,room,null,'Contre un cadeau')).rejects.toMatchObject({status:422})
    expect(query).not.toHaveBeenCalled()
    query.mockResolvedValueOnce([])
    await expect(liveChat(id,room,null,'Bonsoir')).rejects.toMatchObject({status:429})
    expect(query.mock.calls[0][0]).toContain('WHERE can_write')
  })
})
