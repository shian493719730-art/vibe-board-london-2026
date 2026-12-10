import {h, clear, icon, modal, popover, closePopover, toast, uid, fmtTime} from './ui.js';
import {S, canEdit, commit, item, projects, emit} from './store.js';
import {AI_ROLES} from '../../shared/roles.js';
import {rank} from '../../shared/providers.js';
import {bindProjectRoute} from '../../shared/model-bindings.js';
import {modelGlyph, effectiveRoute} from './model-badges.js';
import {setRoute} from './api.js';
import {getLang, t} from './i18n.js';

export const mt=(en,zh)=>getLang()==='zh'?zh:en;
export const MODEL_DRAG='application/x-vibe-board-model';
export const catalogModels=()=> (S.modelProviders||[]).filter(p=>p.status==='ok').flatMap(p=>p.models.filter(m=>m.textOutput!==false).map(m=>({...m,provider:p.id,providerName:p.name})));
export const modelMeta=route=>S.modelProviders?.find(p=>p.id===route?.provider)?.models.find(m=>m.id===route?.model);
export function verificationLabel(v){return v?.state==='passed'?mt('Passed','已通过'):v?.state==='failed'?mt('Failed','失败'):mt('Unverified','未验证');}
export function verificationPill(route){
  const v=modelMeta(route)?.verification;
  return h('span.model-check.'+(v?.state||'unverified'),{tip:(v?.protocol||'')+(v?.checkedAt?' · '+fmtTime(v.checkedAt):'')},verificationLabel(v));
}
export function modelToken(m,{compact=false,onChoose}={}){
  const route={provider:m.provider,model:m.id};
  let dragged=false;
  return h('button.model-token'+(compact?'.compact':''),{type:'button',disabled:!canEdit(),'data-model':m.id,'data-provider':m.provider,
    tip:mt('Drag into a project or onto an AI role. Click to choose a project.','拖入项目或 AI 岗位。也可以点击选择项目。')+'\n'+m.providerName+' · '+m.id,
    onpointerdown:e=>{dragged=false;startModelDrag(e,route,()=>{dragged=true;});},
    ondragstart:e=>e.preventDefault(),
    onclick:()=>{if(dragged){dragged=false;return;}onChoose?onChoose(route):chooseProjectModel(route);}},
    modelGlyph(route),h('span.model-token-label',{'data-user-content':'1'},compact?shortModel(m.id):m.id),compact?null:h('span.muted.small',{'data-user-content':'1'},m.providerName),verificationPill(route));
}
const shortModel=id=>id.replace(/^(claude-|gemini-|deepseek-|models\/)/i,'').slice(0,22);
export function clearModelDrag(){document.body.classList.remove('dragging-model');document.querySelectorAll('.model-drop-hot').forEach(el=>el.classList.remove('model-drop-hot'));}
function startModelDrag(e,route,onDrag){
  if(e.button!==0||!canEdit())return;
  const source=e.currentTarget,sx=e.clientX,sy=e.clientY;let ghost,target;
  source.setPointerCapture(e.pointerId);
  const move=ev=>{
    if(ev.pointerId!==e.pointerId)return;
    if(!ghost&&Math.hypot(ev.clientX-sx,ev.clientY-sy)<6)return;
    if(!ghost){onDrag();ghost=h('div.model-drag-ghost',{},modelGlyph(route),h('span',{'data-user-content':'1'},route.model));document.body.append(ghost);document.body.classList.add('dragging-model');}
    ghost.style.left=ev.clientX+14+'px';ghost.style.top=ev.clientY+14+'px';
    target?.classList.remove('model-drop-hot');
    target=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('[data-model-project],[data-default-model-role]');
    target?.classList.add('model-drop-hot');
  };
  const end=ev=>{
    if(ev.pointerId!==e.pointerId)return;
    source.removeEventListener('pointermove',move);source.removeEventListener('pointerup',end);source.removeEventListener('pointercancel',end);source.removeEventListener('lostpointercapture',end);
    source.releasePointerCapture(e.pointerId);ghost?.remove();clearModelDrag();
    if(!ghost||ev.type!=='pointerup'||!target||!canEdit())return;
    const pid=target.dataset.modelProject,role=target.dataset.modelTargetRole;
    if(pid&&role)assignProjectModel(pid,role,route);
    else if(pid)chooseProjectModel(route,pid);
    else if(target.dataset.defaultModelRole){setRoute(target.dataset.defaultModelRole,route);emit('models');toast(mt('Default role model updated.','岗位默认模型已更新。'));}
  };
  source.addEventListener('pointermove',move);source.addEventListener('pointerup',end);source.addEventListener('pointercancel',end);source.addEventListener('lostpointercapture',end);
}
export function renderModelShelf(el){
  const all=catalogModels();
  const families=['gpt','claude','codex','gemini','deepseek','qwen','grok'];
  const picks=families.map(f=>{
    const models=all.filter(m=>m.id.toLowerCase().includes(f)&&!(f==='gpt'&&/codex/i.test(m.id)));
    return rank(models.filter(m=>m.verification?.state==='passed'))[0]||rank(models.filter(m=>m.verification?.state!=='failed'))[0]||rank(models)[0];
  }).filter(Boolean);
  clear(el,h('div.model-shelf-head',{},icon('cpu',15),h('strong',{},mt('Model pieces','模型棋子')),h('span.muted.small',{},mt('Drag to a project','拖入项目'))),
    h('div.model-shelf-pieces',{},picks.map(m=>modelToken(m,{compact:true})),h('button.btn.sm',{type:'button',onclick:e=>openModelLibrary(e.currentTarget)},mt('All models','全部模型'))));
}
export function openModelLibrary(anchor,{projectId,role}={}){
  const query=h('input.input',{type:'search',placeholder:mt('Search every text model…','搜索全部文字模型…'),'aria-label':mt('Search models','搜索模型')});
  const filter=h('select.select.sm',{'aria-label':mt('Verification filter','核对状态筛选')},[['',mt('All statuses','全部状态')],['passed',mt('Passed','已通过')],['failed',mt('Failed','失败')],['unverified',mt('Unverified','未验证')]].map(([value,label])=>h('option',{value},label)));
  const list=h('div.model-library-list'), count=h('p.muted.small');
  let popup;
  const draw=()=>{
    const q=query.value.toLowerCase().trim();
    const models=catalogModels().filter(m=>(!q||(m.id+' '+m.providerName).toLowerCase().includes(q))&&(!filter.value||(m.verification?.state||'unverified')===filter.value));
    count.textContent=mt(`${models.length} text models · drag or click`,`${models.length} 个文字模型 · 拖入或点击`);
    clear(list,models.map(m=>modelToken(m,{onChoose:route=>{popup();chooseProjectModel(route,projectId,role);}})));
  };
  query.addEventListener('input',draw);filter.addEventListener('change',draw);draw();
  popup=popover(anchor,h('div.model-library',{},h('strong',{},mt('Build your AI team','组建 AI 团队')),query,filter,count,list));
  query.focus();
}
function currentCatalogRoute(route){return catalogModels().some(m=>m.provider===route?.provider&&m.id===route?.model);}
export function assignProjectModel(projectId,role,route){
  if(!canEdit()||!currentCatalogRoute(route)||!AI_ROLES[role]||item(projectId)?.type!=='project')return false;
  commit(()=>bindProjectRoute(item(projectId),role,route,AI_ROLES,uid('m_')));
  toast(mt('Model assigned. Run the role when you are ready.','模型已分配，准备好后再运行岗位。'));
  return true;
}
export function chooseProjectModel(route,projectId,role){
  closePopover();
  if(!canEdit()||!currentCatalogRoute(route))return;
  const ps=projects();if(!ps.length){toast(mt('Create a project first.','请先创建一个项目。'));return;}
  const chosen=projectId||ps.find(p=>S.sel.has(p.id))?.id||ps[0].id;
  const select=h('select.select',{'aria-label':mt('Target project','目标项目')},ps.map(p=>h('option',{value:p.id,selected:p.id===chosen},p.title)));
  const roles=h('select.select',{'aria-label':mt('AI role','AI 岗位')},Object.values(AI_ROLES).filter(r=>r.id!=='orchestrator').map(r=>h('option',{value:r.id,selected:r.id===(role||item(chosen)?.ownerRole)},r.name)));
  select.addEventListener('change',()=>{roles.value=item(select.value)?.ownerRole||'analyst';});
  const v=modelMeta(route)?.verification;
  modal({title:mt('Assign model to project','分配模型到项目'),body:h('div.model-assign-form',{},modelGlyph(route),h('strong',{'data-user-content':'1'},route.model),verificationPill(route),
    v?.state==='failed'?h('p.alert.bad',{},mt('This route failed its last check. You can still assign it for a manual retry.','此线路上次核对失败，仍可分配后手动重试。')):null,
    h('label',{},mt('Project','项目'),select),h('label',{},mt('Responsibility','负责岗位'),roles),h('p.muted.small',{},mt('Only this project changes. Existing role bindings are replaced. No API request is sent.','只修改此项目。已有同岗位将更新模型；不会发送 API 请求。'))),
    actions:[{label:mt('Cancel','取消')},{label:mt('Assign model','分配模型'),primary:true,onClick:()=>assignProjectModel(select.value,roles.value,route)}]});
}
export function wireModelDrop(el,{projectId,role,onAssigned}={}){
  if(projectId)el.dataset.modelProject=projectId;
  if(role)el.dataset[projectId?'modelTargetRole':'defaultModelRole']=role;
  const isModel=e=>[...(e.dataTransfer?.types||[])].includes(MODEL_DRAG);
  el.addEventListener('dragover',e=>{if(!isModel(e)||!canEdit())return;e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='copy';el.classList.add('model-drop-hot');});
  el.addEventListener('dragleave',e=>{if(!el.contains(e.relatedTarget))el.classList.remove('model-drop-hot');});
  el.addEventListener('drop',e=>{
    if(!isModel(e))return;e.preventDefault();e.stopPropagation();clearModelDrag();if(!canEdit())return;
    let route;try{route=JSON.parse(e.dataTransfer.getData(MODEL_DRAG));}catch{return;}
    if(!currentCatalogRoute(route))return;
    if(projectId&&role)assignProjectModel(projectId,role,route);
    else if(projectId)chooseProjectModel(route,projectId);
    else if(role){setRoute(role,route);emit('models');toast(mt('Default role model updated.','岗位默认模型已更新。'));}
    onAssigned?.();
  });
  return el;
}
export function projectTeam(project){
  const members=(project.members||[]).filter(m=>m.kind==='ai');
  return wireModelDrop(h('div.project-team-frame',{'aria-label':mt('Project team frame','项目团队框架')},
    h('div.team-frame-head',{},h('span',{},mt('AI team','AI 团队')),canEdit()?h('button.team-add',{type:'button','aria-label':mt('Add model to project','添加模型到项目'),onclick:e=>{e.stopPropagation();openModelLibrary(e.currentTarget,{projectId:project.id});}},icon('plus',13)):null),
    h('div.team-model-pieces',{},members.map(m=>{
      const route=effectiveRoute(m.role,project);
      return wireModelDrop(h('button.team-model-piece',{type:'button','data-model-role':m.role,tip:t(AI_ROLES[m.role]?.name||m.name)+' · '+(route?.model||mt('Automatic','自动')),
        onclick:e=>{e.stopPropagation();openModelLibrary(e.currentTarget,{projectId:project.id,role:m.role});}},route?modelGlyph(route):icon(AI_ROLES[m.role]?.icon,22),h('span',{},AI_ROLES[m.role]?.name||m.name),h('small',{'data-user-content':'1'},route?shortModel(route.model):mt('Automatic','自动'))),{projectId:project.id,role:m.role});
    }))),{projectId:project.id});
}
