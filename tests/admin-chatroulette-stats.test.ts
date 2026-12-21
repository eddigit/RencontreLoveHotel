import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getChatrouletteStats } from '@/actions/admin-chatroulette-stats'
import { rouletteTotals } from '@/lib/chatroulette-stats'

const {admin, query, presence} = vi.hoisted(()=>({admin:vi.fn(), query:vi.fn(), presence:vi.fn()}))
vi.mock('@/lib/server-auth',()=>({requireAdmin:admin}))
vi.mock('@/lib/db',()=>({sql:{query}}))
vi.mock('@/lib/chatroulette-service',()=>({roulettePresence:presence}))

const day = {day:'2026-12-21',searches:12,proposals:8,accepted:6,video:4,messages:30,skips:4,waitMs:320000}

describe('Statistiques privées de la Chatroulette',()=>{
  beforeEach(()=>{
    admin.mockReset().mockResolvedValue({role:'admin'})
    query.mockReset().mockResolvedValue([day])
    presence.mockReset().mockResolvedValue({waiting:3,active:2,pending:1,video:1})
  })
  it('contrôle le rôle avant toute lecture, même pour une demande invalide',async()=>{
    admin.mockRejectedValueOnce(new Error('Accès administrateur requis'))
    await expect(getChatrouletteStats(1,'team')).rejects.toThrow('Accès administrateur')
    await expect(getChatrouletteStats(365,'members')).rejects.toThrow('Sélection')
    await expect(getChatrouletteStats(7,'member-id')).rejects.toThrow('Sélection')
    expect(query).not.toHaveBeenCalled()
    expect(presence).not.toHaveBeenCalled()
  })
  it('calcule les taux à partir des totaux et additionne le temps des deux partenaires',()=>{
    expect(rouletteTotals([])).toMatchObject({acceptanceRate:null,averageWaitSeconds:null})
    expect(rouletteTotals([day])).toMatchObject({acceptanceRate:0.75,averageWaitSeconds:20})
    const data=rouletteTotals([day,{...day,proposals:2,accepted:1,video:0,waitMs:0}])
    expect(data).toMatchObject({proposals:10,accepted:7,acceptanceRate:0.7,averageWaitSeconds:16,video:4,messages:60})
  })
  it('sépare les essais et les membres sur des jours de Paris, sans données individuelles',async()=>{
    for (const [mode,filter] of [['team',true],['members',false],['all',null]] as const) {
      const report=await getChatrouletteStats(90,mode)
      expect(report.totals.searches).toBe(12)
      expect(query).toHaveBeenLastCalledWith(expect.stringContaining("AT TIME ZONE 'Europe/Paris'"),[90,filter])
      expect(query.mock.calls.at(-1)?.[0]).not.toMatch(/author_id|user_id|room_id|socket_hash|body|roulette_messages/)
    }
  })
})
