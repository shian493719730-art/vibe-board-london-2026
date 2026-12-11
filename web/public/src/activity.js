import {h,clear,modal,fmtTime,uid,toast} from './ui.js';
import {S,emit,ls} from './store.js';
import {getLang} from './i18n.js';
const tr=(en,zh)=>getLang()==='zh'?zh:en;
const key=()=>`vibe:activity:${S.user?.id||'local'}:${S.board?.id||'none'}`;
let runs=[],loadedKey='',queue=Promise.resolve(),view=null;
const caches=new Map(),owners=new Map();
function redact(value){if(typeof value==='string')return value.replace(/Bearer\s+[A-Za-z0-9._-]+/gi,'Bearer [redacted]').replace(/(?:sk-|sb_secret_)[A-Za-z0-9_-]{12,}/g,'[redacted]');if(Array.isArray(value))return value.map(redact);if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,/^(?:authorization|password|api_?key|access_?token|refresh_?token|secret|cookie)$/i.test(k)?'[redacted]':redact(v)]));return value;}
function find(id){local();return owners.get(id);}
function saveRun(r){ls.set(r._cacheKey,caches.get(r._cacheKey).slice(0,50).map(({_cacheKey,...row})=>row));emit('activity');if(r._cacheKey===key())view?.();}
function local(){if(loadedKey!==key()){loadedKey=key();runs=caches.get(loadedKey)||ls.get(loadedKey,[]);caches.set(loadedKey,runs);for(const r of runs){r._cacheKey=loadedKey;owners.set(r.id,r);}}return runs;}
function save(){ls.set(key(),local().slice(0,50).map(({_cacheKey,...row})=>row));emit('activity');view?.();}
async function sb(){return S.repo?.kind==='cloud'?(await import('./cloud.js')).client():null;}
function enqueue(fn){queue=queue.then(fn).catch(e=>{const r=local().find(r=>r.status==='running');if(r)r.syncError=e.message;save();});return queue;}
export async function startActivity(kind,title,project_item=null,{localOnly=false}={}){
 const boardId=S.board?.id;if(!boardId)return null;
 const run={id:crypto.randomUUID(),board_id:boardId,kind,localOnly,title:String(title).slice(0,400),project_item,status:'running',created_at:new Date().toISOString(),events:[]};
 local();run._cacheKey=key();owners.set(run.id,run);runs.unshift(run);save();const c=localOnly?null:await sb();if(c){const {error}=await c.from('execution_runs').insert(Object.fromEntries(Object.entries(run).filter(([k])=>k!=='events'&&k!=='_cacheKey'&&k!=='localOnly')));if(error){run.syncError=error.message;save();}}
 return run.id;
}
export function logActivity(runId,kind,label,detail={}){
 if(!runId)return Promise.resolve();const r=find(runId);if(!r)return Promise.resolve();
 const event={id:uid('event_'),run_id:runId,board_id:r.board_id,kind,label:String(label).slice(0,400),detail:redact(detail),created_at:new Date().toISOString()};r.events.push(event);saveRun(r);
 return enqueue(async()=>{const c=r.localOnly?null:await sb();if(c){const {id,...row}=event;const {error}=await c.from('execution_events').insert(row);if(error)throw error;}});
}
export async function finishActivity(runId,status='completed'){
 const r=find(runId);if(!r)return;r.status=status;r.finished_at=new Date().toISOString();saveRun(r);
 await enqueue(async()=>{const c=r.localOnly?null:await sb();if(c){const {error}=await c.from('execution_runs').update({status,finished_at:r.finished_at}).eq('id',runId);if(error)throw error;}});
}
export async function traceRequest(path,body){
 const role=body?.role||(/summary/.test(path)?'orchestrator':null);
 const own=!body?.executionRunId;
 const runId=body?.executionRunId||await startActivity(role?'agent:'+role:path.split('/').slice(-2).join('/'),body?.context?.project?.title||body?.topic||body?.goal||tr('AI request','AI 请求'),body?.context?.project?.id||null);
 await logActivity(runId,'model.request',tr('Model request started','开始调用模型'),{path,role,route:body?.route||null,project:body?.context?.project?.title||null,confirmedOutputs:body?.context?.project?.outputs?.length||0,confirmedHandoffs:body?.context?.received?.length||0});
 return {runId,own,at:Date.now()};
}
export async function traceResult(trace,data,error){
 if(!trace)return;
 await logActivity(trace.runId,error?'model.failed':'model.result',error?tr('Model request failed','模型调用失败'):tr('Model reply received','收到模型回复'),error?{message:error.message,status:error.status,code:error.code}:{model:data.model,provider:data.provider,ms:data.ms||Date.now()-trace.at,usage:data.usage||null,role:data.role,nextRole:data.nextRole||null,result:data});
 if(trace.own)await finishActivity(trace.runId,error?'failed':'completed');
}
async function refresh(){
 const c=await sb();if(!c)return;
 const {data,error}=await c.from('execution_runs').select('*').eq('board_id',S.board.id).order('created_at',{ascending:false}).limit(30);if(error)throw error;
 for(const row of data){let r=local().find(x=>x.id===row.id);if(!r){r={...row,events:[],_cacheKey:key()};owners.set(r.id,r);runs.push(r);}else Object.assign(r,row);const e=await c.from('execution_events').select('*').eq('run_id',row.id).order('id');if(e.error)throw e.error;r.events=e.data;}
 runs.sort((a,b)=>b.created_at.localeCompare(a.created_at));save();
}
export const activityRuns=()=>local().map(r=>({...r,events:[...r.events]}));
export async function watchRoundtableDirections(runId,receive){const c=await sb();if(!c)return ()=>{};const board=S.board?.id,user=S.user?.id;const channel=c.channel('roundtable-direction:'+runId+':'+crypto.randomUUID()).on('postgres_changes',{event:'INSERT',schema:'public',table:'execution_events',filter:'run_id=eq.'+runId},({new:e})=>{if(S.board?.id===board&&S.user?.id===user&&e.kind==='roundtable.intervention'&&e.actor_id!==user&&typeof e.detail?.text==='string')receive({role:'human',actorId:e.actor_id,name:S.members?.find(m=>m.user_id===e.actor_id)?.display_name||tr('Teammate','队友'),stance:tr('Human direction','真人指示'),text:e.detail.text.slice(0,1200)});}).subscribe();return ()=>c.removeChannel(channel);}
function directionControl(run){if(run.kind!=='roundtable'||run.status!=='running'||run.localOnly)return null;const input=h('input.input',{maxlength:1200,'aria-label':tr('Direction to the live roundtable','向正在进行的圆桌插话')});return h('div.inline-form',{},input,h('button.btn',{type:'button',onclick:async()=>{if(!input.value.trim())return;try{await logActivity(run.id,'roundtable.intervention',tr('Human direction','真人指示'),{text:input.value.trim()});input.value='';}catch(e){toast(e.message,'error');}}},tr('Add direction','加入指示')));}
export function openActivity(runId){
 let selected=runId||local()[0]?.id;const body=h('div.activity-layout');
 const draw=()=>{const list=local(),r=list.find(x=>x.id===selected)||list[0];selected=r?.id;
  clear(body,h('aside.activity-runs',{},h('button.btn.sm',{type:'button',onclick:()=>refresh().catch(e=>toast(e.message,'error'))},tr('Pull latest events','拉取最新记录')),list.map(x=>h('button.activity-run'+(x.id===selected?'.selected':''),{type:'button',onclick:()=>{selected=x.id;draw();}},h('strong',{'data-user-content':'1'},x.title),h('small',{},`${x.status} · ${fmtTime(x.created_at)}`)))),
   h('section.activity-events',{},r?h('div',{},h('h3',{'data-user-content':'1'},r.title),r.syncError?h('p.warn-text',{},tr('Cloud log sync needs attention: ','云端记录同步需要处理：')+r.syncError):null,h('p.muted.small',{},tr('Visible actions, requests and results. API secrets and hidden model reasoning are not recorded.','这里展示可见动作、请求和结果，不记录 API 密钥或模型内部推理。')),
    directionControl(r),h('ol',{},r.events.map(e=>h('li.activity-event',{},h('header',{},h('strong',{},e.label),h('time.muted.small',{},fmtTime(e.created_at))),h('small.mono',{},e.kind),h('details',{},h('summary',{},tr('View details','查看详情')),h('pre',{'data-user-content':'1'},JSON.stringify(e.detail,null,2))))))):h('p.empty',{},tr('Run an AI role or start a roundtable to see every step here.','运行岗位或开始圆桌后，这里会显示每一步。'))));
 };view=draw;draw();
 const m=modal({title:tr('Execution log','执行记录'),wide:true,body,onClose:()=>{view=null;channel?.unsubscribe();}});
 let channel;
 sb().then(c=>{if(!c)return;channel=c.channel('execution-events:'+S.board.id+':'+uid()).on('postgres_changes',{event:'INSERT',schema:'public',table:'execution_events',filter:'board_id=eq.'+S.board.id},()=>refresh().catch(()=>{})).subscribe();refresh().catch(e=>toast(e.message,'error'));});
 return m;
}
