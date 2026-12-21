'use client'

import { useEffect, useRef, useState } from 'react'
import { Ellipsis, Flag, Heart, MessagesSquare, Reply, SendHorizontal, ShieldCheck, Square, Trash2, UserRoundX, X } from 'lucide-react'
import { reportMember, type MemberReportReason } from '@/actions/member-safety-actions'
import { displayMemberName } from '@/lib/display-member-name'
import type { AudienceMember, Comment, LiveState, Seat } from '@/lib/event-live'
import { describe, request } from './client'
import { Avatar } from './hub'

export type Panel = {kind:'end'|'audience'|'rules'} |
  {kind:'options'|'report'|'exclude',member:AudienceMember,comment?:Comment}
type Props={
  at:Seat, mine:string, hostId:string, state:LiveState, panel?:Panel, setPanel:(value?:Panel)=>void,
  refresh:()=>Promise<void>, wide:boolean, finish:()=>void
}
const stamp=new Intl.DateTimeFormat('fr-FR',{hour:'2-digit',minute:'2-digit'})
export function Discussion({at,mine,hostId,state,panel,setPanel,refresh,wide,finish}:Props){
  const host=mine===hostId
  const [errored,setError]=useState('')
  const [draft,setDraft]=useState('')
  const [reply,setReply]=useState('')
  const [busy,setBusy]=useState(false)
  const [hidden,setHidden]=useState<string[]>([])
  const [reason,setReason]=useState<MemberReportReason>('inappropriate_content')
  const [details,setDetails]=useState('')
  const [success,setSuccess]=useState('')
  const dialog=useRef<HTMLDialogElement>(null)
  const text=useRef<HTMLInputElement>(null)
  const log=useRef<HTMLDivElement>(null)
  const follows=useRef(true)
  const lines=state.comments.filter(c=>!hidden.includes(c.author))
  const last=lines[lines.length-1]?.id
  useEffect(()=>{
    const list=log.current
    if(list&&follows.current)list.scrollTop=list.scrollHeight
  },[last,wide])
  useEffect(()=>{
    const el=dialog.current
    if(panel&&!el?.open)el?.showModal()
    if(!panel)el?.close()
    setError('')
    if(panel?.kind==='report'){setDetails('');setReason('inappropriate_content')}
  },[panel])
  useEffect(()=>{
    if(!success)return
    const id=window.setTimeout(()=>setSuccess(''),4000)
    return ()=>clearTimeout(id)
  },[success])
  async function act(action:string,params:object){
    if(busy)return
    setBusy(true);setError('')
    try{
      await request(action,{...at,...params})
      if(action==='send'){setDraft('');setReply('');follows.current=true}
      setPanel()
      await refresh()
    }catch(e){setError(describe(e))}
    finally{setBusy(false)}
  }
  async function report(){
    if(panel?.kind!=='report'||details.trim().length<20||busy)return
    setBusy(true);setError('')
    try{
      const quote=panel.comment?' · Commentaire signalé « '+panel.comment.body+' »':''
      await reportMember({targetUserId:panel.member.id,reason,details:`[Live ${at.room}] ${details.trim()}${quote}`})
      setPanel();setSuccess('Signalement transmis à la modération Joug.')
    }catch{setError('Signalement indisponible. Réessayez.')}
    finally{setBusy(false)}
  }
  const who=panel&&'member' in panel?panel.member:null
  const prefix=reply?'@'+reply+' ':''
  const title=panel?.kind==='end'?'Terminer le live ?':panel?.kind==='audience'?'Public du live':
    panel?.kind==='rules'?'Règles du live':panel?.kind==='report'?'Signaler à Joug':
    panel?.kind==='exclude'?'Exclure ce membre ?':host?'Modération':'Commentaire'
  return <>
    <section className="jl-panel jl-chat" hidden={wide} aria-label="Discussion du live">
      <div className="jl-between jl-chathead">
        <div className="jl-row"><MessagesSquare/><h2>Discussion</h2></div>
        <button className="jl-plain jl-gold" onClick={()=>setPanel({kind:host?'audience':'rules'})}><ShieldCheck/>{host?'Modérer':'Règles'}</button>
      </div>
      <div className="jl-messages" role="log" ref={log} onScroll={e=>{
        const el=e.currentTarget
        follows.current=el.scrollTop+el.clientHeight>el.scrollHeight-60
      }}>
        {!lines.length&&<div className="jl-blank"><MessagesSquare/><p>La discussion est ouverte.<br/>Écrivez le premier commentaire.</p></div>}
        {lines.map(c=><div key={c.id} className="jl-comment"><Avatar name={c.name}/>
          <div><strong>{c.author===mine?'Vous':displayMemberName(c.name)}
            {c.author===hostId&&<em>Hôte</em>}<small>{stamp.format(new Date(c.sent))}</small></strong>
            <p>{c.body}</p></div>
          <button className="jl-dots" aria-label={'Options du commentaire de '+displayMemberName(c.name)}
            onClick={()=>setPanel({kind:'options',member:{id:c.author,name:c.name},comment:c})}><Ellipsis/></button>
        </div>)}
      </div>
      {reply&&<div className="jl-quote">Réponse à {reply}<button aria-label="Annuler la réponse" onClick={()=>setReply('')}><X/></button></div>}
      {errored&&!panel&&<p role="alert" className="jl-error">{errored}</p>}
      {success&&<p role="status" className="jl-notice">{success}</p>}
      <form className="jl-composer" onSubmit={e=>{e.preventDefault();if(draft.trim())void act('send',{body:prefix+draft.trim()})}}>
        <div className="jl-input"><input ref={text} value={draft} onChange={e=>setDraft(e.target.value)}
          maxLength={400-prefix.length} readOnly={busy} placeholder={reply?'Votre réponse…':'Écrire un commentaire…'} aria-label="Votre commentaire" autoComplete="off"/>
          <button className="jl-send" aria-label="Envoyer" disabled={busy||!draft.trim()||draft.length+prefix.length>400}><SendHorizontal/></button>
        </div>
        {!host?<button type="button" className="jl-heart" aria-label="J’aime ce live" aria-pressed={state.liked} disabled={busy}
          onClick={()=>act('like',{liked:!state.liked})}><Heart/>{state.likes||''}</button>:
          state.likes>0&&<span className="jl-ident"><Heart/>{state.likes}</span>}
      </form>
    </section>
    <dialog ref={dialog} onCancel={()=>setPanel()} className="jl-panel jl-modal" aria-labelledby="live-panel-title">
      <div className="jl-between"><h2 id="live-panel-title">{title}</h2><button className="jl-btn icon" aria-label="Fermer" onClick={()=>setPanel()}><X/></button></div>
      {panel?.kind==='end'&&<><p>La vidéo et la discussion s’arrêteront pour tout le monde. Vous êtes encore en direct.</p>
        <button className="jl-btn stop full" onClick={finish}><Square/>Terminer pour tous</button>
        <button className="jl-btn full" onClick={()=>setPanel()}>Continuer le live</button></>}
      {panel?.kind==='audience'&&<><p>{state.viewers?`${state.viewers} membre${state.viewers>1?'s':''} en direct`:'Vous attendez le premier spectateur.'}</p>
        <div className="jl-actions">{state.audience.map(m=><button key={m.id} onClick={()=>setPanel({kind:'options',member:m})}>
          <Avatar name={m.name}/>{displayMemberName(m.name)}<Ellipsis/></button>)}</div></>}
      {panel?.kind==='rules'&&<><p>Entre membres majeurs. Aucune capture ni rediffusion. Aucun mineur à l’écran.</p>
        <p>Gardez vos coordonnées privées. Les sollicitations payantes et demandes de contreparties sont interdites.</p>
        <button className="jl-btn primary" onClick={()=>setPanel()}>Compris</button></>}
      {who&&<div className="jl-row"><Avatar name={who.name}/><strong>{displayMemberName(who.name)}</strong></div>}
      {panel?.kind==='options'&&<>{panel.comment&&<div className="jl-pick">{panel.comment.body}</div>}
        <div className="jl-actions">
          {panel.member.id!==mine&&panel.comment&&<button onClick={()=>{setReply(displayMemberName(panel.member.name));setPanel();setTimeout(()=>text.current?.focus(),0)}}><Reply/>Répondre</button>}
          {panel.comment&&(host||panel.member.id===mine)&&<button disabled={busy} onClick={()=>act('remove',{comment:panel.comment!.id})}><Trash2/>Retirer le commentaire</button>}
          {panel.member.id!==mine&&<>
            {host?<button className="warn" onClick={()=>setPanel({kind:'exclude',member:panel.member})}><UserRoundX/>Exclure de ce live</button>:
              <button onClick={()=>{setHidden([...hidden,panel.member.id]);setPanel()}}><UserRoundX/>Masquer ses messages</button>}
            <button className="warn" onClick={()=>setPanel({...panel,kind:'report'})}><Flag/>{panel.comment?'Signaler le commentaire':'Signaler ce membre'}</button>
          </>}
        </div></>}
      {panel?.kind==='exclude'&&<><p>Ce membre ne pourra plus suivre ce live ni y écrire. Ses commentaires seront masqués.</p>
        <button className="jl-btn stop" disabled={busy} onClick={()=>act('exclude',{target:panel.member.id})}><UserRoundX/>Exclure de ce live</button></>}
      {panel?.kind==='report'&&<>
        <label>Motif<select value={reason} onChange={e=>setReason(e.target.value as MemberReportReason)}>
          <option value="inappropriate_content">Contenu inapproprié ou sans accord</option>
          <option value="underage_concern">Présence possible d’un mineur</option>
          <option value="harassment">Harcèlement ou insultes</option>
          <option value="paid_sexual_solicitation">Prestation rémunérée ou contre avantage</option>
          <option value="other">Autre motif</option></select></label>
        <label>Décrivez les faits en 20 caractères minimum, sans coordonnées.
          <textarea maxLength={450} value={details} onChange={e=>setDetails(e.target.value)}/></label>
        {panel.comment&&<p>Le commentaire sera joint au signalement.</p>}
        <button className="jl-btn primary" disabled={details.trim().length<20||busy} onClick={report}>Envoyer le signalement</button>
      </>}
      {errored&&<p className="jl-error" role="alert">{errored}</p>}
    </dialog>
  </>
}
