import { describe, expect, it, vi, beforeEach } from 'vitest'
import { verifiedPhotoPredicateSql } from '@/lib/photo-verification-badge'
import { swipeStep } from '@/lib/chatroulette'
import { isProtectedPagePath, isAuthenticatedApiPath, isPublicPath, requiresVerifiedEmail } from '@/lib/route-access'
import { bindSocket, liveChat, liveLobby, socketGrant, typing } from '@/lib/chatroulette-service'
import { POST as command } from '@/app/api/chatroulette/route'
import { POST as grant } from '@/app/api/live-relay/route'

const {query, session, moderation, transactionQuery} = vi.hoisted(() => ({
  query:vi.fn(), session:vi.fn(), moderation:vi.fn(), transactionQuery:vi.fn()
}))
vi.mock('@/lib/db', () => ({
  sql:{ query }, withTransaction: (run: (db: {query:typeof transactionQuery})=>unknown) => run({query:transactionQuery})
}))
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
    transactionQuery.mockReset().mockResolvedValue({rows:[]})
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
    expect([swipeStep(-60,3),swipeStep(85,1),swipeStep(-33,4),swipeStep(-98,120)]).toEqual([1,-1,0,0])
  })
  it('refuse une autre origine, une autre identité ou un accord absent', async () => {
    expect((await command(post({action:'list'},'https://other.invalid'))).status).toBe(403)
    expect((await command(post({action:'start',camera:true}))).status).toBe(400)
    expect((await command(post({action:'start',camera:false,rules:true,host:id}))).status).toBe(400)
    expect((await command(post({action:'start',camera:true,rules:true,role:'admin'}))).status).toBe(400)
    session.mockResolvedValueOnce(null)
    expect((await command(post({action:'list'}))).status).toBe(401)
    session.mockResolvedValueOnce({user:{id,email_verified:false}})
    expect((await command(post({action:'list'}))).status).toBe(401)
    expect(query).not.toHaveBeenCalled()
  })
  it('désactive le micro tant que le relais vocal est indisponible', async () => {
    query.mockResolvedValue([{canParticipate:true,available:1,cameras:1}])
    vi.stubEnv('JOUG_LIVE_RELAY_URL','wss://test.invalid/live')
    try {
      for (const value of [undefined, '0', '1']) {
        vi.stubEnv('JOUG_LIVE_VOICE',value)
        const res = await command(post({action:'list'}))
        expect(res.headers.get('Cache-Control')).toContain('no-store')
        expect(await res.json()).toMatchObject({voice:value==='1', cameras:1})
      }
    } finally { vi.unstubAllEnvs() }
  })
  it('dispense de photo la seule équipe active, y compris sur le relais', async () => {
    query.mockResolvedValue([])
    await expect(liveLobby(id)).rejects.toMatchObject({status:403})
    await expect(bindSocket(id,id,room,true,challenge)).rejects.toMatchObject({status:410})
    await socketGrant(challenge)
    for (const [q] of query.mock.calls) {
      expect(q).toContain("COALESCE(u.role IN ('admin', 'community_moderator'), false) AS is_team")
      expect(q).toContain("COALESCE(u.status, 'active') = 'active'")
      expect(q).toContain("(COALESCE(u.role IN ('admin', 'community_moderator'), false) OR " + verifiedPhotoPredicateSql() + ') AS can_participate')
      expect(q).toContain("interval '20 seconds' AND e.can_participate")
      expect(q).not.toContain('NOT q.camera OR')
      expect(q).toContain('u.email_verified IS TRUE')
      expect(q).toContain('up.age BETWEEN 18 AND 110')
    }
    expect(verifiedPhotoPredicateSql()).not.toContain('u.role')
  })
  it.each([true,false])('exige la photo avant toute recherche, caméra activée ou non (%s)', async camera => {
    const response = await command(post({action:'start', camera, rules:true}))
    expect(response.status).toBe(403)
    const [sql,args] = transactionQuery.mock.calls.find(([q])=>q.includes('INSERT INTO roulette_queue'))!
    expect(args).toEqual([id,camera])
    expect(sql).toContain(verifiedPhotoPredicateSql() + ') AS can_participate')
    expect(sql).toContain('FROM eligible WHERE id=$1 AND can_participate')
    expect(sql).toContain('FROM eligible e JOIN joined j ON j.user_id=e.id')
  })
  it('contrôle le profil et les blocages à chaque renouvellement de la vidéo', async () => {
    query.mockResolvedValue([])
    await expect(bindSocket(id,id,room,true,challenge)).rejects.toMatchObject({status:410})
    await expect(liveLobby(id)).rejects.toMatchObject({status:403})
    await expect(bindSocket(id,id,room,false,challenge)).rejects.toMatchObject({status:410})
    await typing(id,id,room)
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
  it('lie les commandes au siège, au duo et au double accord', async () => {
    for (const action of ['accept','next','typing','bind','send','frame']) {
      expect((await command(post({action,seat:id}))).status).toBe(400)
    }
    query.mockResolvedValue([])
    expect((await command(post({action:'bind',seat:id,pair:room,publish:true,challenge}))).status).toBe(410)
    expect(query).toHaveBeenCalledWith(expect.stringContaining('seat=$2 AND pair_id=$3 AND accepted AND peer_accepted'),[id,id,room,challenge])
    expect(query.mock.calls[0][0]).toContain('AND a.camera')
    expect(query.mock.calls[0][0]).toContain('user_blocks')
  })
  it('filtre les coordonnées, les sollicitations et les messages hors salon', async () => {
    await expect(liveChat(id,id,room,'Mon mail test@example.org')).rejects.toMatchObject({status:422})
    moderation.mockResolvedValueOnce({outcome:'hold'})
    await expect(liveChat(id,id,room,'Contre un cadeau')).rejects.toMatchObject({status:422})
    expect(query).not.toHaveBeenCalled()
    query.mockResolvedValueOnce([])
    await expect(liveChat(id,id,room,'Bonsoir')).rejects.toMatchObject({status:429})
    expect(query.mock.calls[0][0]).toContain('WHERE can_write')
  })
})
