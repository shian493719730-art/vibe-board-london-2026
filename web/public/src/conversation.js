import {executeReadRequests} from '../../shared/coordinator-tools.js';
import {voiceControl} from './voice.js';
import {markdown} from './markdown.js';
import {COMMANDS,parseCommand} from '../../shared/commands.js';
import {learn,preferences} from './first-steps.js';
import {extractDocument,documentSources} from '../../shared/documents.js';
import {planCard,startPlan} from './task-plan.js';
import {renderGlossaryText} from './team-tools.js';
import {askMember,notifyMember} from './team-workflows.js';
import {makeDocx} from '../../shared/documents.js';
import {audit} from './audit.js';
import {h,icon,clear,modal,toast,fmtTime,keepFields} from './ui.js';
import {S,commit,item,projects,canEdit,newProject,newNote,emit,ls} from './store.js';
import {AI_ROLES,STAGE_BY_ID,STATUS} from '../../shared/roles.js';
import {indexBoard,retrieveSources,validateProposal} from '../../shared/coordinator.js';
import {linkButton, dragConversation, projectDrop, handoffButton, draftKey, closeConversationActions} from './linked-conversations.js';
import {threadScope,ownsThread,makeThread,saveThread,loadThreads,watchThreads,deleteThread} from './threads.js';
import {api} from './api.js';
import {runAgent,renderData} from './work.js';
import {openRoom} from './room.js';
import {openHandoff} from './handoff.js';
import {openRoundtable} from './roundtable.js';
import {modelBadge} from './model-badges.js';
import {openComparison} from './compare.js';
import {partialReply} from '../../shared/stream.js';

export const W=(en,zh)=>S.lang==='zh'?zh:en;
export const ROLE_NAMES={analyst:['Analyst','业务分析'],planner:['Planner','项目计划'],maker:['Maker','交付制作'],coordinator:['Follow-up','协作跟进'],reviewer:['Reviewer','独立验收'],archivist:['Archivist','知识归档'],orchestrator:['Coordinator','统筹 AI']};
const roleName=id=>ROLE_NAMES[id]?W(...ROLE_NAMES[id]):(S.lang==='en'?AI_ROLES[id]?.nameEn||AI_ROLES[id]?.name:AI_ROLES[id]?.name)||id;
export const button=(label,fn,style='',attrs={})=>{const b=h('button.vb2-btn'+(style?'.'+style:''),{type:'button',onclick:fn,...attrs},label);if(!b.title)b.title=b.getAttribute('aria-label')||b.textContent.trim();return b;};
export const pill=(text,style='idle')=>h('span.vb2-pill.'+style,{},text);
const text=(tag,value,attrs={})=>h(tag,{'data-user-content':true,...attrs},value||'');
const now=()=>new Date().toISOString();
const state={key:null,threads:[],thread:null,loading:false,error:null,request:null,busy:false,step:'',sources:[],draft:'',tab:'board',unwatch:()=>{},host:null,callbacks:null,search:'',shared:false,route:'auto'};
const contextKey=threadScope;
export const conversationBusy=()=>state.busy||state.loading;
const allSources=()=>indexBoard({doc:S.doc,discussions:S.discussions,handoffs:S.handoffs,questions:S.questions});
const activeContext=()=>({viewer:{memberRole:S.board?.role,persona:preferences().beginner?'newcomer':'teammate',responsibility:S.members.find(m=>m.user_id===S.user?.id)?.assignment,mentorId:S.members.find(m=>m.user_id===S.user?.id)?.mentor_id},projectIds:projects().map(p=>p.id),linkIds:S.doc.links.map(l=>l.id),roleIds:Object.keys(AI_ROLES),customRoles:S.doc.customRoles||[],members:(S.members||[]).map(m=>({id:m.user_id,name:m.display_name||m.email,role:m.role})),mentions:state.mentions||[]});
const ownThread=()=>ownsThread(state.thread);
const msg=(role,content)=>({id:crypto.randomUUID(),role,at:now(),...content});
const attachmentKey=()=>`vibe:chatfiles:${state.key}:${state.thread?.id}`;
const attached=()=>ls.get(attachmentKey(),[]);
function addThread(){
  const t=makeThread(W('New conversation','新对话'));
  state.threads.unshift(t);select(t);
  return t;
}
function saveDraft(value){
  if(!ownThread())return;
  const t=state.thread;
  if(!t.messages.length&&S.repo.kind==='local'&&!state.draft&&value)
    saveThread(t).catch(e=>toast(e.message,'error'));
  state.draft=value;
  if(!ls.set(draftKey(t),value))toast(W('Could not save this draft. Copy it before leaving.','草稿未保存，离开前请复制。'),'error');
}
async function persist(){const t=state.thread;if(!t||!ownThread())return;await saveThread(t);if(state.thread===t)draw();}
function safeDraw(){if(state.host?.isConnected)draw();}

function select(t){
  state.thread=t;state.mentions=[];state.sources=[];state.historyOpen=false;
  state.draft=ownsThread(t)?ls.get(draftKey(t),''):'';
  ls.set('vibe:active:'+state.key,t.id);
}

let refreshId=0;
async function reloadThreads(){
  const key=state.key,id=++refreshId;
  const r=await loadThreads().catch(e=>({threads:[],error:e.message}));
  if(id!==refreshId||key!==state.key||key!==contextKey()||state.busy)return;
  const selected=state.thread?.id||ls.get('vibe:active:'+key);
  state.threads=r.threads;state.error=r.error;state.loading=false;
  const next=r.threads.find(t=>t.id===selected);
  if(next&&state.thread?.id===selected)state.thread=next;
  else if(r.threads.length)select(next||r.threads[0]);
  else addThread();
  safeDraw();
  if(state.queued){
    const q=state.queued,opts=state.queuedOptions;
    state.queued=null;state.queuedOptions=null;
    if(!r.error&&(!selected||next))send(q,opts||{});
  }
}

export function conversationView(callbacks){
  state.callbacks=callbacks;state.host=h('div.vb2-conversation');
  if(state.key!==contextKey()){
    leaveConversationBoard();
    state.key=contextKey();state.awaySince=ls.get('vibe:lastseen:'+state.key);
    ls.set('vibe:lastseen:'+state.key,now());state.loading=true;
    reloadThreads();
    state.unwatch=watchThreads(()=>{if(!state.busy)reloadThreads();});
  }else if(!conversationBusy()){
    const id=ls.get('vibe:active:'+state.key);
    const next=state.threads.find(t=>t.id===id);
    if(next&&next!==state.thread)select(next);
  }
  draw();return state.host;
}
export function refreshConversation(){if(S.view==='chat'&&state.key===contextKey())safeDraw();}
function chooseThread(t){
  if(conversationBusy()||state.key!==contextKey()||!state.threads.includes(t)){
    toast(W('Wait for the current response or refresh.','请等待当前回答结束或刷新。'));return;
  }
  select(t);draw();
}
export function resumeThread(t){
  if(t.scope!==contextKey()||conversationBusy())return;
  if(state.key!==t.scope){
    ls.set('vibe:active:'+t.scope,t.id);S.navigate('chat');return;
  }
  state.threads=[t,...state.threads.filter(x=>x.id!==t.id)];
  select(t);state.search='';state.shared=false;state.sideOpen=false;
  if(S.view==='chat')draw();else S.navigate('chat');
  requestAnimationFrame(()=>state.host?.querySelector('.vb2-composer-input')?.focus());
}

function historyColumn(){
  const filter=h('input.vb2-input',{type:'search',placeholder:W('Search conversations','搜索对话'),value:state.search,'aria-label':W('Search conversations','搜索对话'),oninput:e=>{state.search=e.target.value;renderHistoryList();}});
  const list=h('div.vb2-thread-list');
  function renderHistoryList(){const matches=state.threads.filter(t=>(state.shared?t.visibility==='team':true)&&JSON.stringify([t.title,t.messages.map(m=>m.text)]).toLowerCase().includes(state.search.toLowerCase()));clear(list,...['pinned','recent'].flatMap(group=>{const ts=matches.filter(t=>group==='pinned'?t.pinned:!t.pinned);return ts.length?[h('div.vb2-group-label',{},group==='pinned'?W('Pinned','已固定'):W('Recent conversations','最近对话')),...ts.map(t=>h('div.vb2-thread-row'+(t.id===state.thread?.id?'.on':''),dragConversation(t),button([icon(t.visibility==='team'?'team':'chat',16),text('span',t.title)],()=>chooseThread(t),'thread'),linkButton(t),button(t.pinned?'★':'☆',async()=>{if(!ownsThread(t)||state.busy)return; t.pinned=!t.pinned;await saveThread(t);draw();},'icon',{'aria-label':W('Pin conversation','固定对话'),disabled:!ownsThread(t)})))]:[];}));if(!matches.length)list.append(h('p.vb2-muted',{},W('No conversations yet.','还没有对话。')));}
  renderHistoryList();
  return h('aside.vb2-history',{},button([icon('plus',16),W('New conversation','新对话')],()=>{if(state.busy)return;const t=addThread();draw();if(S.repo.kind==='local')saveThread(t).catch(e=>toast(e.message,'error'));},'primary'),filter,list,
    h('div.vb2-history-foot',{},button([icon('team',16),W('Shared with the team','团队共享的对话')],()=>{state.shared=!state.shared;draw();},state.shared?'selected':'ghost'),h('span.vb2-muted',{},W('Conversations are private by default.','对话默认只有你能看到。'))));
}
function boardMini(){
  const ps=projects();
  const columns=['req','exec','accept'].map(stage=>{
    const cards=ps.filter(p=>p.stage===stage).slice(0,3).map(p=>{
      const label=W(...({idle:['Not started','未开始'],pending:['Needs review','待确认'],done:['Complete','完成'],failed:['Failed','失败']}[p.status]||['Working','进行中']));
      return h('button.vb2-mini-card',{type:'button',...projectDrop(p.id),onclick:()=>openRoom(p.id)},
        h('i',{style:{background:stage==='req'?'#9c7bff':stage==='exec'?'#43cbb9':'#f5bd50'}}),text('strong',p.title),h('span',{},label));
    });
    return h('div.vb2-mini-col',{},h('small',{},W(...({req:['Brief','需求'],exec:['Build','执行'],accept:['Review','验收']}[stage]))),cards);
  });
  return h('div.vb2-miniboard',{},h('div.vb2-mini-line'),columns);
}
function workspaceColumn(){
  const tabs=h('div.vb2-work-tabs',{},...['board','document','sources'].map(tab=>button(W(...({board:['Board','画板'],document:['Document','文档'],sources:['Sources','来源']}[tab])),()=>{state.tab=tab;draw();},state.tab===tab?'selected':'ghost')),button('×',()=>{state.sideOpen=false;draw();},'icon vb2-mobile-close',{'aria-label':W('Close workspace','关闭工作区')}));
  const body=h('div.vb2-work-body');
  if(state.tab==='board'){
    body.append(h('div.vb2-row.vb2-between',{},h('strong',{},W('The work, at a glance','一眼看懂工作')),pill(W('Live board','当前画板'),'blue')),boardMini(),button([W('Open board','打开画板'),icon('baton',14)],()=>state.callbacks.go('board')),
      h('div.vb2-divider'),h('strong',{},W('Who is on the team?','谁在协作？')),h('p.vb2-muted',{},W('One coordinator. Specialists when needed.','一位统筹，按需邀请专业岗位。')),
      ...Object.keys(ROLE_NAMES).filter(id=>id!=='orchestrator').map(id=>{const route=S.assignment?.[id];return h('div.vb2-role-row',{},h('span.vb2-role-icon',{style:{background:({analyst:'#ffb8a9',planner:'#afe2ff',maker:'#ffb5dc',coordinator:'#d6f69a',reviewer:'#9ee9df',archivist:'#ffe5a4'})[id]}},icon(id,16),modelBadge(id)),h('span',{},roleName(id)),text('span.vb2-model-name',route?.model||W('Auto','自动')));}),
      h('div.vb2-divider'),button([icon('team',16),W('Compare model drafts','多模型竞稿')],()=>openComparison(({projectId,role,output})=>{state.thread.messages.push(msg('agent',{agentRole:role,projectId,outputId:output.id,text:output.data?.summary||output.kind,model:output.model,provider:output.provider}));persist();})),button([icon('monitor',16),W('Computer & live execution','键鼠控制与执行记录')],()=>state.callbacks.computer()),h('p.vb2-muted',{},W('Every tool action remains visible and controlled.','每一步工具操作都可见、可控制。')));
  }else if(state.tab==='sources'){
    const sources=state.sources.length?state.sources:allSources();body.append(h('strong',{},W('Board evidence','画板材料')),h('p.vb2-muted',{},W('Only confirmed outputs enter the answer context.','只有已确认成果会进入回答上下文。')),...sources.map((s,i)=>button([h('span.vb2-cite',{},i+1),text('span',s.title)],()=>showSource(s),'source')));
    if(!sources.length)body.append(h('p.vb2-muted',{},W('No source material yet. Add a project or a note.','还没有材料。先添加项目或笔记。')));
  }else{
    const docs=S.doc.documents||[];const d=docs.find(x=>x.id===state.docId)||docs[docs.length-1];
    body.append(h('strong',{},W('Working document','工作文档')),h('p.vb2-muted',{},W('Drafts stay on the board until you publish.','草稿保留在画板中，发布后才同步。')));
    if(d){
      const select=h('select.vb2-input',{'aria-label':W('Document','文档'),onchange:e=>{state.docId=e.target.value;draw();}},docs.map(x=>h('option',{value:x.id,selected:x.id===d.id},x.title)));body.append(select);
      const ta=h('textarea.vb2-doc',{value:d.text,rows:18,'aria-label':W('Document draft','文档草稿'),disabled:!canEdit(),'data-keep':'working-document:'+d.id,oninput:e=>{commit(doc=>{const x=doc.documents?.find(x=>x.id===d.id);if(x)x.text=e.target.value;});}});
      body.append(ta,h('div.vb2-row',{},button(W('Copy','复制'),()=>copy(d.text)),button('Markdown',()=>download(d.title+'.md',d.text,'text/markdown')),button('Word (.docx)',()=>exportWord(d))));
    }else body.append(h('div.vb2-card.vb2-empty-doc',{},icon('file',28),h('p',{},W('Turn a conversation into a useful document.','把对话整理成一份可用文档。')),button(W('Draft a project brief','起草项目简报'),()=>send('/doc '+W('Write a project brief from confirmed board sources.','根据画板已确认材料写一份项目简报。')))));
  }
  return h('aside.vb2-workspace',{},tabs,body);
}
function showSource(s){learn('source');modal({title:W('Source material','来源材料')+' · '+s.title,body:h('div',{},pill(s.kind,'blue'),text('pre.vb2-source-text',s.text),text('p.vb2-muted',s.id)),actions:[{label:W('Close','关闭')},...(s.projectId?[{label:W('Open project','打开项目'),onClick:()=>openRoom(s.projectId)}]:[])]});}
function renderAnswer(m){
  const content=h('div.vb2-answer-content');
  const trace=m.steps||[];
  content.append(h('div.vb2-row',{},h('strong',{},m.role==='agent'?roleName(m.agentRole):W('Coordinator AI','统筹 AI')),pill(m.role==='agent'?W('Specialist','专业岗位'):W('Direct answer · one coordinator','直接回答 · 一位统筹'),'idle'),m.model?text('span.vb2-muted.vb2-small',m.providerName?`${m.providerName} · ${m.model}`:m.model):null));
  if(trace.length)content.append(h('details.vb2-trace',{},h('summary',{},W('What happened','发生了什么')+` · ${trace.length}`),h('ol',{},trace.map(s=>text('li',s)))));
  content.append(h('div.vb2-prose'+(m.failed?'.vb2-error':''),{},markdown(m.text,{text:renderGlossaryText,citation:n=>{const source=m.sources?.find(s=>s.id===m.citations?.[n-1]);return source?button('['+n+']',()=>showSource(source),'cite-link',{title:source.title+' · '+source.text.slice(0,300),'aria-label':W('Read source ','查看来源 ')+n}):null;}})));
  if(m.citations?.length)content.append(h('div.vb2-citations',{},...m.citations.map((id,i)=>{const s=m.sources?.find(s=>s.id===id);return s?button([h('span.vb2-cite',{},i+1),text('span',s.title)],()=>showSource(s),'source'):null;}),h('span.vb2-muted.vb2-small',{},W('References identify material; check the source before deciding.','引用用于定位材料，决定前请核对原文。'))));
  const referencedProjects=[...new Set((m.sources||[]).filter(s=>(m.citations||[]).includes(s.id)&&s.projectId).map(s=>s.projectId))].slice(0,2);
  for(const id of referencedProjects){const p=item(id);if(p)content.append(h('div.vb2-card.vb2-inline-project',{},h('span.vb2-role-icon',{},icon(p.ownerRole||'project',17),modelBadge(p.ownerRole,p)),h('div.vb2-grow',{},text('strong',p.title),h('small.vb2-muted',{},roleName(p.ownerRole)+' · '+(p.due||W('No due date','未设截止')))),pill(W(...({idle:['Not started','未开始'],pending:['Needs review','待确认'],done:['Complete','完成'],failed:['Failed','失败']}[p.status]||['Working','进行中']))),button(W('View on board','在画板上看'),()=>state.callbacks.focus(id),'small')));}
  if(m.meterRunId)content.append(button(W('View process & usage','查看过程与用量'),async()=>{const {processDetails}=await import('./runtime-settings.js');processDetails(m);},'ghost'));
  if(m.outputId)content.append(button(W('Open draft for review','打开待确认成果'),()=>openRoom(m.projectId,'outputs')));
  if(m.roundtable)content.append(h('details.vb2-inline-roundtable',{},h('summary',{},W('Roundtable','圆桌')+' · '+m.roundtable.status),...m.roundtable.turns.filter(turn=>!turn.noAddition).map(turn=>h('div.vb2-card',{},h('div.vb2-row',{},h('strong',{},roleName(turn.role)),pill(turn.failed?W('Failed','失败'):turn.stance||W('Contribution','发言'))),text('p.vb2-prose',turn.text))),m.roundtable.summary?renderData(m.roundtable.summary):null));
  if(m.review)content.append(h('details.vb2-card',{},h('summary',{},W('Independent pre-review','独立预审')+' · '+(m.review.failed?W('Unavailable — check manually','暂不可用，请人工核对'):m.review.verdict)),text('p.vb2-prose',m.review.summary),m.review.confidence?pill(W('Confidence: ','把握度：')+m.review.confidence,'blue'):null,text('small.vb2-muted',[m.review.provider,m.review.model].filter(Boolean).join(' · ')),...(m.review.issues||[]).map(i=>text('p',i.claim+' · '+i.reason)),text('small.vb2-muted',W('AI pre-review is advice; final approval stays with you.','AI 预审仅供参考，最终由你确认。'))));
  for(const p of m.proposals||[])content.append(proposalCard(p,m));
  if(!m.failed){
    content.append(h('div.vb2-answer-actions',{},button(m.feedback==='down'?'✓ '+W('Needs improvement','需要改进'):W('Not helpful','没有帮助'),()=>{m.feedback='down';persist();},'ghost'),button(W('For a client','给客户看'),()=>send(W('Rewrite your previous answer as a client update. Keep the same citations and do not send anything.','把上一条回答改写成客户简报，保持相同引用，不要发送。'),{rewriteMessage:m}),'ghost'),button(W('More detail','展开讲讲'),()=>send(W('Expand the previous answer. Use exactly the same source material and explain any uncertainties.','展开上一条回答，使用完全相同的来源，说明仍有哪些不确定。'),{rewriteMessage:m}),'ghost')));
    content.append(h('div.vb2-answer-actions',{},button(W('Copy','复制'),()=>copy(m.text),'ghost'),button(m.feedback==='up'?'✓ '+W('Helpful','有帮助'):W('Helpful','有帮助'),()=>{m.feedback='up';persist();},'ghost'),button(W('Save as team FAQ','保存为团队问答'),()=>pinFAQ(m),'ghost'),button(W('Simpler','说简单点'),()=>send(W('Rewrite this answer in plain language. Keep the same sources.','用简单的话改写此回答，保持来源一致。'),{rewriteMessage:m}),'ghost'),button(W('For my manager','发给负责人'),()=>send(W('Rewrite this answer as a concise update for my manager. Keep the same sources. Do not send it.','把此回答改写成给负责人的简报，保持来源一致，不要发送。'),{rewriteMessage:m}),'ghost')));
  }else content.append(button(W('Retry','重试'),()=>send(m.question||'')));
  content.append(h('span.vb2-muted.vb2-small',{},fmtTime(m.at),m.ms?` · ${(m.ms/1000).toFixed(1)}s`:'',m.delivery==='complete'?' · '+W('Complete response','完整响应'):''));
  return h('article.vb2-answer',{},h('span.vb2-ai-avatar',{},icon(m.agentRole||'orchestrator',18)),content);
}
function proposalCard(p,m){
  const proposalThread=state.thread;
  const names={remember:['Remember a team convention','记住团队约定'],create_card:['Create a project card','新建项目卡'],note:['Add a board note','添加画板笔记'],due:['Update due date','更新截止日期'],decision:['Record a decision','记录决定'],run_role:['Ask a specialist','请专业岗位执行'],handoff:['Preview a handoff','预览交接'],roundtable:['Start a small roundtable','开启小型圆桌'],write_doc:['Save a document draft','保存文档草稿'],plan:['Review work plan','检查工作计划'],ask_human:['Ask the team','请团队回答']};
  return h('div.vb2-proposal'+(p.status==='applied'?'.applied':''),{},h('div.vb2-row',{},pill(W('Proposal','提议'),'blue'),h('strong',{},W(...(names[p.type]||['Proposal','提议']))),p.status?pill(W(...({applied:['Applied','已执行'],cancelled:['Cancelled','已取消'],opened:['Preview opened','已打开预览'],failed:['Failed','失败'],undone:['Undone','已撤销']}[p.status]||['Pending','待确认']))):null),
    text('div.vb2-prose',p.title||p.text||item(p.projectId)?.title||p.linkId),
    p.date?text('p.vb2-muted',p.date):null,p.type==='ask_human'?h('select.vb2-input',{'aria-label':W('Question recipient','问题收件人'),disabled:!!p.status,onchange:e=>{p.recipientId=e.target.value;}},(S.members||[]).map(m=>h('option',{value:m.user_id,selected:m.user_id===p.recipientId},m.display_name||m.email||m.user_id))):null,p.type==='run_role'?h('p.vb2-muted',{},roleName(p.role)+' · '+W('1 model call; result needs review.','1 次模型调用，成果需本人确认。')):null,p.type==='roundtable'?h('p.vb2-muted',{},W('Opens the existing participant and cost review. It does not start calls automatically.','打开现有的成员与调用预览，不会自动开始调用。')):null,
    p.type==='plan'?planCard(p,()=>saveThread(proposalThread).then(safeDraw)):null,p.error?text('p.vb2-error',p.error):null,
    !p.status||p.status==='failed'?h('div.vb2-row',{},button(p.executing?W('Working…','执行中…'):W('Confirm','确认'),()=>applyProposal(p,m),'primary',{disabled:!canEdit()||!ownThread()||!!p.executing}),button(W('Edit','修改'),()=>editProposal(p,m),'',{disabled:!canEdit()||!ownThread()||!!p.executing}),button(W('Cancel','取消'),()=>{p.status='cancelled';persist();},'ghost',{disabled:!ownThread()||!!p.executing})):p.undo&&p.status==='applied'?button(W('Undo this change','撤销此项改动'),()=>undoProposal(p),'ghost',{disabled:!canEdit()||!ownThread()}):null,
    !canEdit()?h('div',{},h('p.vb2-muted',{},W('Reviewers can discuss, but cannot apply board changes.','审阅者可以讨论，不能执行画板改动。')),button(W('Ask an owner to review this proposal','请负责人处理此提议'),()=>{const owner=S.members.find(m=>m.role==='owner');if(!owner)return;modal({title:W('Share this proposal with the owner?','将此提议交给负责人？'),body:text('pre.vb2-source-text',JSON.stringify(p,null,2)),actions:[{label:W('Cancel','取消')},{label:W('Notify owner','通知负责人'),primary:true,onClick:async()=>{try{await notifyMember(owner.user_id,JSON.stringify({type:p.type,title:p.title,text:p.text}).slice(0,1000),'question',p.id);toast(W('The owner was notified.','已通知负责人。'));}catch(e){toast(e.message,'error');return false;}}}]});},'ghost')):null);
}
function editProposal(p,m){
  const fields={};const allowed=['title','text',...(p.type==='due'?['date']:[])];const body=h('div.vb2-stack',{},...allowed.map(k=>{fields[k]=h(k==='text'?'textarea.vb2-input':'input.vb2-input',{value:p[k]||'',type:k==='date'?'date':undefined,rows:5,'aria-label':k});return h('label.vb2-stack',{},W(...({title:['Title','标题'],text:['Content / instruction','内容 / 指令'],date:['Due date','截止日期']}[k])),fields[k]);}));
  modal({title:W('Edit proposal','修改提议'),body,actions:[{label:W('Cancel','取消')},{label:W('Save proposal','保存提议'),primary:true,onClick:()=>{for(const k of allowed)p[k]=fields[k].value;try{Object.assign(p,validateProposal(p,activeContext()));p.status=null;persist();}catch(e){toast(e.message,'error');}}}]});
}
async function applyProposal(p,m){
  if(!canEdit()||!ownThread()||p.executing||p.status&&p.status!=='failed')return;
  const board=S.board?.id,owner=S.user?.id,thread=state.thread;let v;
  try{v=validateProposal(p,activeContext());}catch(e){p.error=e.message;p.status='failed';persist();return;}
  p.executing=true;safeDraw();audit('proposal.confirmed',p.id,{type:p.type,projectId:p.projectId||null});
  try{
    if(board!==S.board?.id||owner!==S.user?.id||!canEdit())throw Error('Board or permissions changed');
    if(v.type==='plan'){p.plan=v.plan;p.status='applied';startPlan(p,()=>saveThread(thread).then(safeDraw));}
    else if(v.type==='create_card'){
      const n=newProject({title:v.title,brief:v.text,ownerRole:v.role,stage:v.stage,x:120+projects().length*35,y:160+projects().length*24});commit(d=>d.items.push(n));p.undo={type:'item',id:n.id,value:JSON.stringify(n)};
    }else if(v.type==='note'){
      const n=newNote({text:v.text,x:140,y:200});commit(d=>d.items.push(n));p.undo={type:'item',id:n.id,value:JSON.stringify(n)};
    }else if(v.type==='due'){
      const before=item(v.projectId)?.due||null;commit(()=>{item(v.projectId).due=v.date;});p.undo={type:'due',id:v.projectId,before,after:v.date};
    }else if(v.type==='write_doc'){
      const d={id:crypto.randomUUID(),title:v.title||W('Project document','项目文档'),text:v.text,at:now(),by:S.user?.id||'local',sources:m.citations||[]};commit(doc=>{doc.documents||=[];doc.documents.push(d);});state.docId=d.id;state.tab='document';p.undo={type:'document',id:d.id,value:JSON.stringify(d)};
    }else if(v.type==='remember'){const memory={id:crypto.randomUUID(),projectId:v.projectId||null,title:v.title,text:v.text,sources:m.citations||[],version:S.board.version,at:now(),by:S.user?.id||'local'};commit(d=>{d.memory||=[];d.memory.push(memory);});p.undo={type:'memory',id:memory.id,value:JSON.stringify(memory)};
    }else if(v.type==='ask_human'){
      const members=S.repo.kind==='cloud'?await S.repo.members(board):[{user_id:'local',role:'owner'}];const recipient=v.recipientId||members.find(x=>x.role==='owner')?.user_id||members[0]?.user_id||'local';
      await askMember({projectId:v.projectId||null,recipientId:recipient,body:v.text});
    }else if(v.type==='decision'){
      const rec=await S.repo.postDiscussion(board,{project_item:v.projectId||null,kind:v.type==='decision'?'decision':'comment',body:(v.type==='ask_human'?'[Question] ':'')+v.text});if(board===S.board?.id){S.discussions.push(rec);emit('discussions');}
    }else if(v.type==='run_role'){
      const out=await runAgent(v.projectId,v.role,v.text);if(!out)throw Error(item(v.projectId)?.error||'The specialist did not return a result');
      if(board===S.board?.id&&owner===S.user?.id){thread.messages.push(msg('agent',{agentRole:v.role,projectId:v.projectId,outputId:out.id,text:out.data?.summary||out.kind,model:out.model,provider:out.provider,providerName:out.providerName,steps:[W('Read the project brief and confirmed handoff material.','读取项目任务和已确认交接材料。'),W('Result saved as a draft; human review is required.','结果已存为草稿，等待本人确认。')]}));}
    }else if(v.type==='handoff'){openHandoff(v.linkId);p.status='opened';}
    else if(v.type==='roundtable'){
      const result=msg('assistant',{text:v.text||W('Small roundtable','小型圆桌'),roundtable:{turns:[],status:'ready'}});thread.messages.push(result);
      openRoundtable(v.projectId,{privateActivity:thread.visibility!=='team',small:true,topic:v.text,onUpdate:data=>{result.roundtable=JSON.parse(JSON.stringify(data));if(data.summary?.decision&&!result.proposals){result.proposals=[{id:crypto.randomUUID(),type:'decision',projectId:v.projectId,text:data.summary.decision}];}saveThread(thread).then(safeDraw);}});p.status='opened';
    }
    p.status||='applied';p.appliedAt=now();p.error=null;
  }catch(e){p.status='failed';p.error=e.message;}
  finally{p.executing=false;await saveThread(thread);if(board===S.board?.id&&owner===S.user?.id)safeDraw();}
}
async function undoProposal(p){
  if(!canEdit()||!ownThread())return;const u=p.undo;
  try{
    if(u.type==='item'){if(JSON.stringify(item(u.id))!==u.value||S.doc.links.some(l=>l.from===u.id||l.to===u.id))throw Error(W('This item has changed. Review it on the board instead.','此项目已发生改动，请到画板检查。'));commit(d=>{d.items=d.items.filter(x=>x.id!==u.id);});}
    if(u.type==='due'){if(item(u.id)?.due!==u.after)throw Error('The due date has changed since this proposal');commit(()=>{if(u.before)item(u.id).due=u.before;else delete item(u.id).due;});}
    if(u.type==='memory'){if(JSON.stringify(S.doc.memory?.find(x=>x.id===u.id))!==u.value)throw Error('This convention was changed');commit(d=>{d.memory=d.memory.filter(x=>x.id!==u.id);});}
    if(u.type==='document'){if(JSON.stringify(S.doc.documents?.find(x=>x.id===u.id))!==u.value)throw Error('This document has been edited');commit(d=>{d.documents=d.documents.filter(x=>x.id!==u.id);});}
    p.status='undone';await audit('proposal.undone',p.id,{type:p.type});await persist();
  }catch(e){toast(e.message,'error');}
}
function pinFAQ(m){
  if(!canEdit())return;modal({title:W('Share this answer with the board?','把此回答分享给画板？'),body:h('div',{},h('p',{},W('This copies the selected answer and source IDs into team knowledge. Your private conversation stays private.','将此回答和来源编号复制到团队知识中，原对话仍保持私有。')),text('div.vb2-prose',m.text)),actions:[{label:W('Cancel','取消')},{label:W('Save team FAQ','保存团队问答'),primary:true,onClick:()=>{commit(d=>{d.knowledge||=[];d.knowledge.push({id:crypto.randomUUID(),title:state.thread.title,text:m.text,sources:m.citations||[],at:now(),by:S.user?.email||'Local'});});toast(W('Saved to knowledge. Publish the board to sync.','已保存到知识，发布画板后同步。'));}}]});
}
async function attachFile(file){
 if(!file)return;const key=attachmentKey();try{const value=await extractDocument(file);if(value.length>55000)throw Error(W('Choose up to 55,000 characters.','请选择不超过 55,000 字符的内容。'));if(key!==attachmentKey())return;const sources=documentSources(file.name,value),preview=h('pre.vb2-source-text',{'data-user-content':true},value);modal({title:W('Review attachment context','检查附件上下文'),wide:true,body:preview,actions:[{label:W('Cancel','取消')},{label:W('Attach to this message','附加到本条消息'),primary:true,onClick:()=>{if(key!==attachmentKey())return false;const files=attached();if(files.reduce((n,f)=>n+f.sources.reduce((n,s)=>n+s.text.length,0),0)+value.length>55000)throw Error('Attachment context limit: 55,000 characters');ls.set(key,[...files,{name:file.name,sources}]);draw();}}]});}catch(e){toast(e.message,'error');}
}
function composer(){
  const scope=state.key,threadId=state.thread?.id;
  const input=h('textarea.vb2-composer-input',{rows:2,maxlength:8000,placeholder:W('Ask about your work, or tell me what you want to move forward…','问问项目进展，或告诉我你想推进什么……'),'aria-label':W('Message the coordinator','向统筹 AI 发消息'),value:state.draft,'data-keep':'coordinator-composer:'+state.thread?.id,disabled:!ownThread(),oninput:e=>{if(scope!==contextKey()||threadId!==state.thread?.id||!ownThread())return;saveDraft(e.target.value);hint.hidden=!/(?:^|\s)[@/][^\s]*$/.test(e.target.value);},onkeydown:e=>{if(e.isComposing||e.keyCode===229)return;if(e.key==='Escape'&&state.busy){state.request?.abort();return;}if(e.key==='ArrowUp'&&!input.value&&!state.busy){const last=[...state.thread.messages].reverse().find(m=>m.role==='user');if(last){saveDraft(last.text);input.value=last.text;}return;}if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(!state.busy)send(input.value);}}});
  const hint=h('div.vb2-command-hints',{hidden:true},...[...COMMANDS.map(c=>'/'+c[S.lang==='zh'?1:0]),...Object.keys(AI_ROLES).map(id=>'@'+id)].map(c=>button(c,()=>{saveDraft(state.draft+c+' ');input.value=state.draft;hint.hidden=true;input.focus();},'ghost')), ...[...projects().map(p=>({type:'project',id:p.id,label:p.title})),...(S.members||[]).map(m=>({type:'person',id:m.user_id,label:m.display_name||m.email||m.user_id}))].map(ref=>button('@'+ref.label,()=>{state.mentions||=[];if(!state.mentions.some(m=>m.id===ref.id))state.mentions.push(ref);saveDraft(state.draft.replace(/@$/,'')+'@'+ref.label+' ');input.value=state.draft;hint.hidden=true;input.focus();},'ghost')));
  const attachments=h('input',{type:'file',hidden:true,accept:'.docx,.txt,.md,.csv,.srt,.vtt',onchange:e=>attachFile(e.target.files?.[0])});
  input.addEventListener('dragover',e=>{if(e.dataTransfer?.types?.includes('Files')||e.dataTransfer?.types?.includes('application/x-vibe-project'))e.preventDefault();});
  input.addEventListener('drop',e=>{e.preventDefault();const id=e.dataTransfer.getData('application/x-vibe-project'),project=item(id);if(project?.type==='project'){state.mentions||=[];state.mentions.push({type:'project',id,label:project.title});saveDraft(state.draft+'@'+project.title+' ');draw();}else attachFile(e.dataTransfer.files?.[0]);});

  return h('div.vb2-composer-wrap',{},hint,h('div.vb2-row',{},...attached().map((f,i)=>button(f.name+' ×',()=>{const a=attached();a.splice(i,1);ls.set(attachmentKey(),a);draw();},'chip'))),h('div.vb2-composer',{},input,attachments,h('div.vb2-row',{},button(icon('attach',17),()=>attachments.click(),'icon',{'aria-label':W('Attach text','附加文本')}),voiceControl(value=>{if(scope!==state.key||threadId!==state.thread?.id)return;saveDraft(state.draft+(state.draft?'\n':'')+value);draw();toast(W('Dictation added. Review before sending.','语音文字已加入草稿，请检查后发送。'));}),button('@',()=>{saveDraft(state.draft+'@');input.value=state.draft;hint.hidden=false;input.focus();},'icon',{'aria-label':W('Mention a role','提及岗位')}),button('/',()=>{hint.hidden=!hint.hidden;input.focus();},'icon',{'aria-label':W('Commands','命令')}),h('span.vb2-muted.vb2-small.vb2-grow',{},W('Enter to send · Shift + Enter for a new line','回车发送 · Shift + 回车换行')),state.busy?button(W('Stop','停止'),()=>{state.request?.abort();},'stop'):button(icon('send',17),()=>send(input.value),'primary',{'aria-label':W('Send message','发送消息'),disabled:!ownThread()}))),h('p.vb2-composer-note',{},icon('key',12),(state.thread.visibility==='team'?W('Shared conversation · Changes wait for confirmation','团队对话 · 所有改动等待确认'):W('Private conversation · Changes wait for your confirmation','私有对话 · 所有改动等待你确认'))));
}
function overview(){
  const ps=projects(),pending=ps.flatMap(p=>(p.outputs||[]).filter(o=>o.status==='pending')).length,failed=ps.filter(p=>p.status==='failed').length;
  const events=[...S.discussions.map(d=>({at:d.created_at,text:d.body})),...S.handoffs.map(h=>({at:h.created_at,text:h.summary}))].filter(e=>state.awaySince&&e.at>state.awaySince).sort((a,b)=>b.at.localeCompare(a.at)).slice(0,3);
  return h('div.vb2-overview',{},h('div.vb2-row.vb2-between',{},h('strong',{},events.length?W('While you were away','你不在时发生了什么'):W('Your work, in view','工作进展，一眼看清')),pill(W('Current board','当前画板'))),events.length?h('ul.vb2-away-events',{},events.map(e=>text('li',e.text?.slice(0,160)))):null,h('div.vb2-overview-stats',{},[[ps.length,W('projects','个项目')],[pending,W('need review','待确认')],[failed,W('failed','失败')]].map(([n,l])=>h('div',{},h('b',{},String(n)),h('span',{},l)))),button(W('Review what needs you','看看哪些事需要我'),()=>state.callbacks.go('inbox'),'ghost'));
}
function onboardingPack(){
 const key='vibe:welcome-pack:'+state.key;if(!preferences().beginner||ls.get(key))return null;
 const member=S.members.find(m=>m.user_id===S.user?.id),mentor=S.members.find(m=>m.user_id===member?.mentor_id)||S.members.find(m=>m.role==='owner'),sources=allSources().sort((a,b)=>Number(b.kind==='output')-Number(a.kind==='output')).slice(0,3);
 return h('section.vb2-card.vb2-stack',{},h('h3',{},W('Your welcome pack','你的入职包')),text('p',member?.assignment||W('Start by understanding the goal, then choose one small contribution.','先了解目标，再选择一件小事作为贡献。')),text('p',W('Your human mentor: ','你的真人导师：')+(mentor?.display_name||mentor?.email||W('Ask the board owner','请找画板负责人'))),h('strong',{},W('Read these first','先读这三样')),...sources.map(s=>button(s.title,()=>showSource(s),'source')),h('div.vb2-row',{},button(W('Find a safe first task','领取适合新人的小任务'),()=>state.callbacks.go('onboarding'),'primary'),button(W('Got it','我知道了'),()=>{ls.set(key,true);draw();},'ghost')));
}
function welcome(){
  const qs=[[W('What is this board about?','这张画板在做什么？'),W('A brief with sources','带来源的项目简报'),'book'],[W('Where are we blocked?','现在卡在哪里？'),W('Dependencies and the next owner','依赖和下一位负责人'),'link'],[W('What needs my review?','有哪些需要我确认？'),W('Decisions, drafts and handoffs','决定、草稿和交接'),'reviewer'],[W('Write a team update','帮我写一份团队简报'),W('A useful draft, ready to edit','可继续编辑的文档草稿'),'file']];
  if(preferences().beginner)qs[0]=[W('I am new. What should I read first?','我是新来的，应该先读什么？'),W('A welcome brief and your human mentor','入职简报与真人导师'),'book'];if(S.board?.role==='reviewer')qs[2]=[W('What materials need my feedback?','哪些材料需要我反馈？'),W('Review the evidence and record your decision','核对材料，记录意见'),'reviewer'];if(!projects().some(p=>(p.outputs||[]).some(o=>o.status==='pending')))qs[2]=[W('What should I do next?','我接下来应该做什么？'),W('One useful step for my role','适合我职责的一步'),'planner'];
  return h('div.vb2-welcome',{},h('span.vb2-welcome-mark',{},icon('orchestrator',26)),h('h1',{},W('What shall we move forward?','今天，一起推进什么？')),h('p',{},W('Ask your coordinator. See the evidence. Decide the next step.','问统筹、看依据，再决定下一步。')),h('div.vb2-starters',{},...qs.map(([q,n,ic])=>button([icon(ic,20),h('span',{},h('strong',{},q),h('small',{},n)),icon('baton',15)],()=>send(q),'starter'))));
}
function draw(){
  if(!state.host)return;
  keepFields(state.host,()=>{
    if(state.loading){clear(state.host,h('div.vb2-loading',{},h('i.spinner'),W('Loading your conversations…','正在读取对话……')));return;}
    const t=state.thread;if(!t)return;
    const log=h('div.vb2-messages',{'aria-live':'polite'},onboardingPack(),overview(),...t.messages.map(m=>m.role==='user'?h('article.vb2-user',{},text('div.vb2-user-bubble',m.text),button(W('Edit & ask again','修改后重问'),()=>{saveDraft(m.text);draw();},'ghost',{disabled:state.busy||!ownThread()})):renderAnswer(m)),!t.messages.length?welcome():null);
    if(t.queued)log.append(h('div.vb2-warning',{},W('Queued on this device. Reconnecting; your message is saved.','消息已保存在本机，正在等待恢复连接。'),button(W('Cancel queued send','取消排队发送'),()=>{delete t.queued;persist();})));
    if(state.busy)log.append(h('div.vb2-answer',{},h('span.vb2-ai-avatar',{},icon('orchestrator',18)),h('div.vb2-stack',{},h('span',{},h('i.spinner'),state.step),h('small.vb2-muted',{},W('Live events are shown as they arrive. Some connections return a complete answer.','事件实时显示，部分连接会返回完整回答。')),text('div.vb2-prose.vb2-live-reply',state.liveText||''))));
    if(!state.busy&&t.messages.length){const last=[...t.messages].reverse().find(m=>m.role==='assistant');if(last)log.append(h('div.vb2-followups',{},...(last.suggestions||[]).map(q=>button(q,()=>send(q),'chip')),button([icon('retry',14),W('Regenerate','重新生成')],()=>{const u=[...t.messages].reverse().find(m=>m.role==='user');if(u)send(u.text);},'ghost')));}
    const chat=h('section.vb2-chat',{},h('header.vb2-chat-top',{},button(icon('chat',16),()=>{state.historyOpen=!state.historyOpen;draw();},'icon vb2-history-toggle',{'aria-label':W('Conversation history','对话历史')}),text('h1',t.title),h('span.vb2-grow'),t.messages.length?handoffButton(t,state.threads,()=>state.thread):null,button('⋯',()=>manageThread(t),'icon',{'aria-label':W('Manage conversation','管理对话')}),button(t.visibility==='team'?W('Shared · make private','已共享 · 改为私有'):W('Share with team','分享给团队'),()=>shareThread(),'small thread-sharing',{disabled:!ownThread()||S.repo?.kind!=='cloud'}),button([icon('orchestrator',14),state.thread.modelRoute?state.thread.modelRoute.model:W('Coordinator · auto','统筹 · 自动')],chooseConversationModel,'chip'),button(icon('frame',16),()=>{state.sideOpen=!state.sideOpen;draw();},'icon vb2-workspace-toggle',{'aria-label':W('Open workspace','打开工作区')})),
      state.error?h('div.vb2-warning',{},W('Cloud conversations are unavailable; local drafts are preserved.','云端对话暂不可用，本机草稿已保留。'),button(W('Retry sync','重试同步'),reloadThreads,'ghost')):null,
      t.syncError?h('div.vb2-warning',{},W('Saved on this device. Cloud sync needs attention.','已存本机，云端同步尚未完成。'),button(W('Retry','重试'),persist,'ghost')):null,
      !ownThread()?h('div.vb2-warning',{},W('Shared conversation · read only. Start your own to continue.','团队共享对话 · 只读。开启自己的对话以继续。'),button(W('Continue privately','转为私有继续'),()=>{const original=t;const fork=addThread();fork.title=original.title;fork.messages=original.messages.map(m=>({...m,id:crypto.randomUUID(),proposals:[]}));persist();},'ghost')):null,
      log,composer());
    state.host.classList.toggle('show-workspace',!!state.sideOpen);state.host.classList.toggle('show-history',!!state.historyOpen);
    clear(state.host,historyColumn(),chat,workspaceColumn());
    if(state.scrollNext){requestAnimationFrame(()=>{log.scrollTop=log.scrollHeight;});state.scrollNext=false;}
  });
}
async function shareThread(){
  const t=state.thread;if(!ownThread()||S.repo?.kind!=='cloud')return;
  modal({title:t.visibility==='private'?W('Share the entire conversation?','分享整段对话？'):W('Make this conversation private?','将此对话设为私有？'),body:h('p',{},t.visibility==='private'?W('All board members will be able to read this conversation, including its imported text. Review the content before sharing.','画板成员可读取整段对话，包括导入的文本。请先确认内容适合分享。'):W('Other members will lose cloud access. Previously copied text cannot be recalled.','其他成员将失去云端访问，已复制的内容无法收回。')),actions:[{label:W('Cancel','取消')},{label:W('Confirm','确认'),primary:true,onClick:async()=>{if(t!==state.thread||!ownsThread(t)||state.busy||S.previewing)return false;t.visibility=t.visibility==='private'?'team':'private';await saveThread(t);draw();}}]});
}
export async function send(question,options={}){
  const q=String(question||'').trim();if(q&&state.loading){state.queued=q;state.queuedOptions=options;return;}if(!q||state.busy||!state.thread||state.key!==contextKey()||!ownThread()||!S.board)return;
  if(options.crossBoard&&state.thread.visibility==='team'){toast(W('Use a private conversation for cross-board material.','请在私有对话中使用跨画板材料。'));return;}
  if(state.thread.queued&&!options.retryUserId){toast(W('Cancel the queued message before sending another.','请先取消排队消息，再发送其他内容。'));return;}
  const command=parseCommand(q);
  if(command&&!options.commandExpanded){
    const go=state.callbacks.go,clearDraft=()=>{state.draft='';ls.del(draftKey(state.thread));const input=state.host?.querySelector('.vb2-composer-input');if(input){input.value='';input._init='';}};
    if(['todo','compare','tour','meeting','cost','help','roundtable'].includes(command.id)){
      clearDraft();
      if(command.id==='todo')go('inbox');
      if(command.id==='compare')openComparison();
      if(command.id==='roundtable')openRoundtable(null,{topic:command.argument,small:true,privateActivity:state.thread.visibility!=='team'});
      if(command.id==='tour'){go('board');const {startBoardTour}=await import('./board-reading.js');startBoardTour(id=>state.callbacks.focus(id));}
      if(command.id==='meeting'){const {meetingDialog}=await import('./workspace-pages.js');meetingDialog(state.callbacks);}
      if(command.id==='cost'){const {policyPanel}=await import('./runtime-settings.js');modal({title:W('Costs and budgets','花费与预算'),wide:true,body:policyPanel()});}
      if(command.id==='help')modal({title:W('Commands and shortcuts','命令与快捷键'),body:h('div.vb2-stack',{},...COMMANDS.map(c=>h('p',{},'/'+c[S.lang==='zh'?1:0]+' · '+c[S.lang==='zh'?3:2])),h('p',{},'Enter · Shift+Enter · Esc · ↑ · Ctrl/⌘+K'))});
      safeDraw();return;
    }
    const prompt={brief:W('Write a project brief for my role using confirmed sources. Recommend three things to read first.','按我的身份写项目简报，用已确认来源，推荐先读的三份材料。'),weekly:W('Prepare an editable weekly update from confirmed sources. Propose write_doc and do not send anything.','根据已确认来源起草可编辑周报，提出 write_doc，不发送。'),away:W('Summarize changes since ','汇总自 ')+(state.awaySince||W('my last visit','我上次访问'))+W('. Include decisions, handoffs and things waiting for me.','. 包括决定、交接以及等待我的事项。')};
    return send(prompt[command.id]+' '+command.argument,{...options,commandExpanded:true});
  }
  const files=attached();options={...options,sources:[...(options.sources||[]),...files.flatMap(f=>f.sources)]};ls.del(attachmentKey());
  const key=state.key,t=state.thread;state.draft='';ls.del(draftKey(t));const field=state.host?.querySelector('.vb2-composer-input');if(field){field.value='';field._init='';}state.busy=true;state.scrollNext=true;const controller=new AbortController();state.request=controller;state.streamRaw='';state.liveText='';
  if(!t.messages.length)t.title=q.replace(/^[/@]\w+\s*/,'').slice(0,90);const prior=t.messages.filter(m=>m.id!==options.retryUserId).slice(-8);const mentions=state.mentions||[];const userMessage=options.retryUserId?t.messages.find(m=>m.id===options.retryUserId):msg('user',{text:q,mentions,attachments:files.map(f=>f.name)});if(!options.retryUserId)t.messages.push(userMessage);
  state.step=W('Finding relevant board material…','正在查找画板相关材料……');draw();
  const previous=options.rewriteMessage||[...prior].reverse().find(m=>m.role==='assistant'&&m.sources?.length);
  const rewriting=(options.rewriteMessage||/rewrite|simpler|plain language|改写|说简单|给老板|给客户/i.test(q))&&previous;
  let sourceSize=0;
  const projectRefs=new Set(mentions.filter(m=>m.type==='project').map(m=>m.id));const eligibleSources=allSources().filter(s=>!projectRefs.size||projectRefs.has(s.projectId)||['glossary'].includes(s.kind));
  let sources=(rewriting?previous.sources:[...eligibleSources.filter(s=>s.kind==='memory'),...(options.sources||[]),...retrieveSources(eligibleSources,q)].filter((s,i,a)=>a.findIndex(x=>x.id===s.id)===i).slice(0,20)).filter(s=>{if(sourceSize+s.text.length>60000)return false;sourceSize+=s.text.length;return true;});state.sources=sources;const started=Date.now();const steps=[W(`Retrieved ${sources.length} board sources; only confirmed outputs were included.`,`检索到 ${sources.length} 项画板来源，仅包含已确认成果。`)];
  const owner=S.user?.id,board=S.board.id;
  try{
    await saveThread(t);if(t.visibility==='team')for(const ref of mentions.filter(m=>m.type==='person'))await notifyMember(ref.id,q.slice(0,1000),'mention',t.id);if(controller.signal.aborted)throw new DOMException('Stopped','AbortError');
    state.step=W('The coordinator is checking sources and preparing an answer…','统筹正在核对材料并准备回答……');safeDraw();
    let res;
    if(S.demo){res={reply:W('This is a local demo. I can show the current board and prepare reversible proposals. Connect your team space and authorize models for AI answers.','这是本机演示。我可以展示画板并准备可撤销提议；真实 AI 回答需要登录团队空间并授权模型。'),citations:sources.slice(0,3).map(s=>s.id),proposals:[],suggestions:[],demo:true};}
    else res=await api.coordinator({question:rewriting?`${q}\nAnswer to rewrite: ${previous.text}`:q,collaborationMode:t.collaborationMode||'auto',sources,sourceCatalog:[...(options.sources||[]),...eligibleSources].map(s=>({id:s.id,title:s.title,kind:s.kind,projectId:s.projectId,characters:s.text.length})),route:t.modelRoute||null,...activeContext(),novice:preferences().beginner,simple:preferences().simple,history:prior.map(m=>({role:m.role,text:m.text})),mentions},controller.signal,(event,value)=>{if(key!==state.key||state.request!==controller)return;if(event==='delta'){state.streamRaw+=value.text;state.liveText=partialReply(state.streamRaw);const el=state.host?.querySelector('.vb2-live-reply');if(el)el.textContent=state.liveText;}if(event==='step')steps.push(value.text);});
    if(res.toolRequests?.length){
      if(controller.signal.aborted||key!==state.key)throw new DOMException('Stopped','AbortError');
      const full=executeReadRequests(res.toolRequests,[...(options.sources||[]),...eligibleSources]);steps.push(W('Read tools completed: ','只读工具已执行：')+res.toolRequests.map(r=>r.name).join(', '));
      sources=[...full,...sources].filter((s,i,a)=>a.findIndex(x=>x.id===s.id)===i).slice(0,20);let length=0;sources=sources.filter(s=>{if(length+s.text.length>58000)return false;length+=s.text.length;return true;});
      res=await api.coordinator({question:q,collaborationMode:t.collaborationMode||'auto',sources,route:t.modelRoute||null,...activeContext(),toolsUsed:true,novice:preferences().beginner,history:prior.map(m=>({role:m.role,text:m.text}))},controller.signal,(event,value)=>{if(event==='step')steps.push(value.text);});
      if(res.toolRequests?.length)throw Error(W('Read limit reached. Narrow the question or choose a source to continue.','本轮读取已达上限，请缩小问题或选择具体来源。'));
    }
    if(controller.signal.aborted)throw new DOMException('Stopped','AbortError');
    if(t.collaborationMode==='review'&&!S.demo){state.step=W('Independent source review · one additional call','独立核对来源 · 额外一次调用');safeDraw();try{res.review=await api.reviewAnswer({question:q,answer:res.reply,citations:res.citations,sources,model:res.model,provider:res.provider},controller.signal);steps.push(W('Independent pre-review completed; human approval is still required.','独立预审已完成，仍由真人最终确认。'));}catch(e){if(e.name==='AbortError')throw e;res.review={failed:true,summary:e.message};}}
    learn('ask');steps.push(res.cache?W('Reused the cached answer. No new provider call was made.','复用了缓存回答，没有新增供应商调用。'):res.delivery==='stream'?W('Received a live model stream. No board changes were executed.','已收到模型实时流，没有自动执行画板改动。'):W('Received one complete coordinator response. No board changes were executed.','已收到统筹完整响应，没有自动执行画板改动。'));
    if(res.rejectedProposals)steps.push(W('Invalid proposals were discarded.','已丢弃无效提议。'));
    t.messages.push(msg('assistant',{...res,text:res.reply,question:q,sources:sources.filter(s=>(res.citations||[]).includes(s.id)),steps,ms:res.ms||Date.now()-started,proposals:(res.proposals||[]).map(p=>({...p,id:crypto.randomUUID()}))}));
  }catch(e){if(e.name!=='AbortError'&&(!e.status||e.status>=502)&&/fetch|network|connect|offline|连不上/i.test(e.message)){t.queued={q,options:{sources, retryUserId:userMessage.id},messageId:userMessage.id,at:now()};}else t.messages.push(msg('assistant',{text:e.name==='AbortError'?W('Stopped receiving. No proposal was applied; a provider may still finish the current request.','已停止接收，没有执行任何提议；供应商仍可能完成本次请求。'):e.message,failed:e.name!=='AbortError',question:q,steps,ms:Date.now()-started}));}
  finally{
    await saveThread(t);if(state.request===controller&&key===state.key&&owner===S.user?.id&&board===S.board?.id){state.busy=false;state.request=null;state.mentions=[];state.scrollNext=true;safeDraw();}
  }
}
export function download(name,value,type='text/plain'){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([value],{type}));a.download=name.replace(/[\\/:]/g,'-');a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}
export async function copy(value){try{await navigator.clipboard.writeText(value);toast(W('Copied','已复制'));}catch{toast(W('Clipboard is unavailable. Select and copy the text.','剪贴板不可用，请选择文字后复制。'),'error');}}
async function exportWord(d){try{download(d.title+'.docx',await makeDocx(d),'application/vnd.openxmlformats-officedocument.wordprocessingml.document');}catch(e){toast(e.message,'error');}}

export function leaveConversationBoard(){
  closeConversationActions();state.request?.abort();state.unwatch();refreshId++;
  Object.assign(state,{key:null,threads:[],thread:null,request:null,busy:false,loading:false,step:'',sources:[],draft:'',
    queued:null,queuedOptions:null,search:'',shared:false,mentions:[],liveText:'',historyOpen:false,sideOpen:false,unwatch:()=>{}});
}
const reconnectTimer=setInterval(async()=>{const t=state.thread;if(!t?.queued||state.busy||state.key!==contextKey()||!ownThread())return;try{await api.config();if(t!==state.thread||!t.queued||state.busy||!ownsThread(t))return;const queued=t.queued;delete t.queued;await saveThread(t);if(t!==state.thread||state.busy||!ownsThread(t))return;send(queued.q,{...queued.options,retryUserId:queued.messageId});}catch{/* leave the saved message queued until the service is reachable */}},7000);reconnectTimer.unref?.();

function chooseConversationModel(){const input=h('select.vb2-input',{'aria-label':W('Conversation model','本段对话模型')},h('option',{value:''},W('Automatic · workspace policy','自动 · 工作空间策略')),...(S.modelProviders||[]).filter(p=>p.status==='ok').flatMap(p=>p.models.filter(m=>m.textOutput).map(m=>h('option',{value:JSON.stringify({provider:p.id,model:m.id}),selected:state.thread.modelRoute?.provider===p.id&&state.thread.modelRoute?.model===m.id},p.name+' · '+m.id))));const t=state.thread;modal({title:W('Model for this conversation','这段对话使用的模型'),body:h('div.vb2-stack',{},input,h('p',{},W('Only this conversation changes. Workspace restrictions and budgets still apply.','仅影响这段对话，仍遵循工作空间限制与预算。'))),actions:[{label:W('Cancel','取消')},{label:W('Save','保存'),primary:true,onClick:()=>{if(t!==state.thread||!ownThread())return false;t.modelRoute=input.value?JSON.parse(input.value):null;persist();}}]});}

function manageThread(t){
 if(!ownThread())return;
 const name=h('input.vb2-input',{value:t.title,maxlength:200,'aria-label':W('Conversation title','对话名称')}),mode=h('select.vb2-input',{'aria-label':W('Collaboration mode','协作方式')},...[['auto','Automatic · specialists by proposal','自动 · 按提议邀请岗位'],['coordinator','Coordinator only','只问统筹'],['review','Always pre-review answers · 1 extra call','回答总是独立预审 · 额外一次调用']].map(([id,en,zh])=>h('option',{value:id,selected:(t.collaborationMode||'auto')===id},W(en,zh))));
 modal({title:W('Manage conversation','管理对话'),body:h('div.vb2-stack',{},name,mode,button(W('Model for this conversation','这段对话使用的模型'),chooseConversationModel),S.repo?.kind==='cloud'?button(t.visibility==='team'?W('Make private','改为私有'):W('Share with team','分享给团队'),shareThread):null,h('p',{},W('Independent pre-review uses a different model family, follows the budget, and never approves an output for you.','独立预审使用不同模型家族，遵循预算，不会替你确认成果。'))),actions:[{label:W('Cancel','取消')},{label:W('Delete…','删除…'),onClick:()=>{modal({title:W('Delete this conversation permanently?','永久删除此对话？'),body:h('p',{},t.title),actions:[{label:W('Cancel','取消')},{label:W('Delete conversation','删除对话'),primary:true,onClick:async()=>{if(t!==state.thread||state.busy)return false;try{await deleteThread(t);state.threads=state.threads.filter(x=>x.id!==t.id);select(state.threads[0]||addThread());draw();}catch(e){toast(e.message,'error');return false;}}}]});}},{label:W('Save title','保存名称'),primary:true,onClick:async()=>{if(!name.value.trim()||t!==state.thread)return false;t.title=name.value.trim();t.collaborationMode=mode.value;await persist();}}]});
}
