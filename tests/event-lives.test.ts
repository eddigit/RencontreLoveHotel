import { beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from '@/app/api/lives/route'
import { socketGrant } from '@/lib/chatroulette-service'
import { isProtectedPagePath, isAuthenticatedApiPath, isPublicPath } from '@/lib/route-access'
import { verifiedPhotoPredicateSql } from '@/lib/photo-verification-badge'
import { eventSocketGrant } from '@/lib/event-live-access'
import { bindLive, excludeViewer, joinLive, leaveLive, liveState, removeComment, sendComment, startLive, updateSound } from '@/lib/event-live-service'

const {query,db,session,moderation}=vi.hoisted(()=>({query:vi.fn(),db:vi.fn(),session:vi.fn(),moderation:vi.fn()}))
vi.mock('@/lib/db',()=>({sql:{query},withTransaction:(fn:any)=>fn({query:db})}))
vi.mock('@/lib/auth',()=>({authOptions:{}}))
vi.mock('next-auth/next',()=>({getServerSession:session}))
vi.mock('@/lib/moderation-case-service',()=>({evaluateMessageModeration:moderation}))

const user='1ad9df3a-df76-4365-adc0-e78d0d46afcf'
const event='772cd5ad-0d8c-4368-b978-87d536487ca0'
const at={room:'4a6195b8-8fe1-47d2-8b2c-fb91455b90e9',seat:'71ee23b9-3d74-4d60-bfda-13fce9641e0f'}
const post=(body:object,origin='https://test.invalid')=>POST(new Request('https://test.invalid/api/lives',{
  method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(body)
}))
describe('Lives du cercle',()=>{
  beforeEach(()=>{
    query.mockReset().mockResolvedValue([])
    db.mockReset().mockResolvedValue({rows:[]})
    session.mockReset().mockResolvedValue({user:{id:user,email_verified:true}})
    moderation.mockReset().mockResolvedValue({outcome:'allow'})
  })
  it('protège la page, les commandes, la session et l’origine',async()=>{
    expect(isProtectedPagePath('/lives')).toBe(true)
    expect(isPublicPath('/lives')).toBe(false)
    expect(isAuthenticatedApiPath('/api/lives')).toBe(true)
    expect((await post({action:'list'},'https://unknown.invalid')).status).toBe(403)
    session.mockResolvedValueOnce(null).mockResolvedValueOnce({user:{id:user,email_verified:false}})
    expect((await post({action:'list'})).status).toBe(401)
    expect((await post({action:'list'})).status).toBe(401)
    expect(query).not.toHaveBeenCalled()
  })
  it('refuse le rôle, la caméra ou une identité imposés par le navigateur et exige le consentement',async()=>{
    for(const input of [{action:'start',event},{action:'join',room:at.room},{action:'start',event,consent:true,host:user},
      {action:'start',event,consent:true,role:'admin'},
      {action:'bind',...at,challenge:'a'.repeat(64),publish:true},{action:'join',room:at.room,consent:true,camera:true},
      {action:'send',...at,body:'  '},{action:'send',...at,body:'x'.repeat(401)},{action:'pulse',room:at.room}]){
      expect((await post(input)).status).toBe(400)
    }
    expect(query).not.toHaveBeenCalled()
    expect(db).not.toHaveBeenCalled()
  })
  it('exige un organisateur éligible et limite les spectateurs du relais sans réadmettre les exclus',async()=>{
    await expect(startLive(user,event)).rejects.toMatchObject({status:403})
    const [create,args]=db.mock.calls[1]
    expect(args).toEqual([user,event])
    expect(create).toContain('u.id=e.creator_id AND u.can_broadcast')
    expect(create).toContain("e.publication_status='published'")
    expect(create).toContain(`u.role IN ('user','community_moderator','admin') AND ${verifiedPhotoPredicateSql()} AS can_broadcast`)
    await expect(joinLive(user,at.room)).rejects.toMatchObject({status:403})
    expect(db.mock.calls[2][0]).toContain('FOR UPDATE')
    expect(db.mock.calls[3][0]).toContain('WHERE NOT existing.excluded')
    expect(db.mock.calls[3][1]).toEqual([user,at.room,32])
  })
  it('contrôle le lien entre session, place et salon sur chaque opération',async()=>{
    for(const call of [()=>bindLive(user,at,'a'.repeat(64)),()=>updateSound(user,at,true),()=>excludeViewer(user,at,event),
      ()=>removeComment(user,at,event),()=>liveState(user,at)]){
      await expect(call()).rejects.toMatchObject({status:410})
    }
    for(const [text,values] of query.mock.calls){
      expect(text).toContain('user_id=$1 AND room_id=$2 AND seat=$3')
      expect(values.slice(0,3)).toEqual([user,at.room,at.seat])
      expect(text).toContain('user_blocks')
    }
    expect(query.mock.calls[1][0]).toContain('WHERE me.host')
    expect(query.mock.calls[2][0]).toContain('WHERE me.host')
    expect(query.mock.calls[3][0]).toContain('me.host OR c.author_id=me.user_id')
    await leaveLive(user,at)
    expect(query.mock.calls[5][0]).toContain('l.host_id=$1 AND l.id=$2')
    expect(query.mock.calls[5][0]).not.toContain('roulette_')
  })
  it('vérifie la majorité, les exclusions et la caméra à chaque renouvellement sans collision de droits',async()=>{
    query.mockResolvedValueOnce([{room:at.room,host:true},{room:event,host:false}])
    expect(await socketGrant('a'.repeat(64))).toBeUndefined()
    expect(query.mock.calls[0][0]).toContain(eventSocketGrant)
    expect(eventSocketGrant).toContain(`u.role IN ('user','community_moderator','admin') AND ${verifiedPhotoPredicateSql()} AS can_broadcast`)
    for(const term of ["u.role IN ('user','community_moderator','admin')",'user_blocks','NOT p.excluded','u.can_broadcast','up.age BETWEEN 18 AND 110','adult_confirmed',
      'u.email_verified IS TRUE',"interval '20 seconds'",'WHERE socket_hash=$1']){
      expect(eventSocketGrant).toContain(term)
    }
  })
  it('bloque les coordonnées, la sollicitation, les envois hors session et le micro sans relais vocal',async()=>{
    await expect(sendComment(user,at,'Mon mail test@example.org')).rejects.toMatchObject({status:422})
    moderation.mockResolvedValueOnce({outcome:'hold'})
    await expect(sendComment(user,at,'Un cadeau')).rejects.toMatchObject({status:422})
    vi.stubEnv('JOUG_LIVE_VOICE','0')
    try{expect((await post({action:'sound',...at,mic:true})).status).toBe(409)}finally{vi.unstubAllEnvs()}
    expect(query).not.toHaveBeenCalled()
    await expect(sendComment(user,at,'Bonsoir')).rejects.toMatchObject({status:429})
    expect(query.mock.calls[0][0]).toContain('can_write AND socket_hash IS NOT NULL')
  })
})
