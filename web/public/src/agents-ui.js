import {scorecard} from './runtime-settings.js';
import {modelBadge,effectiveRoute,displayRoute} from './model-badges.js';
import {wireModelDrop} from './model-team.js';
// 让多 agent 协作看得见：画布底部是 AI 团队的席位，谁在干活、用哪个模型、卡在哪一目了然；
// 某个岗位开工时，它的头像会飞到对应的项目卡上，边干活边说自己在做哪一步，完成后飞回席位。
import { h, icon, clear, popover, fmtTime } from './ui.js';
import { AI_ROLES } from '../../shared/roles.js';
import { PROVIDERS } from '../../shared/providers.js';
import { S, emit, item, projects } from './store.js';
import { routeFor } from './api.js';
import { t } from './i18n.js';

export const ROLE_ORDER = ['analyst', 'planner', 'maker', 'coordinator', 'reviewer', 'archivist', 'orchestrator'];
export const STEPS = {
  analyst: ['读项目说明', '找出目标和范围', '拆成验收项', '写任务单'],
  planner: ['读任务单', '排里程碑', '分给真人和 AI', '列出要拍板的事'],
  maker: ['读收到的交接', '对照验收项', '写成果正文', '自查覆盖情况'],
  reviewer: ['取出原任务单', '逐项对照成果包', '找证据', '写验收结论'],
  coordinator: ['看各方进展', '找谁在等谁', '写下一步'],
  archivist: ['整理交付内容', '提炼经验', '打标签'],
  orchestrator: ['看全部项目', '理清依赖', '找风险'],
};
export const ROLE_COLOR = { analyst: '#ff795c', planner: '#6ecbff', maker: '#ff80c9', coordinator: '#b8ec49', reviewer: '#45dbc8', archivist: '#ffd25b', orchestrator: '#ac8bff' };

const short = (id) => (S.modelProviders?.find(p=>p.id===id)?.name || PROVIDERS.find((p) => p.id === id)?.name || id || '').split(/\s/)[0];
export function modelOf(role,project) {
  const r = displayRoute(role,project);
  if (!r) return S.demo ? '演示模拟' : '';
  return `${short(r.provider)} · ${String(r.model).replace(/^(claude-|gpt-|gemini-|models\/)/, '').slice(0, 16)}`;
}

// ---------- 工作记录 ----------
export function agentStart(pid, role, executionKey=pid) {
  S.agentWork ||= new Map();
  S.agentWork.set(executionKey, {projectId:pid, role, phase: 'working', at: Date.now(), step: 0 });
  logAgent(role, pid, '开工');
  emit('agents');
}
export function agentEnd(pid, ok, label, executionKey=pid) {
  const w = S.agentWork?.get(executionKey);
  if (!w) return;
  w.phase = ok ? 'done' : 'failed';
  w.label = label;
  logAgent(w.role, pid, ok ? `完成：${label}` : `失败：${label}`);
  emit('agents');
  setTimeout(() => { if (S.agentWork.get(executionKey) === w) { S.agentWork.delete(executionKey); emit('agents'); } }, ok ? 1800 : 3000);
}
function logAgent(role, pid, text) {
  S.agentLog ||= [];
  S.agentLog.unshift({ role, pid, text, at: new Date().toISOString() });
  S.agentLog.length = Math.min(S.agentLog.length, 80);
}

function stateOf(role) {
  const working = [...(S.agentWork || new Map()).entries()].filter(([, w]) => w.role === role && w.phase === 'working');
  if (working.length) return { st: 'working', pids: working.map(([pid,w]) => w.projectId||pid) };
  const waiting = projects().filter((p) => (p.outputs || []).some((o) => o.role === role && o.status === 'pending'));
  if (waiting.length) return { st: 'waiting', pids: waiting.map((p) => p.id) };
  const failed = projects().filter((p) => p.status === 'failed' && p.lastRun?.roleId === role);
  if (failed.length) return { st: 'failed', pids: failed.map((p) => p.id) };
  return { st: 'idle', pids: [] };
}
const ST_TEXT = { working: '正在干活', waiting: '等你确认', failed: '上次失败了', idle: '空闲' };

// ---------- 底部席位 ----------
export function renderDock(dock, { onRoundtable } = {}) {
  if (!dock) return;
  clear(dock,
    h('span.dock-title', { tip: 'AI 团队：每个岗位一个 agent，各用各的模型。亮起的正在干活，琥珀色的在等你确认' }, 'AI 团队'),
    ROLE_ORDER.map((role) => {
      const r = AI_ROLES[role];
      const { st, pids } = stateOf(role);
      const m = modelOf(role);
      const where = pids.map((id) => item(id)?.title).filter(Boolean).slice(0, 2).join('、');
      return wireModelDrop(h(`button.agent.a-${st}`, {
        type: 'button', 'data-role': role, style: { '--rc': ROLE_COLOR[role] }, 'aria-label': r.name,
        tip: `${r.name}${m ? `（${m}）` : ''}：${ST_TEXT[st]}${where ? `，${where}` : ''}。${t(r.duty)} 点击查看它最近做了什么`,
        onclick: (e) => agentCard(e.currentTarget, role),
      }, h('span.agent-face', {}, icon(r.icon, 17), modelBadge(role)), h('span.agent-name', {}, r.name), m ? h('span.agent-model', {}, m) : null),{role});
    }),
    onRoundtable ? h('button.btn.sm.dock-rt', { type: 'button', tip: '开一场 AI 圆桌：几个岗位各用自己的模型，围绕一个问题轮流发言、互相回应，最后由统筹总结', onclick: () => onRoundtable() }, icon('team', 14), '圆桌') : null);
}

function agentCard(anchor, role) {
  const r = AI_ROLES[role];
  const log = (S.agentLog || []).filter((x) => x.role === role).slice(0, 8);
  const { pids } = stateOf(role);
  // 在画布上点亮它正在处理或等确认的卡片
  for (const id of pids) document.querySelector(`.item[data-id="${id}"]`)?.classList.add('flash');
  setTimeout(() => document.querySelectorAll('.item.flash').forEach((n) => n.classList.remove('flash')), 1300);
  popover(anchor, h('div.agent-pop', {},
    h('div.agent-pop-head', {}, h('span.agent-face', { style: { '--rc': ROLE_COLOR[role] } }, icon(r.icon, 18)),
      h('div', {}, h('strong', {}, r.name), h('div.muted.small', {}, modelOf(role) || '还没有分配模型'))),
    h('p.small', {}, r.duty),
    h('button.btn.sm',{type:'button',onclick:()=>scorecard(role)},S.lang==='en'?'Role scorecard':'岗位战绩卡'),
    h('div.menu-title', {}, '最近'),
    log.length ? h('ul.agent-log', {}, log.map((x) => h('li', {}, h('span', {}, `${x.text}${item(x.pid) ? `　「${item(x.pid).title}」` : ''}`), h('span.muted.small', {}, fmtTime(x.at)))))
      : h('p.muted.small', {}, '这次打开页面后还没干过活。'),
    h('p.muted.small', {}, '想换模型，到“模型”页手动指定。')));
}

// ---------- 画布上的 agent 小人 ----------
const sprites = new Map(); // pid -> {el, role, stepTimer}
export function renderSprites(layer, worldPoint, cardBox, k) {
  if (!layer) return;
  const work = S.agentWork || new Map();
  for (const [pid, sp] of sprites) {
    if (!work.has(pid) || work.get(pid).role !== sp.role) { flyHome(sp, worldPoint); sprites.delete(pid); }
  }
  for (const [pid, w] of work) {
    const box = cardBox(w.projectId||pid);
    if (!box) continue;
    let sp = sprites.get(pid);
    const target = { x: box.x + box.w - 22, y: box.y - 30 };
    if (!sp) {
      const start = worldPoint(w.role) || target;
      const el = h('div.sprite', { style: { left: `${start.x}px`, top: `${start.y}px`, '--rc': ROLE_COLOR[w.role] }, 'aria-hidden': 'true' },
        h('span.sprite-face', {}, icon(AI_ROLES[w.role].icon, 16)),
        h('span.sprite-bubble', {}, ''));
      layer.append(el);
      sp = { el, role: w.role, step: 0 };
      sprites.set(pid, sp);
      requestAnimationFrame(() => requestAnimationFrame(() => { el.style.left = `${target.x}px`; el.style.top = `${target.y}px`; }));
      sp.timer = setInterval(() => { paint(sp, work.get(pid)); }, 1300);
    } else {
      sp.el.style.left = `${target.x}px`;
      sp.el.style.top = `${target.y}px`;
    }
    sp.el.style.transform = `scale(${1 / k})`;
    paint(sp, w);
  }
}

function paint(sp, w) {
  if (!w) return;
  const bubble = sp.el.querySelector('.sprite-bubble');
  sp.el.classList.toggle('done', w.phase === 'done');
  sp.el.classList.toggle('failed', w.phase === 'failed');
  if (w.phase === 'done') bubble.textContent = `✓ ${t(w.label || '完成')}，${t('等你确认')}`;
  else if (w.phase === 'failed') bubble.textContent = `✗ ${t('失败了')}`;
  else { bubble.textContent=(S.lang==='en'?'Waiting for model · ':'等待模型响应 · ')+Math.max(0,Math.round((Date.now()-w.at)/1000))+'s'; }
}

function flyHome(sp, worldPoint) {
  clearInterval(sp.timer);
  const home = worldPoint(sp.role);
  sp.el.classList.add('leaving');
  if (home) { sp.el.style.left = `${home.x}px`; sp.el.style.top = `${home.y}px`; }
  setTimeout(() => sp.el.remove(), 750);
}
