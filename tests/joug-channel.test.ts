import { beforeEach, describe, expect, it, vi } from 'vitest'
import { verifiedPhotoPredicateSql } from '@/lib/photo-verification-badge'
import { asReport, youtubeVideoId, parseReport, reportKeyPrefix } from '@/lib/partner-report'
import { readPartnerReport, savePartnerReport } from '@/actions/partner-report'
import { getShowcasePartner } from '@/lib/partner-showcase'
import { channelCatalogue, scheduleTopic } from '@/lib/joug-channel'

const {query,admin}=vi.hoisted(()=>({query:vi.fn(),admin:vi.fn()}))
vi.mock('@/lib/db',()=>({sql:{query}}))
vi.mock('@/lib/server-auth',()=>({requireAdmin:admin,requireCurrentUser:vi.fn()}))
vi.mock('@/lib/content-safety-service',()=>({enforceMemberContent:vi.fn()}))
vi.mock('@/lib/moderation-case-service',()=>({evaluateMessageModeration:vi.fn()}))

const id='11111111-1111-4111-8111-111111111111'
const clip='AbC_123-Xyz'
const video={title:'Visite du lieu',url:'https://www.youtube.com/watch?v='+clip}
const raw=JSON.stringify(video)

describe('La chaîne Joug',()=>{
  beforeEach(()=>{query.mockReset().mockResolvedValue([]);admin.mockReset().mockResolvedValue({id})})
  it('ne garde que l’identifiant YouTube des vidéos, directs et Shorts',()=>{
    for(const base of ['www.youtube.com/watch?v=','youtu.be/','youtube.com/live/','youtube.com/shorts/','www.youtube-nocookie.com/embed/']){
      expect(youtubeVideoId('https://'+base+clip)).toBe(clip)
    }
    expect(asReport({...video,url:video.url+'&list=abc&t=12'})).toEqual(video)
    for(const bad of ['https://youtube.com.malicious.invalid/watch?v='+clip,'https://youtu.be/'+clip+'/extra',
      'https://youtu.be/short','javascript:alert(1)','https://example.invalid@youtube.com/watch?v='+clip,'http://youtu.be/'+clip]){
      expect(youtubeVideoId(bad)).toBeNull()
    }
    expect(parseReport('not-json')).toBeNull()
  })
  it('réserve la gestion aux administrateurs et retire seulement l’association',async()=>{
    admin.mockRejectedValueOnce(Error('admin')).mockRejectedValueOnce(Error('admin'))
    await expect(savePartnerReport(id,video)).rejects.toThrow('admin')
    await expect(readPartnerReport(id)).rejects.toThrow('admin')
    expect((await savePartnerReport(id,{...video,url:'https://example.invalid'})).ok).toBe(false)
    expect(query).not.toHaveBeenCalled()
    query.mockResolvedValueOnce([{name:reportKeyPrefix+id}])
    expect((await savePartnerReport(id,video)).ok).toBe(true)
    expect(query.mock.calls[0][1]).toEqual([reportKeyPrefix+id,raw,id])
    await savePartnerReport(id,null)
    expect(query.mock.calls[1]).toEqual(['DELETE FROM options WHERE name=$1',[reportKeyPrefix+id]])
  })
  it('affiche la même vidéo sur les deux surfaces pour un lieu publié',async()=>{
    query.mockResolvedValueOnce([{id,public_slug:'lieu-test',channel_report:raw}]).mockResolvedValueOnce([])
    const detail=await getShowcasePartner('lieu-test')
    query.mockResolvedValueOnce([{events:[],venues:[{slug:'lieu-test',report:raw},{slug:null,report:raw}]}])
    const channel=await channelCatalogue(id)
    expect(channel.venues).toHaveLength(1)
    expect(channel.venues[0].report).toEqual(video)
    expect(detail?.report).toEqual(video)
    for(const index of [0,2])expect(query.mock.calls[index][0]).toContain("v.status = 'published' AND p.public_slug IS NOT NULL")
    expect(query.mock.calls[2][0]).toContain("e.publication_status='published'")
    await expect(channelCatalogue(id)).rejects.toMatchObject({status:403})
  })
  it('exige une photo vérifiée pour programmer un live sans ouvrir la caméra',async()=>{
    const topic={title:'Une première soirée',description:'Échangeons sur vos idées',date:'2030-01-01T21:30'}
    await expect(scheduleTopic(id,topic)).rejects.toMatchObject({status:403})
    const [sql,args]=query.mock.calls[0]
    expect(sql).toContain('m.can_broadcast AND m.can_write')
    expect(sql).toContain(`u.role IN ('user','community_moderator','admin') AND ${verifiedPhotoPredicateSql()} AS can_broadcast`)
    expect(sql).toContain('INSERT INTO events')
    expect(sql).not.toContain('INSERT INTO event_lives')
    expect(sql).toContain('Europe/Paris')
    expect(args).toEqual([id,topic.title,topic.description,topic.date,32])
    query.mockResolvedValueOnce([{id}])
    expect(await scheduleTopic(id,topic)).toEqual({id})
  })
})
