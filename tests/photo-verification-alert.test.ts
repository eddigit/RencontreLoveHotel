import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { alertPhotoQueue, sendPhotoVerificationAlert } from '@/lib/photo-verification-alert'
import { testPhotoAlert } from '@/actions/test-photo-alert'

const {sendMail,admin}=vi.hoisted(()=>({sendMail:vi.fn(),admin:vi.fn()}))
vi.mock('nodemailer',()=>({default:{createTransport:()=>({sendMail})}}))
vi.mock('@/lib/server-auth',()=>({requireAdmin:admin}))
vi.mock('@/lib/operational-contact',()=>({OPERATIONAL_CONTACT_EMAIL:'operator@example.invalid'}))

describe('Alerte de vérification photo',()=>{
  beforeEach(()=>{
    sendMail.mockReset().mockResolvedValue({accepted:['operator@example.invalid']})
    admin.mockReset()
    for(const key of ['SMTP_USER','SMTP_HOST','SMTP_PASS']) vi.stubEnv(key,'mock')
    vi.stubEnv('SMTP_PORT','587')
    vi.stubEnv('NEXTAUTH_URL','https://members.example.invalid')
  })
  afterEach(()=>{vi.unstubAllEnvs();vi.restoreAllMocks();vi.useRealTimers()})
  it('envoie un seul lien protégé sans aucune pièce jointe ni donnée membre',async()=>{
    await alertPhotoQueue()
    expect(sendMail).toHaveBeenCalledOnce()
    const [mail]=sendMail.mock.calls[0]
    expect(mail.to).toBe('operator@example.invalid')
    expect(mail.html).toContain('https://members.example.invalid/admin/verifications-photo')
    expect(mail.text).toContain('/admin/verifications-photo')
    expect(JSON.stringify(mail)).not.toMatch(/evidence|attachments|userId|pseudonym|\/api\//)
  })
  it('réessaie une fois après un rejet temporaire',async()=>{
    vi.useFakeTimers()
    sendMail.mockRejectedValueOnce({responseCode:451})
    const done=alertPhotoQueue()
    await vi.runAllTimersAsync()
    await done
    expect(sendMail).toHaveBeenCalledTimes(2)
  })
  it('ne journalise jamais le détail SMTP et distingue un refus d’une acceptation',async()=>{
    const log=vi.spyOn(console,'error').mockImplementation(()=>{})
    sendMail.mockRejectedValueOnce({responseCode:550,message:'private-data'})
    await alertPhotoQueue()
    expect(sendMail).toHaveBeenCalledOnce()
    expect(JSON.stringify(log.mock.calls)).not.toContain('private-data')
    sendMail.mockResolvedValueOnce({accepted:[]})
    await expect(sendPhotoVerificationAlert()).rejects.toThrow('non acceptée')
  })
  it('réserve le test aux admins et le distingue d’une demande',async()=>{
    admin.mockRejectedValueOnce(Error('admin'))
    await expect(testPhotoAlert()).rejects.toThrow('admin')
    expect(sendMail).not.toHaveBeenCalled()
    admin.mockResolvedValue({id:'admin-test'})
    expect(await testPhotoAlert()).toContain('accepté')
    expect(sendMail.mock.calls[0][0].subject).toContain('Test')
    expect(await testPhotoAlert()).toContain('Patientez')
    expect(sendMail).toHaveBeenCalledOnce()
  })
})
