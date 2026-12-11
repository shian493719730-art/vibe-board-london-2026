import {learn} from './first-steps.js';
import {editRatio} from '../../shared/quality.js';
import {resolveRole,validateRoleOutput} from '../../shared/custom-roles.js';
import {audit} from './audit.js';
import {modelFeedback,previewRuns} from './runtime-settings.js';
import { h, toast, uid,modal } from './ui.js';
import { AI_ROLES, HUMAN_ROLES, STAGE_BY_ID, STATUS, FIELD_LABELS } from '../../shared/roles.js';
import { S, emit, commit, item, projects, handoffsTo, handoffsOnLink, canEdit } from './store.js';
import { api } from './api.js';
import { openRetro } from './journal.js';
import { agentStart, agentEnd } from './agents-ui.js';

export function receivedFor(projectId) {
  return handoffsTo(projectId).map((hd) => ({
    id: hd.id,
    from: hd.from_item,
    fromTitle: hd.payload?.fromTitle || item(hd.from_item)?.title || '上游',
    summary: hd.summary,
    outputs: hd.payload?.outputs || [],
    attachments: hd.payload?.attachments || [],
    at: hd.created_at,
  }));
}

// 统筹 AI 看到的画板数据；scopeIds 不为空时只给框选范围内的项目，以及与它们相连的连线
export function boardContext(scopeIds = []) {
  const scope = new Set(scopeIds);
  const inScope = (id) => !scope.size || scope.has(id);
  const title = (id) => item(id)?.title || item(id)?.text || '（已删除）';
  return {
    projects: projects().filter((p) => inScope(p.id)).map((p) => {
      const outs = (p.outputs || []).filter((o) => o.status !== 'rejected');
      const last = outs[outs.length - 1];
      const st = S.running.has(p.id) ? 'generating' : p.status || 'idle';
      return {
        title: p.title, stage: p.stage, stageName: STAGE_BY_ID[p.stage]?.name, status: st, statusName: STATUS[st]?.name,
        ownerRole: AI_ROLES[p.ownerRole]?.name,
        people: (p.members || []).filter((m) => m.kind === 'human').map((m) => `${m.name}（${HUMAN_ROLES[m.role]?.name || m.role}）`),
        aiRoles: (p.members || []).filter((m) => m.kind === 'ai').map((m) => AI_ROLES[m.role]?.name || m.role),
        pendingOutputs: outs.filter((o) => o.status === 'pending').length,
        confirmedOutputs: outs.filter((o) => o.status === 'confirmed').map((o) => o.kind),
        lastOutput: last ? `${last.kind}：${last.data?.summary || ''}` : '无',
        received: handoffsTo(p.id).length,
        error: st === 'failed' ? p.error || '' : undefined,
      };
    }),
    links: S.doc.links.filter((l) => inScope(l.from) || inScope(l.to)).map((l) => {
      const A = item(l.from);
      const hs = handoffsOnLink(l.id);
      return {
        fromTitle: title(l.from), toTitle: title(l.to), label: l.label, handoffs: hs.length,
        upstreamDone: A?.status === 'done', lastHandoff: hs.length ? hs[hs.length - 1].summary?.slice(0, 120) : undefined,
      };
    }),
    decisions: S.discussions.filter((d) => d.kind === 'decision' && (!scope.size || scope.has(d.project_item))).slice(-10)
      .map((d) => ({ project: d.project_item ? title(d.project_item) : '画板', decision: d.body.slice(0, 200), by: d.author_name })),
  };
}

export function buildContext(projectId, roleId, instruction, extra = {}) {
  const p = item(projectId);
  const ctx = { instruction, ...extra, modelRoute:p.modelRoutes?.[roleId], customRole:S.doc.customRoles?.find(r=>r.id===roleId) };
  if (roleId === 'orchestrator') { ctx.board = boardContext(); return ctx; }
  ctx.project = {
    id:p.id,
    title: p.title, stage: p.stage, brief: p.brief,status:p.status,due:p.due,
    members: (p.members || []).map((m) => ({ name: m.name, kind: m.kind, role: m.role, roleName: m.kind === 'ai' ? AI_ROLES[m.role]?.name : m.role })),
    outputs: (p.outputs || []).filter((o) => o.status === 'confirmed').map((o) => ({ id:o.id,kind: o.kind, role: o.role, status: o.status, data: o.data,provider:o.provider,model:o.model,meterRunId:o.meterRunId })),
    retro: p.retro ? p.retro.answers.map((a, i) => ({ question: ['这次最意外的是什么？', '下次会提前做什么？', '哪些东西值得以后复用？'][i], answer: a })).filter((x) => x.answer) : undefined,
  };
  ctx.received = receivedFor(projectId);
  ctx.memory=(S.doc.memory||[]).filter(m=>!m.projectId||m.projectId===projectId);ctx.decisions=S.discussions.filter(d=>d.kind==='decision'&&(!d.project_item||d.project_item===projectId)).map(d=>({id:d.id,text:d.body,by:d.author_name,at:d.created_at}));
  ctx.objectIds=['project:'+p.id,...(p.outputs||[]).filter(o=>o.status==='confirmed').map(o=>'output:'+o.id),...ctx.received.map(h=>'handoff:'+h.id)];
  return ctx;
}

export async function runAgent(projectId, roleId, instruction = '', extra = {}) {
  const p = item(projectId);
  const boardId=S.board?.id,userId=S.user?.id,originalDoc=S.doc,originalRepo=S.repo,originalBoard={...S.board};
  if (!p) return;
  if(!canEdit()){toast('审阅者不能修改项目或启动岗位执行');return;}
  if (S.running.has(projectId)) { toast('这个项目正在生成，请等它完成。'); return; }
  const role = AI_ROLES[roleId];
  if(!extra.callApproved){try{if(!await previewRuns([{role:roleId,context:buildContext(projectId,roleId,instruction,extra)}]))return null;}catch(e){toast(e.message,'error');return null;}if(S.board?.id!==boardId||S.user?.id!==userId||!canEdit()||S.running.has(projectId))return null;}
  const running={roleId,instruction,boardId};S.running.set(projectId,running);
  agentStart(projectId, roleId);
  commit((d) => {
    const x = d.items.find((i) => i.id === projectId);
    x.conversation = [...(x.conversation || []), { id: uid('c_'), from: 'user', author: S.user?.email || '我', text: instruction || `请${role.name}开始工作`, to: roleId, at: new Date().toISOString() }];
  }, { history: false });
  emit('doc');
  try {
    const ctx = buildContext(projectId, roleId, instruction, extra);
    const res = await api.runAgent(roleId, ctx);
    // An asynchronous response must never be written into a different board/account.
    const out = { id: uid('o_'), role: roleId, kind: res.kind, data: res.data, status: 'pending', model: res.model, provider: res.provider, providerName: res.providerName, at: new Date().toISOString(), demo: !!res.demo,quality:res.quality,inputStats:res.inputStats,objectIds:res.objectIds||ctx.objectIds,meterRunId:res.meterRunId,routing:res.routing,redaction:res.redaction,estimatedMicrousd:res.estimatedMicrousd,actualMicrousd:res.actualMicrousd,meterWarning:res.meterWarning,cache:!!res.cache, usage: res.usage || null, ms:res.ms||null };
    if(S.board?.id!==boardId||S.user?.id!==userId){p.outputs||=[];p.outputs.push(out);p.status='pending';originalRepo.saveLocal?.(boardId,originalDoc,originalBoard);return out;}
    agentEnd(projectId, true, res.kind);
    commit((d) => {
      const x = d.items.find((i) => i.id === projectId);
      if (!x) return;
      x.outputs = [...(x.outputs || []), out];x.lastModelRoutes||={};x.lastModelRoutes[roleId]={provider:out.provider,model:out.model};d.lastRoleModels||={};d.lastRoleModels[roleId]=x.lastModelRoutes[roleId];
      x.status = 'pending';
      x.error = null;
      x.lastRun = null;
      x.conversation = [...(x.conversation || []), { id: uid('c_'), from: roleId, text: res.data?.summary || `${res.kind}已生成`, outputId: out.id, at: out.at }];
    });
    learn('delegate');toast(`${role.name}已生成${res.kind}，请确认`, 'ok');
    return out;
  } catch (e) {
    if(S.board?.id!==boardId||S.user?.id!==userId){p.status='failed';p.error=e.message;p.lastRun={roleId,instruction,extra};originalRepo.saveLocal?.(boardId,originalDoc,originalBoard);return null;}
    commit((d) => {
      const x = d.items.find((i) => i.id === projectId);
      if (!x) return;
      x.status = 'failed';
      x.error = e.message;
      x.lastRun = { roleId, instruction, extra };
      x.conversation = [...(x.conversation || []), { id: uid('c_'), from: roleId, text: `失败：${e.message}`, failed: true, at: new Date().toISOString() }];
    }, { history: false });
    agentEnd(projectId, false, e.message);
    toast(`${role.name}生成失败：${e.message}`, 'error', 6000);
  } finally {
    if(S.running.get(projectId)===running)S.running.delete(projectId);
    emit('doc');
  }
}

export function retry(projectId) {
  const p = item(projectId);
  if (!p?.lastRun) return;
  const { roleId, instruction, extra } = p.lastRun;
  return runAgent(projectId, roleId, instruction, { ...extra, simulateFailure: false });
}

function recomputeStatus(x) {
  const outs = x.outputs || [];
  if (outs.some((o) => o.status === 'pending')) x.status = 'pending';
  else if (outs.some((o) => o.status === 'confirmed')) x.status = 'done';
  else x.status = 'idle';
}

export function setOutputStatus(projectId, outputId, status,reason) {
  if(!canEdit())return;
  if(status==='rejected'&&reason===undefined){const boardId=S.board?.id,userId=S.user?.id,input=h('textarea.textarea',{rows:3,'aria-label':S.lang==='en'?'Reason for returning this output':'退回原因'});modal({title:S.lang==='en'?'Return with feedback':'退回并反馈',body:input,actions:[{label:S.lang==='en'?'Cancel':'取消'},{label:S.lang==='en'?'Return output':'退回成果',primary:true,onClick:()=>{if(S.board?.id!==boardId||S.user?.id!==userId||!input.value.trim())return false;setOutputStatus(projectId,outputId,status,input.value);}}]});return;}
  let out = null;
  commit((d) => {
    const x = d.items.find((i) => i.id === projectId);
    const o = x?.outputs?.find((y) => y.id === outputId);
    if (!o) return;
    o.status = status;o.rejectionReason=reason||null;
    o.decidedAt = new Date().toISOString();
    o.decidedBy = S.user?.email?.split('@')[0] || '我';
    recomputeStatus(x);
    out = o;
  });
  if(out?.meterRunId)modelFeedback(out.meterRunId,status==='confirmed'?'accepted':'rejected',{projectId,outputId,role:out.role,reason:reason||null}).catch(e=>toast(e.message,'error'));
  if(out)learn('review');
  if(out)audit('output.'+status,outputId,{projectId,role:out.role});
  if (!out || status !== 'confirmed') return;
  // 手帐式的确认仪式：盖章；验收通过时再邀请团队做一次收尾回顾
  const passed = out.role === 'reviewer' && /^通过/.test(out.data?.conclusion || '');
  S.fx?.stamp?.(projectId, passed ? '验收通过' : '已确认');
  S.repo?.snapshot?.(S.board?.id, S.doc, `确认${out.kind}`);
  if (passed && !item(projectId)?.retro) setTimeout(() => openRetro(projectId), 900);
}

export function addDraft(projectId, title, text, meta = {}) {
  commit((d) => {
    const x = d.items.find((i) => i.id === projectId);
    if (!x) return;
    x.outputs = [...(x.outputs || []), { id: uid('o_'), role: 'user', kind: '草稿', status: 'pending', at: new Date().toISOString(), data: { title, summary: meta.summary || title, content: text, ...meta.data } }];
    recomputeStatus(x);
  });
}

// ---------- 成果渲染 ----------
const VERDICT = { 通过: 'ok', 不通过: 'bad', 无法判断: 'warn', 有条件通过: 'warn', 已覆盖: 'ok', 部分覆盖: 'warn', 未覆盖: 'bad', 风险: 'bad', 关注: 'warn', 正常: 'ok', 受阻: 'bad', 已完成: 'ok' };
const label = (k) => FIELD_LABELS[k] || k;
function cell(v) {
  if (Array.isArray(v)) return v.join('、');
  if (v && typeof v === 'object') return JSON.stringify(v);
  const s = String(v ?? '');
  return VERDICT[s] ? h(`span.verdict.${VERDICT[s]}`, {}, s) : s;
}

export function renderData(data = {}) {
  const parts = [];
  for (const [k, v] of Object.entries(data)) {
    if (k === 'title' || k === 'summary' || v === null || v === undefined || (Array.isArray(v) && !v.length)) continue;
    if (typeof v === 'string') {
      parts.push(h('div.field', {}, h('div.field-k', {}, label(k)), k === 'conclusion' ? h('div', {}, cell(v)) : h('div.field-v.pre', {}, v)));
    } else if (Array.isArray(v) && v.every((x) => typeof x !== 'object')) {
      parts.push(h('div.field', {}, h('div.field-k', {}, label(k)), h('ul.field-list', {}, v.map((x) => h('li', {}, String(x))))));
    } else if (Array.isArray(v)) {
      const cols = [...new Set(v.flatMap((x) => Object.keys(x || {})))];
      parts.push(h('div.field', {}, h('div.field-k', {}, label(k)),
        h('div.table-wrap', {}, h('table.data', {},
          h('thead', {}, h('tr', {}, cols.map((c) => h('th', {}, label(c))))),
          h('tbody', {}, v.map((row) => h('tr', {}, cols.map((c) => h('td', { class: c === 'content' ? 'pre' : '' }, cell(row?.[c]))))))))));
    } else if (typeof v === 'object') {
      parts.push(h('div.field', {}, h('div.field-k', {}, label(k)), h('div.field-v.pre', {}, JSON.stringify(v, null, 2))));
    } else {
      parts.push(h('div.field', {}, h('div.field-k', {}, label(k)), h('div.field-v', {}, String(v))));
    }
  }
  return h('div.output-data', {}, parts);
}

export function editOutput(projectId,outputId){
 const p=item(projectId),o=p?.outputs?.find(x=>x.id===outputId);if(!canEdit()||!o||o.status!=='pending')return;const before=structuredClone(o.data),boardId=S.board.id,userId=S.user?.id;
 const input=h('textarea.textarea',{rows:18,value:JSON.stringify(o.data,null,2),'aria-label':S.lang==='en'?'Edit draft JSON':'编辑草稿 JSON'}),error=h('p.bad');
 modal({title:S.lang==='en'?'Edit draft before confirmation':'确认前编辑草稿',wide:true,body:h('div',{},input,error),actions:[{label:S.lang==='en'?'Cancel':'取消'},{label:S.lang==='en'?'Save draft':'保存草稿',primary:true,onClick:async()=>{try{if(!canEdit()||S.board.id!==boardId||S.user?.id!==userId)throw Error('Board or account changed.');const after=JSON.parse(input.value);if(o.role!=='user')validateRoleOutput(resolveRole(o.role,S.doc.customRoles?.find(r=>r.id===o.role)),after);const ratio=editRatio(before,after);commit(()=>{o.originalData||=before;o.data=after;o.editRatio=ratio;o.editedBy=S.user?.id||'local';o.editedAt=new Date().toISOString();});await modelFeedback(o.meterRunId,'edited',{role:o.role,projectId,ratio,before:JSON.stringify(before).slice(0,2500),after:JSON.stringify(after).slice(0,3500)});audit('output.edited',outputId,{projectId,ratio});}catch(e){error.textContent=e.message;return false;}}}]});
}
