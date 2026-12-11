import {h,icon,modal,clear,toast,uid} from './ui.js';
import {S,projects,item,canEdit,commit} from './store.js';
import {api} from './api.js';
import {buildContext,renderData} from './work.js';
import {W,button,pill,ROLE_NAMES} from './conversation.js';
export function openComparison(onChoose){
  if(!canEdit()){toast(W('Reviewers cannot start production calls.','审阅者不能启动成果制作。'));return;}
  const pid=h('select.vb2-input',{'aria-label':W('Project','项目')},projects().map(p=>h('option',{value:p.id},p.title)));
  const role=h('select.vb2-input',{'aria-label':W('Role','岗位')},Object.keys(ROLE_NAMES).filter(id=>id!=='orchestrator').map(id=>h('option',{value:id},W(...ROLE_NAMES[id]))));
  const instruction=h('textarea.vb2-input',{rows:4,maxlength:4000,'aria-label':W('Comparison task','竞稿任务'),placeholder:W('Give the same task and acceptance criteria to every candidate.','给每位候选相同的任务和验收标准。')});
  const routes=(S.modelProviders||[]).filter(p=>p.status==='ok').flatMap(p=>p.models.filter(m=>m.textOutput).map(m=>({provider:p.id,model:m.id,name:p.name+' · '+m.id})));
  if(!routes.length){toast(W('Connect text models first.','请先连接文字模型。'));return;}
  const selectors=[0,1,2].map((n)=>h('select.vb2-input',{'aria-label':W('Candidate ','候选 ')+(n+1)},h('option',{value:''},W('Skip this candidate','不使用此候选')),routes.map((r,i)=>h('option',{value:String(i),selected:n<2&&i===n},r.name))));
  const notice=h('div.vb2-muted');let setup;
  setup=modal({title:W('Multi-model drafts','多模型竞稿'),wide:true,body:h('div.vb2-stack',{},h('p',{},W('Compare 2–3 models on the same project context. Each candidate is one real model call. Prices are not configured; the cost is unknown. Nothing is saved to the project until you choose a draft.','在相同项目上下文中比较 2–3 个模型，每位候选产生一次真实调用。未配置单价，费用未知；选择前不会把候选写进项目。')),h('div.vb2-grid2',{},pid,role),instruction,selectors,notice),actions:[{label:W('Cancel','取消')},{label:W('Generate candidates','生成候选'),primary:true,onClick:()=>{
    const selected=[...new Set(selectors.map(s=>s.value).filter(s=>s!==''))].map(i=>routes[Number(i)]);
    if(selected.length<2||!item(pid.value)||!instruction.value.trim()){notice.textContent=W('Choose a project, two different models and a task.','请选择项目、两个不同模型，并填写任务。');return false;}
    setup.close();runComparison({projectId:pid.value,roleId:role.value,instruction:instruction.value,selected,onChoose});
  }}]});
}
async function runComparison({projectId,roleId,instruction,selected,onChoose}){
  const board=S.board?.id,owner=S.user?.id,groupId=uid('compare_'),context=buildContext(projectId,roleId,instruction);
  const results=selected.map(route=>({route,status:'running'}));const body=h('div.vb2-comparison');let saved=false;
  const draw=()=>clear(body,...results.map((r,i)=>h('article.vb2-card',{},h('div.vb2-row',{},pill(String.fromCharCode(65+i),'blue'),h('strong',{},r.route.model)),h('p.vb2-muted',{},r.route.provider),r.status==='running'?h('p',{},h('i.spinner'),W('Generating…','生成中…')):r.error?h('p.vb2-error',{},r.error):[renderData(r.value.data),h('p.vb2-muted',{},`${r.value.model} · ${r.ms} ms`),button(saved?W('Draft selected','已选择草稿'):W('Choose this draft','选择此草稿'),()=>{
    if(saved||!canEdit()||S.board?.id!==board||S.user?.id!==owner||!item(projectId)){toast(W('The board or permissions changed.','画板或权限已变化。'));return;}
    const o={id:uid('o_'),role:roleId,kind:r.value.kind,data:r.value.data,status:'pending',model:r.value.model,provider:r.value.provider,providerName:r.value.providerName,usage:r.value.usage,at:new Date().toISOString(),comparison:{groupId,candidates:results.map(x=>({provider:x.route.provider,model:x.route.model,status:x.error?'failed':x.status,ms:x.ms||null})),selected:i}};
    commit(()=>{const p=item(projectId);p.outputs||=[];p.outputs.push(o);p.status='pending';});saved=true;onChoose?.({projectId,role:roleId,output:o});draw();toast(W('Draft saved for human review.','草稿已保存，等待本人确认。'));
  },'primary',{disabled:saved})])));
  modal({title:W('Compare candidates','对比候选'),body,wide:true,actions:[{label:W('Close','关闭')}]});draw();
  await Promise.allSettled(results.map(async r=>{const start=Date.now();try{r.value=await api.runAgent(roleId,{...context,modelRoute:r.route});r.status='complete';}catch(e){r.error=e.message;r.status='failed';}r.ms=Date.now()-start;draw();}));
}
