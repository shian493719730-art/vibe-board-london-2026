import {openNativeCodex} from './native-codex.js';
import {h,clear,modal,toast,uid} from './ui.js';
import {canUseCompanion} from '../../shared/companion-session.js';
import {S,canEdit,newProject,newNote,ls} from './store.js';
import {client} from './cloud.js';
import {api} from './api.js';
import {mt} from './model-team.js';
import {startActivity,logActivity,finishActivity,openActivity} from './activity.js';
const LOCAL='http://127.0.0.1:49382';
let connection=null;
export function companionStatus(){return {connected:canUseCompanion(connection,S.user?.id,S.board?.id),expiresAt:connection?.expiresAt,board:connection?.board,localSpeech:connection?.scopes?.includes('speech:local-whisper')===true};}
export function transcribeCompanion(payload){if(!companionStatus().connected||!companionStatus().localSpeech)throw Error('Enable local Whisper in the companion scope first.');return connection.request('speech',payload);}
export function connectCompanion(requestCodex=false){
 if(companionStatus().connected&&(!requestCodex||connection.scopes?.includes('codex:selected-thread')))return Promise.resolve(connection);
 if(!S.user||S.repo?.kind!=='cloud'||!canEdit())return Promise.reject(Error(mt('Sign in and open a cloud board as an owner or editor first.','请先登录，并以所有者或编辑者身份打开云端画板。')));
 const userId=S.user.id,boardId=S.board.id,boardName=S.board.name;const nonce=crypto.randomUUID().replaceAll('-','');const popup=window.open(LOCAL+'/companion/?session='+nonce+'#'+nonce,'vibe-companion','width=780,height=650');
 if(!popup)return Promise.reject(Error(mt('Allow this site to open its local companion window.','请允许打开本机接力窗口。')));
 return new Promise((resolve,reject)=>{
  const pending=new Map();let complete=false;
  const timer=setTimeout(()=>{if(!complete){window.removeEventListener('message',listener);reject(Error(mt('Local companion did not connect. Keep npm start running, then try again.','本机接力尚未连接，请保持 npm start 运行后重试。')));}},60000);
  const listener=async e=>{
   if(e.origin!==LOCAL||e.source!==popup||!e.data?.vibeCompanion||e.data.nonce!==nonce)return;
   const d=e.data;
   if(d.type==='ready'){const session=(await client().auth.getSession()).data.session;if(!session||session.user.id!==userId||S.board?.id!==boardId)return;popup.postMessage({vibeCompanion:true,nonce,type:'hello',access:session.access_token,email:S.user.email,board:boardId,boardName,requestCodex},LOCAL);}
   if(d.type==='paired'){complete=true;clearTimeout(timer);const active={popup,paired:true,user:userId,board:boardId,expiresAt:d.expiresAt,scopes:d.scope,request(command,input){
    if(!canUseCompanion(active,S.user?.id,S.board?.id))return Promise.reject(Error('Reconnect the local companion for this board'));
    return new Promise((resolve,reject)=>{const id=uid('cmd_'),timeout=setTimeout(()=>{pending.delete(id);reject(Error('Computer action timed out'));},70000);pending.set(id,{resolve,reject,timeout});popup.postMessage({vibeCompanion:true,nonce,type:'command',id,command,input},LOCAL);});
   }};connection=active;resolve(active);}
   if(d.type==='result'){const p=pending.get(d.id);if(p){clearTimeout(p.timeout);pending.delete(d.id);d.error?p.reject(Error(d.error)):p.resolve(d.result);}}
   if(d.type==='revoked'){if(connection?.popup===popup)connection.paired=false;for(const p of pending.values()){clearTimeout(p.timeout);p.reject(Error('Local authorization revoked'));}pending.clear();}
  };window.addEventListener('message',listener);
 });
}
export function openComputer(onImported){
 let conn=null,runId=null,current=null,stopped=false,working=false,history=[],confirmTicket=null,autoResume=false,ended=false,actionQueue=Promise.resolve();
 const status=h('p.muted',{},mt('Connect your local companion to see and control the test browser.','连接本机接力后，可查看并控制测试浏览器。'));
 const frame=h('img.computer-frame',{alt:mt('Live controlled browser screenshot','受控浏览器的实时截图'),tabindex:0});
 const screen=h('div.computer-screen',{},frame),events=h('ol.computer-events'),confirmation=h('div.computer-confirm'),text=h('input.input',{'aria-label':mt('Text to type','要输入的文字'),placeholder:mt('Type into the focused field','向当前聚焦字段输入文字')});
 const log=(label,detail={})=>{events.append(h('li',{},h('time.muted.small',{},new Date().toLocaleTimeString()),' ',label));events.lastElementChild?.scrollIntoView({block:'nearest'});return logActivity(runId,'computer.action',label,detail);};
 function show(r){current=r;if(r.frame?.src)frame.src=r.frame.src;else if(r.frame?.dataUrl)frame.src=r.frame.dataUrl;status.textContent=r.error||[r.phase,r.url,r.title].filter(Boolean).join(' · ');if(r.snapshot?.text?.includes('SIMULATION RECEIPT'))status.textContent=mt('Simulation receipt received. No employer was contacted.','已收到模拟回执，没有联系任何真实雇主。');}
 function action(input){const pending=actionQueue.then(()=>performAction(input));actionQueue=pending.catch(()=>{});return pending;}
 async function performAction(input){
  if(!conn)throw Error(mt('Connect the local companion first.','请先连接本机接力。'));
  const r=await conn.request('action',input);show(r);
  await log(input.action+(input.label?' · '+input.label:''),{action:input.action,label:input.label,key:input.key,x:input.x,y:input.y,frame:r.frame?.id,phase:r.phase,confirmationRequired:!!r.requiresConfirmation});
  if(r.requiresConfirmation){confirmTicket=r.ticket;await logActivity(runId,'computer.confirmation',mt('Waiting for your confirmation','等待本人确认'),{action:input.action,label:input.label});
   clear(confirmation,h('strong',{},mt('Confirm this simulation submission?','确认执行这次模拟提交？')),h('p',{},mt('Review the visible form and preview. This test sends nothing to an employer.','请核对可见表单和预览，本次测试不会向雇主发送资料。')),h('button.btn.primary',{onclick:()=>decide(true)},mt('Confirm simulation','确认模拟提交')),h('button.btn',{onclick:()=>decide(false)},mt('Cancel','取消')));
  }return r;
 }
 async function decide(approve){try{const r=await conn.request('action',{action:'confirm',ticket:confirmTicket,approve});confirmTicket=null;clear(confirmation);show(r);await log(approve?mt('User confirmed the simulation','本人已确认模拟操作'):mt('User cancelled the action','本人取消操作'));if(approve&&autoResume)await automate();else if(!approve){autoResume=false;await finishActivity(runId,'stopped');}}catch(e){fail(e);}}
 function fail(e){status.textContent=e.message;logActivity(runId,'computer.failed',e.message);toast(e.message,'error');working=false;}
 async function ensure(){if(!conn){status.textContent=mt('Confirm the local scope in the companion window…','请在本机接力窗口确认范围…');conn=await connectCompanion();runId=await startActivity('computer',mt('Resume application · visible browser rehearsal','简历投递 · 可见浏览器演练'));await log(mt('Local companion connected','本机接力已连接'),{expiresAt:conn.expiresAt,scope:'fictional-application:keyboard-mouse'});status.textContent=mt('Connected. Open the fictional form to begin.','已连接，请打开虚构申请表。');}return conn;}
 async function automate(){
  if(working)return;working=true;stopped=false;autoResume=true;
  try{await ensure();const grant=await api.relayStatus();if(!grant.paired)throw Error(mt('Enable model calls on the Access page first.','请先在授权页启用模型调用。'));
   if(!current?.snapshot)await action({action:'open'});
   for(let step=0;step<8&&!stopped;step++){
    status.textContent=mt('AI is choosing the next visible action…','AI 正在选择下一步可见动作…');await log(mt('AI planning the next action','AI 正在规划下一步'),{step:step+1});
    const result=await api.computerNext({goal:'Complete the fictional job application rehearsal using only the fictional candidate. Preview, request user confirmation, and verify the simulation receipt.',snapshot:current.snapshot,history,executionRunId:runId});
    if(stopped)return;
    const p=result.proposal;await log(result.model+' · '+p.reason,{proposal:p,model:result.model,provider:result.provider});
    if(p.action==='done'){if(!current.snapshot?.text?.includes('SIMULATION RECEIPT'))throw Error('Completion requires a visible simulation receipt');await finishActivity(runId,'completed');ended=true;autoResume=false;return;}
    history.push({action:p.action,label:p.label,reason:p.reason});const r=await action(p);if(r.requiresConfirmation)return;
   }
   if(!stopped)status.textContent=mt('Step limit reached. Review the page, then continue if needed.','已到本轮步数上限，请核对页面后再继续。');
  }catch(e){fail(e);await finishActivity(runId,'failed');}finally{working=false;}
 }
 async function importCodex(){try{await ensure();const source=await conn.request('import');const picks=source.blocks.map(b=>({b,input:h('input',{type:'checkbox',checked:true})}));
   modal({title:mt('Choose Codex material to import','选择要接续的 Codex 材料'),wide:true,body:h('div',{},h('p',{},source.source.title+' · '+source.source.checkedAt),picks.map(({b,input})=>h('label.import-row',{},input,h('div',{},h('strong',{'data-user-content':'1'},b.title),h('p',{'data-user-content':'1'},b.text))))),actions:[{label:mt('Cancel','取消')},{label:mt('Create private test board','创建私有测试画板'),primary:true,onClick:async()=>{
    const selected=picks.filter(x=>x.input.checked).map(x=>x.b);if(!selected.length)return false;
    const brief=selected.map(x=>x.title+'\n'+x.text).join('\n\n');
    const titles=mt(['Resume automation: scope and decisions','Application materials and browser rehearsal','Receipt review and archive'],['简历自动投递：范围与决策','申请材料与网页演练','回执核对与归档']);
    const ps=titles.map((title,i)=>newProject({title,x:40+i*380,y:180,stage:['req','exec','accept'][i],ownerRole:['analyst','maker','reviewer'][i],brief:i===0?brief:mt('Use only confirmed upstream materials. This is a rehearsal; do not submit a real application.','只使用已确认的上游材料。本次为演练，不提交真实申请。'),members:[...([['analyst','planner'],['maker','coordinator'],['reviewer','archivist']][i])].map(role=>({id:uid('m_'),kind:'ai',role,name:role}))}));
    const doc={schema:1,items:[...ps,newNote({x:40,y:20,w:1050,h:110,text:mt('Codex handoff · selected private workflow material. All new AI outputs remain drafts until confirmed. Open Computer for the fictional application rehearsal.','Codex 接续 · 已选择的私有流程材料。新 AI 成果确认前均为草稿。打开网页控制可演练虚构申请表。')})],links:[{id:uid('l_'),from:ps[0].id,to:ps[1].id,label:mt('Task sheet + plan','任务单 + 计划')},{id:uid('l_'),from:ps[1].id,to:ps[2].id,label:mt('Package + task sheet','成果包 + 任务单')}],source:{...source.source,selectedBlocks:selected.map(x=>x.id)}};
    let b;if(S.board?.role==='owner'&&!S.dirty&&!S.doc.items.length){const r=await S.repo.publish(S.board.id,S.board.version,doc,'Selected Codex handoff');if(r.conflict)throw Error('The board changed; pull the latest version before importing');b={id:S.board.id};S.repo.clearDraft?.(b.id);}else b=await S.repo.createBoard(mt('Resume automation · Codex handoff','简历自动投递 · Codex 接续'),doc);await log(mt('Selected Codex material imported into a private board','已将所选 Codex 材料导入私有画板'),{boardId:b.id,blocks:selected.map(x=>x.id)});m.close();if(onImported)await onImported(b.id);else{ls.set('relay:last:cloud',b.id);location.reload();}
   }}]});
  }catch(e){fail(e);}}
 const button=(en,zh,fn)=>h('button.btn',{type:'button',onclick:()=>Promise.resolve(fn()).catch(fail)},mt(en,zh));
 frame.onclick=e=>{const r=frame.getBoundingClientRect();action({action:'click',x:Math.round((e.clientX-r.left)*frame.naturalWidth/r.width),y:Math.round((e.clientY-r.top)*frame.naturalHeight/r.height)}).catch(fail);frame.focus();};
 frame.onkeydown=e=>{if(['Tab','Enter','Escape','Backspace','Delete','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();action({action:'key',key:e.shiftKey&&e.key==='Tab'?'Shift+Tab':e.key}).catch(fail);}};
 const m=modal({title:mt('Computer · visible local relay','网页控制 · 可见本机接力'),wide:true,body:h('div.computer-layout',{},h('section',{},status,h('div.computer-toolbar',{},button('Connect companion','连接本机接力',ensure),button('Live Codex conversation','真实 Codex 会话',openNativeCodex),button('Import Codex project','接续 Codex 项目',importCodex),button('Open test form','打开测试表单',async()=>{await ensure();await action({action:'open'});}),button('Run AI rehearsal','AI 自动演练',automate),button('Refresh screenshot','刷新截图',()=>action({action:'snapshot'})),button('Pause','暂停',()=>{stopped=true;return action({action:'pause'});}),button('Resume','继续',()=>action({action:'resume'})),button('Stop','停止',async()=>{stopped=true;autoResume=false;await action({action:'stop'});await finishActivity(runId,'stopped');}),button('Execution details','执行详情',()=>openActivity(runId))),screen,h('div.computer-toolbar',{},text,button('Type text','输入文字',()=>action({action:'type',text:text.value})),button('Tab','Tab',()=>action({action:'key',key:'Tab'})),button('Enter','回车',()=>action({action:'key',key:'Enter'})),button('Scroll down','向下滚动',()=>action({action:'scroll',dy:500})),button('Scroll up','向上滚动',()=>action({action:'scroll',dy:-500}))),confirmation),h('aside',{},h('h3',{},mt('What happened','发生了什么')),events)),className:'computer-modal',onClose:()=>{stopped=true;autoResume=false;if(runId&&!ended)finishActivity(runId,'stopped');}});
 return m;
}
