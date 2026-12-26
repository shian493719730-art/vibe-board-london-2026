import {
  conversationLinkKey, nativeConversation, externalConversation, addConversationLink,
  removeConversationLink, projectConversationLinks, prepareHandoffDraft
} from '../../shared/conversation-links.js';
import {S, canEdit, item, projects, ls} from './store.js';
import {h, icon, clear, modal, popover, closePopover, toast, fmtTime} from './ui.js';
import {loadThreads, ownsThread, threadScope} from './threads.js';
import {W, button, conversationBusy, resumeThread} from './conversation.js';

const text=(tag,value)=>h(tag,{'data-user-content':true},value);
const localNote=()=>W('Links stay in this browser, separate from the shared board.','关联仅保存在此浏览器，不会写入共享画板。');
const unavailable=()=>W('Access or the conversation changed. Reopen and try again.','权限或会话已变化，请重新打开后再试。');
const visibility=t=>t.visibility==='team'?W('Team','团队可见'):W('Private','私有');
const caption=t=>[t.title,visibility(t),t.id].join(' · ');
const cancel=()=>({label:W('Cancel','取消')});
const linkKey=()=>conversationLinkKey({kind:S.repo.kind,boardId:S.board.id,userId:S.user?.id});
export const draftKey=t=>'vibe:chatdraft:'+t.scope+':'+t.id;
const canWrite=()=>!!S.board && canEdit() && !conversationBusy();
const selectable=t=>!!t && t.scope===threadScope() && t.board_id===S.board?.id && !t.queued && !t.syncError && (S.repo.kind!=='cloud'||t.synced);
const read=(key,fallback)=>JSON.parse(localStorage.getItem(key)??JSON.stringify(fallback));
const failure=()=>W('Could not save in this browser. Check storage and try again.','无法写入此浏览器，请检查存储空间后重试。');

// Recheck the captured workspace after every await, including when a dialog was cancelled.
function context(){
  const scope=threadScope(),board=S.board,role=board?.role,view=S.view;
  return ()=>!!board && S.board===board && role===board.role && scope===threadScope() && view===S.view &&
    !S.previewing && !S.displayMode && !conversationBusy() && ['owner','editor','reviewer'].includes(role);
}
async function verified(current){
  if(!current())throw Error();
  const {threads,error}=await loadThreads({verify:true});
  if(error||!current())throw Error();
  return threads.filter(selectable);
}

let dialog,drag;
function endDrag(){
  drag=null;document.body.classList.remove('vb-link-dragging');
  document.querySelectorAll('.vb-link-over').forEach(el=>el.classList.remove('vb-link-over'));
}
export function closeConversationActions(){
  dialog?.close();endDrag();
  if(document.querySelector('.vb-link-pop'))closePopover();
}
function show(title,body,actions){
  const shell=document.querySelector('.vb2-shell');
  const m=modal({title,body,actions,className:'vb-links-modal',onClose:()=>{
    if(shell)shell.inert=false;
    dialog=null;
  }});
  if(shell)shell.inert=true;
  dialog=m;
  m.box.addEventListener('keydown',e=>{
    if(e.isComposing||e.keyCode===229){e.stopPropagation();return;}
    if(e.key!=='Tab')return;
    const fields=[...m.box.querySelectorAll('input,select,textarea,button,[tabindex="0"]')].filter(el=>!el.disabled&&!el.hidden);
    const edge=e.shiftKey?fields[0]:fields.at(-1);
    if(document.activeElement===edge){e.preventDefault();(e.shiftKey?fields.at(-1):fields[0]).focus();}
  });
  return m.box;
}
function update(projectId,change){
  if(!canWrite()||item(projectId)?.type!=='project')throw Error();
  const key=linkKey(),before=read(key,[]),after=change(before);
  if(before===after)return W('Already linked','已关联，无需重复添加');
  if(!ls.set(key,after))throw Error(failure());
  return W('Saved in this browser','已保存到此浏览器');
}
async function attach(current,t,pid){
  const rows=await verified(current);
  if(!rows.some(r=>r.id===t.id&&r.created_by===t.created_by&&r.visibility===t.visibility))throw Error();
  return update(pid,list=>addConversationLink(list,pid,nativeConversation(t.id)));
}
function pickProject(t){
  if(!canWrite()||!selectable(t))return;
  const valid=context(),ps=projects();
  if(!ps.length)return toast(W('Create a project in Projects first.','请先在「项目」中创建项目。'));
  const name=W('Project','项目');
  const select=h('select.vb2-input',{'aria-label':name},ps.map(p=>h('option',{value:p.id,'data-user-content':true},p.title)));
  const error=h('div.vb-links-error',{role:'alert'});
  const box=show(W('Link to project','关联项目'),h('div.vb2-stack',{},text('strong',t.title),h('label',{},name,select),
    h('span.vb2-muted',{},localNote()),error),[cancel(),{label:W('Link','关联'),primary:true,onClick:async e=>{
      const submit=e.currentTarget;
      if(submit.disabled)return false;
      submit.disabled=select.disabled=true;
      try{toast(await attach(()=>valid()&&box.isConnected,t,select.value));}
      catch(e){error.textContent=e.message===failure()?failure():unavailable();submit.disabled=select.disabled=false;return false;}
    }}]);
}

// Transfer a one-use handle, never the conversation title, text or ID.
const MIME='application/x-vibe-conversation';
export function dragConversation(t){
  if(!ownsThread(t)||!selectable(t)||!canWrite())return {};
  const valid=context();
  return {draggable:true,ondragstart:e=>{
    if(!valid()||!canWrite())return e.preventDefault();
    drag={t,valid,token:crypto.randomUUID()};
    e.dataTransfer.setData(MIME,drag.token);
    e.dataTransfer.effectAllowed='copy';
    document.body.classList.add('vb-link-dragging');
  },ondragend:endDrag};
}
export function projectDrop(pid){
  const over=e=>{
    if(!drag?.valid()||!canWrite()||!e.dataTransfer?.types.includes(MIME))return;
    e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='copy';e.currentTarget.classList.add('vb-link-over');
  };
  return {ondragenter:over,ondragover:over,ondragleave:e=>{
    if(!e.currentTarget.contains(e.relatedTarget))e.currentTarget.classList.remove('vb-link-over');
  },ondrop:async e=>{
    if(!drag||e.dataTransfer?.getData(MIME)!==drag.token)return;
    e.preventDefault();e.stopPropagation();e.currentTarget.classList.remove('vb-link-over');
    const {valid,t}=drag;endDrag();closePopover();
    try{toast(await attach(valid,t,pid));}catch{toast(unavailable(),'error');}
  }};
}
export function linkButton(t){
  const name=W('Link to project','关联项目');
  return button(icon('link',16),()=>pickProject(t),'icon vb-link-action',
    {'aria-label':name+' · '+t.title,tip:name,disabled:!canWrite()||!selectable(t)});
}
export function boardConversationButton(){
  const name=W('Link conversation','关联会话');
  return button([icon('chat',16),name],async e=>{
    const anchor=e.currentTarget,valid=context(),list=h('div.vb-link-picker',{},W('Loading…','读取中……'));
    const close=popover(anchor,list,{className:'vb-link-pop'});
    try{
      const rows=(await verified(()=>valid()&&list.isConnected)).filter(ownsThread);
      clear(list,h('strong',{},name),h('small',{},W('Drag onto a project or choose a conversation. Links stay in this browser.','拖到项目卡，或点击会话选择项目。关联仅保存在此浏览器。')),
        rows.length?rows.map(t=>button(text('span',t.title+' · '+t.id.slice(-8)),()=>{close();pickProject(t);},'ghost',dragConversation(t))):
        h('p',{},W('Start a conversation in Chat first.','先在「对话」中开始一段会话。')));
      list.querySelector('button')?.focus();
    }catch{list.textContent=unavailable();}
  },'ghost',{disabled:!canEdit()});
}

export function linkedConversations(pid){
  const root=h('section.vb2-stack.vb-links',{}),valid=context();
  const current=()=>valid()&&root.isConnected&&item(pid)?.type==='project';
  const status=h('div',{role:'status'});
  async function draw(){
    clear(root,h('span.vb2-muted',{},W('Checking access…','正在核对权限……')));
    try{
      const threads=await verified(current);
      const links=projectConversationLinks(read(linkKey(),[]),pid);
      const url=h('input.vb2-input',{type:'url',disabled:!canEdit(),placeholder:'https://chatgpt.com/c/…',autocomplete:'off'});
      const add=button(W('Save link','保存链接'),async()=>{
        if(!canWrite()||add.disabled)return;
        let ref;
        try{ref=externalConversation(url.value);}
        catch{status.textContent=W('Use a direct ChatGPT, Claude or Gemini conversation URL without parameters or fragments.','请输入 ChatGPT、Claude 或 Gemini 原会话链接，不含参数和片段。');url.focus();return;}
        add.disabled=true;
        try{await verified(current);if(url.value.trim()!==ref.url&&url.value.trim()!==ref.url+'/')return;
          status.textContent=update(pid,list=>addConversationLink(list,pid,ref));await draw();
        }catch(e){status.textContent=e.message===failure()?failure():unavailable();}finally{add.disabled=false;}
      },'primary',{disabled:!canEdit()});
      const row=record=>{
        const {ref,key}=record;
        let content;
        if(ref.kind==='native'){
          const t=threads.find(x=>x.id===ref.id);
          content=t?button([icon('chat',16),text('span',caption(t))],async()=>{
            try{
              const latest=(await verified(current)).find(x=>x.id===t.id);
              if(!latest||!read(linkKey(),[]).some(x=>x.key===key&&x.projectId===pid&&x.ref.id===t.id))throw Error();
              resumeThread(latest);
            }catch{status.textContent=unavailable();}
          },'ghost vb-linked-open'):h('span',{},W('Conversation unavailable','会话不可用'));
        }else{
          try{
            const link=externalConversation(ref.url);
            content=h('a.vb2-btn.vb-linked-open',{href:link.url,target:'_blank',rel:'noopener noreferrer',onclick:e=>{if(!current())e.preventDefault();}},
              text('span',link.url+' · '+W('Link only · opens in a new tab','仅链接 · 在新标签页中打开')));
          }catch{content=h('span',{},W('Invalid link','无效链接'));}
        }
        const remove=button(W('Unlink','解除关联'),()=>{
          const box=show(W('Unlink conversation?','解除会话关联？'),h('p',{},W('The conversation, messages and drafts will be kept.','原会话、消息和草稿都会保留。')),
            [cancel(),{label:W('Unlink','解除关联'),primary:true,onClick:async()=>{
              try{
                await verified(()=>current()&&box.isConnected);
                update(pid,list=>removeConversationLink(list,key));
                status.textContent=W('Unlinked. The conversation is unchanged.','已解除关联，原会话保持不变。');draw();
              }catch{status.textContent=unavailable();}
            }}]);
        },'small',{disabled:!canEdit()});
        return h('div.vb2-row.vb-link-row',{},content,remove);
      };
      clear(root,h('div.vb2-card.vb2-stack',{},h('strong',{},W('Linked conversations','关联会话')),h('span.vb2-muted',{},localNote()),
        links.length?links.map(row):h('p',{},W('Use Link to project in Chat, or drag a conversation onto this project.','在对话列表点击「关联项目」，或将会话拖到这张项目卡上。')),
        button(W('Go to conversations','前往对话列表'),()=>{if(current())S.navigate('chat');},'ghost')),
        h('div.vb2-card.vb2-stack',{},h('label',{},W('Original conversation URL','原会话链接'),url),
          h('span.vb2-muted',{},W('ChatGPT, Claude or Gemini. A bookmark only. No history is read and no messages are sent.','支持 ChatGPT、Claude 和 Gemini。仅收藏链接，不同步历史，不发送消息。')),
          h('div.vb2-row',{},add),
          h('small.vb2-muted',{},W('For manual imports, open the full project room and choose the messages to add. Imported text becomes project content.','如需手动导入，请在完整项目房间中勾选消息。导入的正文会成为项目内容。'))),status);
    }catch{clear(root,h('p',{role:'alert'},unavailable()),button(W('Retry','重试'),draw));}
  }
  queueMicrotask(draw);
  return root;
}

function handoff(source,threads,active){
  const valid=context(),targets=threads.filter(t=>t.id!==source.id&&ownsThread(t)&&selectable(t));
  const choices=source.messages.filter(m=>!m.failed&&m.text?.trim()&&['user','assistant','agent'].includes(m.role));
  const target=h('select.vb2-input',{},h('option',{value:''},W('Choose a conversation','选择会话')),
    targets.map(t=>h('option',{value:t.id,'data-user-content':true},caption(t))));
  const instruction=h('textarea.vb2-input',{rows:2});
  const checks=choices.map(()=>h('input',{type:'checkbox'}));
  const status=h('div.vb-links-error',{role:'alert'});
  const preview=h('div.vb-links-preview',{'aria-live':'polite'});
  const task=h('div.vb2-stack',{},
    h('div',{},h('strong',{},W('From','来源')),text('div',caption(source))),
    h('fieldset.vb-message-list',{},h('legend',{},W('Select messages','选择消息')),choices.map((m,i)=>
      h('label',{},checks[i],h('span',{},h('small',{},m.role==='user'?W('You','你'):m.role==='agent'?W('Agent','智能体'):W('Assistant','助手'),' · ',fmtTime(m.at)),text('span',m.text))))),
    h('label',{},W('To','目标会话'),target),
    targets.length?null:h('p',{},W('Create or save a second conversation of your own first.','请先新建或保存另一段自己的会话。')),
    h('label',{},W('Next task (optional)','下一步任务（选填）'),instruction));
  const historyKey='vibe:draft-handoffs:'+linkKey();
  const last=ls.get(historyKey,[])?.find?.(x=>x.sourceId===source.id);
  if(last)task.append(text('small',W('Last draft prepared','上次放入草稿')+' · '+fmtTime(last.at)+' · '+last.targetId));
  let snapshot,pending=false;
  const box=show(W('Hand off messages','交接消息'),h('div.vb2-stack',{},task,preview,status),[
    cancel(),{label:W('Preview draft','预览草稿'),onClick:()=>review(false)},
    {label:W('Add to draft','放入草稿'),primary:true,disabled:true,onClick:()=>review(true)}]);
  const [back,submit]=[...box.querySelectorAll('.modal-foot button')].slice(1);
  const current=()=>valid()&&canWrite()&&box.isConnected&&active()===source;
  function reset(message=''){
    snapshot=null;submit.disabled=true;status.textContent=message;clear(preview);
    task.hidden=false;back.textContent=W('Preview draft','预览草稿');
  }
  task.addEventListener('input',()=>reset());
  task.addEventListener('change',()=>reset());
  async function review(confirm){
    if(pending||confirm&&!snapshot)return false;
    if(!confirm&&snapshot){reset();target.focus();return false;}
    const dest=targets.find(t=>t.id===target.value);
    const selected=choices.filter((m,i)=>checks[i].checked);
    if(!selected.length){reset(W('Select at least one message.','请至少选择一条消息。'));checks[0]?.focus();return false;}
    if(!dest){reset(W('Choose a target conversation.','请选择目标会话。'));target.focus();return false;}
    const note=instruction.value;
    // Postgres can return +00:00 for the same instant that the composer saved with Z.
    const draft=(t,existingDraft,messages)=>prepareHandoffDraft({
      sourceId:t.id,sourceTitle:t.title,instruction:note,existingDraft,
      selectedMessages:messages.map(m=>m.at?{...m,at:new Date(m.at).toISOString()}:m)
    });
    pending=back.disabled=submit.disabled=true;
    try{
      const rows=await verified(current),from=rows.find(t=>t.id===source.id),to=rows.find(t=>t.id===dest.id);
      if(!from||!ownsThread(to)||caption(from)!==caption(source)||caption(to)!==caption(dest)||
        from.created_by!==source.created_by||target.value!==dest.id||instruction.value!==note||
        choices.some((m,i)=>checks[i].checked!==selected.includes(m)))throw Error();
      const key=draftKey(to),before=read(key,'');
      if(typeof before!=='string')throw Error();
      if(confirm&&snapshot?.before!==before){
        reset(W('The target draft changed. Preview again.','目标草稿已变化，请重新预览。'));return false;
      }
      const value=draft(from,before,selected.map(m=>from.messages.find(r=>r.id===m.id)));
      if(value!==draft(source,before,selected))throw Error();
      if(!confirm){
        snapshot={before,value,id:to.id};
        task.hidden=true;back.textContent=W('Edit selection','重新选择');submit.disabled=false;status.textContent='';
        const full=text('pre',value);full.tabIndex=0;
        clear(preview,h('strong',{},W('Full draft','完整草稿')+' · '+value.length+' / 8000'),
          text('div',W('To ','目标会话 ')+caption(to)),
          h('p',{},to.visibility==='team'?W('Team members can read it if you later send.','稍后发送时，团队成员将能看到这些内容。'):W('Private conversation','私有会话')),
          h('p',{},W('Only the draft in this browser will change. Nothing will be sent.','仅更新此浏览器的草稿，不会发送。')),full);
        full.focus();box.querySelector('.modal-body').scrollTop=0;
        return false;
      }
      if(!snapshot||snapshot.value!==value||snapshot.id!==to.id)throw Error();
      if(!ls.set(key,value)){reset(failure());return false;}
      snapshot=null;
      const record={at:new Date().toISOString(),sourceId:from.id,messageIds:selected.map(m=>m.id),targetId:to.id,status:'drafted'};
      const history=ls.get(historyKey,[]);
      const logged=Array.isArray(history)&&ls.set(historyKey,[record,...history].slice(0,100));
      resumeThread(to);
      toast(logged?W('Added to draft. Nothing sent.','已放入草稿，未发送。'):W('Draft saved. Activity log unavailable.','草稿已保存，未能记录交接历史。'));
      return true;
    }catch(e){
      reset(/8000/.test(e.message)?W('Draft exceeds 8,000 characters. Select fewer messages. Nothing was cut.','草稿超过 8000 字符，请减少所选消息。内容未截断。'):unavailable());
      return false;
    }finally{pending=back.disabled=false;}
  }
}

export function handoffButton(source,threads,active){
  const label=W('Hand off messages','交接消息');
  return button([icon('baton',16),h('span',{},label)],()=>{if(canWrite()&&active()===source&&selectable(source))handoff(source,threads,active);},
    'small vb-handoff',{'aria-label':label,disabled:!canWrite()||!selectable(source)});
}
