import {projectDrop} from './linked-conversations.js';
import {relatedProject,waitingAge} from '../../shared/board-insights.js';
import {renderGlossaryText} from './team-tools.js';
import {modelBadge} from './model-badges.js';
import {renderModelShelf,projectTeam,wireModelDrop} from './model-team.js';
import { h, icon, clear, fmtBytes, toast, menu } from './ui.js';
import { AI_ROLES, HUMAN_ROLES, STAGE_BY_ID, STATUS } from '../../shared/roles.js';
import {
  S, emit, commit, beginGesture, endGesture, item, canEdit, addLink, newProject, newNote, newFileCard,
  handoffsOnLink, handoffsTo, undo, redo, commitFrom, touch, linksFrom, removeSelected, ls,
} from './store.js';
import { STICKER_BY_ID, stickerPicker, setFilter, settings, toggleTape, paperPanel } from './deco.js';
import { peers, sendCursor, sendView } from './presence.js';
import { runAgent, setOutputStatus } from './work.js';
import { openRetro } from './journal.js';
import { uid } from './ui.js';
import { renderDock, renderSprites } from './agents-ui.js';
import { t } from './i18n.js';

let wrap, world, svg, marqueeEl, linkPop, toolbarEl, zoomLabel, fileInput, emptyEl, scopeHint, inkSvg, cursorLayer, penPanel, cornerEl, dockEl, agentLayer;
let cb = {}, modelShelf;
const sizes = new Map();
let mode = null; // 当前手势
const pointers = new Map();
let spaceDown = false;

export const TOOLS = [
  { id: 'select', label: '选择', key: 'V', icon: 'select', tip: '选择（V）：点选卡片或连线，拖动卡片移动位置；在空白处拖动可框选多张卡片，按住 Shift 加选' },
  { id: 'hand', label: '平移', key: 'H', icon: 'hand', tip: '平移（H）：拖动画布移动视野。也可以按住空格键或鼠标中键拖动，或直接滚动滚轮' },
  { id: 'project', label: '项目卡', key: 'P', icon: 'project', edit: true, tip: '项目卡（P）：在画布空白处点一下放一张项目卡。双击项目卡进入项目房间' },
  { id: 'note', label: '笔记', key: 'N', icon: 'note', edit: true, tip: '笔记（N）：在画布上点一下放一张便签并直接输入；之后双击可再编辑' },
  { id: 'link', label: '连线', key: 'L', icon: 'link', edit: true, tip: '连线（L）：从一张卡片拖到另一张，表示成果交给谁。也可以从项目卡右侧的小圆点拖出' },
  { id: 'attach', label: '附件', key: 'A', icon: 'attach', edit: true, tip: '附件（A）：上传文件。先选中一张项目卡，文件会附到这个项目；否则放在画布中间' },
  { id: 'scope', label: '框选统筹', key: 'F', icon: 'frame', tip: '框选统筹（F）：拖出一个框圈住几张项目卡，统筹 AI 只针对这些项目回答。Esc 取消' },
  { id: 'pen', label: '画笔', key: 'D', icon: 'pen', edit: true, tip: '画笔（D）：在画布上圈重点、画箭头、写批注。可以换颜色、用橡皮擦，或一键隐藏笔迹' },
];

export const PEN_COLORS = [
  { id: 'ink', name: '墨黑', tip: '墨黑：普通批注' },
  { id: 'red', name: '朱红', tip: '朱红：标出问题和重点' },
  { id: 'hl', name: '荧光', tip: '荧光笔：半透明的粗线，适合划重点' },
];

export const STATUS_TIPS = {
  idle: '未开始：这个项目还没有 AI 产出',
  generating: '生成中：AI 岗位正在工作，完成后会变成待确认',
  pending: '待确认：有成果等你确认或退回，双击进入项目房间处理',
  done: '完成：成果都已确认，可以沿连线交给下游',
  failed: '失败：上次生成没有成功，双击进入项目房间查看原因并重试',
};

export function roleBadge(member, size = 16, project) {
  const ai = member.kind === 'ai';
  const def = ai ? AI_ROLES[member.role] : HUMAN_ROLES[member.role];
  const tip = ai ? `${member.name}（AI 岗位）：${t(def?.duty || '')}` : `${member.name}（真人，${def?.name || member.role}）`;
  return h(`span.badge.${ai ? 'ai' : 'human'}`, { tip, ...(ai?{'data-vb-role':member.role}:{}) }, icon(def?.icon || 'person', size), ai?modelBadge(member.role,project):null);
}

export function mountBoard(container, callbacks) {
  cb = callbacks;
  fileInput = h('input', { type: 'file', multiple: true, hidden: true, onchange: onFiles });
  svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'links');
  svg.innerHTML = '<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="currentColor"/></marker></defs>';
  world = h('div.world', {}, svg);
  marqueeEl = h('div.marquee', { hidden: true });
  linkPop = h('div.link-pop', { hidden: true });
  zoomLabel = h('button.zoom-label', { type: 'button', tip: '当前缩放比例，点击恢复到 100%', onclick: () => zoomTo(1) }, '100%');
  toolbarEl = h('div.toolbar', { role: 'toolbar', 'aria-label': '画板工具' });
  emptyEl = h('div.empty-board', { hidden: true });
  scopeHint = h('div.scope-hint', { hidden: true, role: 'status' }, icon('frame', 16), '拖出一个框，圈住要交给统筹 AI 关注的项目卡。按 Esc 取消。');
  inkSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  inkSvg.setAttribute('class', 'ink');
  cursorLayer = h('div.cursors');
  penPanel = h('div.pen-panel', { hidden: true, role: 'toolbar', 'aria-label': '画笔设置' });
  cornerEl = h('div.canvas-corner');
  dockEl = h('div.agent-dock', { role: 'toolbar', 'aria-label': 'AI 团队' });
  agentLayer = h('div.agents');
  modelShelf = h('div.model-shelf', {role:'toolbar','aria-label':'Model pieces'});
  world.append(inkSvg, agentLayer, cursorLayer);
  wrap = h('div.canvas', { tabindex: 0, 'aria-label': '画板' }, world, marqueeEl, linkPop, toolbarEl, penPanel, emptyEl, scopeHint, cornerEl, dockEl, modelShelf, fileInput);
  wrap.addEventListener('contextmenu', onContext);
  S.fx = { stamp: stampItem, baton: animateBaton };
  S.centerWorld = centerWorld;
  container.append(wrap);

  wrap.addEventListener('pointerdown', onDown);
  wrap.addEventListener('pointermove', onMove);
  wrap.addEventListener('pointerup', onUp);
  wrap.addEventListener('pointercancel', onUp);
  wrap.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('keydown', (e) => { if (e.code === 'Space' && !isTyping(e)) { spaceDown = true; wrap.classList.add('panning'); } });
  window.addEventListener('keyup', (e) => { if (e.code === 'Space') { spaceDown = false; wrap.classList.remove('panning'); } });
  renderToolbar();
}

export const isTyping = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || e.target?.isContentEditable;

// ---------- 渲染 ----------
export function renderBoard() {
  if (!world) return;
  applyViewport();
  [...world.querySelectorAll('.item')].forEach((n) => n.remove());
  for (const it of S.doc.items) world.insertBefore(renderItem(it), inkSvg);
  wrap.dataset.paper = settings().paper;
  wrap.classList.toggle('filtering', !!S.stickerFilter);
  wrap.classList.toggle('previewing', !!S.previewing);
  renderInk();
  renderCursors();
  renderPenPanel();
  renderCorner();
  loadPolaroids();
  renderAgents();
  requestAnimationFrame(() => {
    for (const n of world.querySelectorAll('.item')) sizes.set(n.dataset.id, { w: n.offsetWidth, h: n.offsetHeight });
    renderLinks();
  });
  renderLinks();
  renderToolbar();
  renderEmpty();
  wrap.classList.toggle('readonly', !canEdit());
  wrap.classList.toggle('vb2-mine',!!S.onlyMine);
  let legend=wrap.querySelector('.vb2-board-legend');if(!legend){legend=h('div.vb2-board-legend');wrap.append(legend);}clear(legend,...[['○',S.lang==='en'?'Not started':'未开始'],['◐',S.lang==='en'?'Working':'进行中'],['●',S.lang==='en'?'Human review':'待确认'],['✓',S.lang==='en'?'Confirmed':'已确认'],['→',S.lang==='en'?'Handoff':'交接']].map(([symbol,label])=>h('span',{},symbol+' '+label)));
  wrap.classList.toggle('vb2-reading', !!S.reading);
  if(S.pathFocus&&S.sel.size){const ids=new Set(S.sel);let changed=true;while(changed){changed=false;for(const l of S.doc.links)if(ids.has(l.from)||ids.has(l.to)){for(const id of [l.from,l.to])if(!ids.has(id)){ids.add(id);changed=true;}}}for(const el of world.querySelectorAll('.item'))el.style.opacity=ids.has(el.dataset.id)?'1':'.18';}
  wrap.dataset.tool = S.tool;
}

function renderEmpty() {
  const empty = !S.doc.items.length;
  emptyEl.hidden = !empty;
  if (!empty) return;
  clear(emptyEl,
    h('p.empty-title', {}, '这张画板还是空的'),
    h('p', {}, canEdit() ? '用左边的工具添加项目卡和笔记，或者先载入演示流程看看一件事怎么从需求接力到交付。' : '画板所有者还没有添加内容。'),
    canEdit() ? h('button.btn.primary', { type: 'button', tip: '放入三阶段演示项目、统筹台和说明笔记，材料都是虚构的', onclick: () => cb.loadDemo?.() }, '载入演示流程') : null);
}

function renderItem(it) {
  const sel = S.sel.has(it.id);
  const base = { 'data-id': it.id, style: { left: `${it.x}px`, top: `${it.y}px`, width: `${it.w}px` } };
  if (it.type === 'project') {
    const role = AI_ROLES[it.ownerRole];
    const stage = STAGE_BY_ID[it.stage];
    const st = (S.running.has(it.id)||S.remoteRunning?.has(it.id)) ? 'generating' : it.status || 'idle';
    const outs = (it.outputs || []).filter((o) => o.status !== 'rejected').length;
    const rec = handoffsTo(it.id).length;
    const age=waitingAge(it),latest=(it.outputs||[]).filter(o=>o.status==='confirmed').at(-1);
    const hover=h('div.vb2-card-hover',{},h('strong',{},S.lang==='en'?'Latest confirmed work':'最近确认成果'),h('p',{'data-user-content':true},latest?JSON.stringify(latest.data).slice(0,380):(S.lang==='en'?'No confirmed output yet.':'尚无确认成果。')),h('small',{},(S.lang==='en'?'Owner: ':'负责人：')+(it.members||[]).filter(m=>m.kind!=='ai').map(m=>m.name).join(', ')));
    const scoped = S.hubScope.includes(it.id);
    const passed = it.stage === 'accept' && (it.outputs || []).some((o) => o.status === 'confirmed' && o.role === 'reviewer' && /^通过/.test(o.data?.conclusion || ''));
    return wireModelDrop(h(`div.item.project.stage-${it.stage}.ps-${st}${sel ? '.sel' : ''}${scoped ? '.scoped' : ''}${diffClass(it)}${dimClass(it)}`, { ...base, ...projectDrop(it.id), tabindex: 0, 'aria-label': `项目 ${it.title}，${STATUS[st].name}` },
      scoped ? h('span.scope-tag', { tip: '这张卡在统筹 AI 的关注范围内。在统筹聊天框里可以清除范围' }, '统筹范围') : null,
      cardTools(it, st),
      stickerRow(it),
      commentPin(it),
      passed ? h('span.seal', { tip: '独立验收给出了“通过”，并且已经确认' }, '验收通过') : null,
      h('div.card-head', {},
        h('span.badge.ai', { 'data-vb-role': it.ownerRole, tip: role ? `负责岗位：${role.name}。${role.duty}` : '还没有指定负责岗位' }, icon(role?.icon || 'project', 15), modelBadge(it.ownerRole,it)),
        h('span.card-role', { tip: role ? `负责岗位：${role.name}，产出${role.kind}` : '还没有指定负责岗位' }, role ? `${role.name}` : '未指定岗位'),
        h(`span.pill.st-${st}`, { tip: STATUS_TIPS[st] }, st === 'generating' ? h('i.spinner') : null, STATUS[st].name)),
      h('div.card-title', { draggable:true,ondragstart:e=>e.dataTransfer.setData('application/x-vibe-project',it.id), 'data-user-content':'1', tip: '双击进入项目房间，查看成员、对话、成果和交接记录' }, renderGlossaryText(it.title || '未命名项目')),
      h('div.card-foot', {},
        h('span.stage-chip', { tip: stage ? `所处阶段：${stage.name}，这一段主要产出${stage.product}` : '还没有设置阶段' }, stage?.name || '未设阶段'),
        h('span.card-counts', { tip: '成果：未被退回的成果数；收到：上游交接过来的次数；附件：项目里的文件数' }, `成果 ${outs}`, rec ? `　收到 ${rec}` : '', (it.attachments || []).length ? `　附件 ${it.attachments.length}` : '')),
      h('div.vb2-card-questions',{},h('div',{'data-user-content':true},it.brief?.slice(0,120)|| (S.lang==='en'?'No brief yet.':'尚无任务说明。')),h('div',{},S.lang==='en'?'Next: ':'下一棒：',linksFrom(it.id).map(l=>item(l.to)?.title).filter(Boolean).join(', ')||(S.lang==='en'?'No downstream project':'无下游项目')),h('div',{},S.lang==='en'?'Waiting on: ':'等待：', (it.outputs||[]).some(o=>o.status==='pending')?(S.lang==='en'?'Human review':'本人确认'):(it.status==='failed'?(S.lang==='en'?'Retry':'重试'):(S.lang==='en'?'Next action':'下一步行动')))),
      age?h('span.vb2-wait-age.'+age.level,{},S.lang==='en'?`Waiting ${age.days?age.days+'d':Math.floor(age.hours)+'h'}`:`等待 ${age.days?age.days+' 天':Math.floor(age.hours)+' 小时'}`):null,hover,
      h('div.card-members', {}, (it.members || []).filter(m=>m.kind!=='ai').slice(0,6).map(m=>roleBadge(m,13,it))),
      projectTeam(it),
      canEdit() ? h('span.handle', { tip: '按住这个小圆点拖到另一张卡片上，建立交接连线' }) : null),{projectId:it.id});
  }
  if (it.type === 'hub') {
    const ps = S.doc.items.filter((x) => x.type === 'project');
    const pend = ps.filter((p) => p.status === 'pending').length;
    const failed = ps.filter((p) => p.status === 'failed').length;
    const waiting = S.doc.links.filter((l) => !handoffsOnLink(l.id).length).length;
    return h(`div.item.hub${sel ? '.sel' : ''}${diffClass(it)}`, { ...base, tabindex: 0 },
      h('div.card-head', {}, h('span.badge.ai', { tip: `跨项目统筹（AI 岗位）：${AI_ROLES.orchestrator.duty}` }, icon('orchestrator', 15)), h('span.card-role', {}, '跨项目统筹')),
      h('div.card-title', { 'data-user-content':'1', tip: '双击打开统筹聊天框，向统筹 AI 询问依赖、进展和下一步' }, it.title || '统筹台'),
      h('div.hub-stats', {},
        h('span', { tip: '画板上的项目数量' }, h('b', {}, ps.length), '项目'),
        h('span', { tip: '有成果等待确认的项目数量' }, h('b', {}, pend), '待确认'),
        h('span', { class: failed ? 'bad' : '', tip: '上次生成失败、需要重试的项目数量' }, h('b', {}, failed), '失败'),
        h('span', { tip: '还没有交接过的连线数量' }, h('b', {}, waiting), '待交接')),
      h('div.hub-hint', {}, S.hubScope.length ? `统筹范围：${S.hubScope.length} 个项目　双击打开聊天` : '双击打开统筹聊天'));
  }
  if (it.type === 'note') {
    return h(`div.item.note${sel ? '.sel' : ''}${diffClass(it)}${dimClass(it)}`, { ...base, tip: canEdit() ? '笔记：双击编辑文字，拖动可移动位置，右键可以贴胶带和贴纸' : '笔记', style: { ...base.style, minHeight: `${it.h || 100}px` } },
      it.tape ? h(`span.tape.t-${it.tape}`, { 'aria-hidden': 'true' }) : null,
      stickerRow(it),
      h('div.note-text', {'data-user-content':'1'}, it.text || (canEdit() ? '双击编辑笔记' : '')));
  }
  if (it.type === 'file') {
    if ((it.mime || '').startsWith('image/')) {
      return h(`div.item.file.polaroid${sel ? '.sel' : ''}${diffClass(it)}`, { ...base, style: { ...base.style, width: '200px' }, tip: '拍立得：双击查看大图，右键写说明' },
        h('div.polaroid-img', { 'data-att': it.id }, h('span.muted.small', {}, '图片加载中…')),
        h('div.polaroid-cap', {}, it.caption || it.name));
    }
    return h(`div.item.file${sel ? '.sel' : ''}${diffClass(it)}`, { ...base, tip: '附件卡：双击打开或预览这个文件' },
      h('span.file-ico', {}, icon('file', 18)), h('div', {}, h('div.file-name', {'data-user-content':'1'}, it.name), h('div.file-size', {}, fmtBytes(it.size))));
  }
  return h('div.item', base, '未知类型');
}

// AI 团队席位和画布上的 agent 小人
export function renderAgents() {
  if (!dockEl) return;
  renderModelShelf(modelShelf);
  renderDock(dockEl, { onRoundtable: cb.openRoundtable });
  renderSprites(agentLayer, (role) => {
    const a = dockEl.querySelector(`.agent[data-role="${role}"]`);
    if (!a || wrap.closest('[hidden]')) return null;
    const r = a.getBoundingClientRect();
    return screenToWorld(r.left + r.width / 2, r.top);
  }, (pid) => {
    const it = item(pid);
    if (!it) return null;
    const sz = sizes.get(pid) || { w: it.w || 240, h: 140 };
    return { x: it.x, y: it.y, w: sz.w, h: sz.h };
  }, S.vp.k);
}

function diffClass(it) {
  if (!S.previewing) return '';
  const now = S.previewSaved.items.find((x) => x.id === it.id);
  if (!now) return '.diff-gone';
  return JSON.stringify(now) === JSON.stringify(it) ? '' : '.diff-changed';
}
function dimClass(it) {
  return (S.stickerFilter && !(it.stickers || []).includes(S.stickerFilter))||(S.onlyMine&&it.type==='project'&&!relatedProject(it,S.user)) ? '.dim' : '';
}

function stickerRow(it) {
  if (!(it.stickers || []).length) return null;
  return h('div.sticker-row', {}, it.stickers.filter((s) => STICKER_BY_ID[s]).map((s) => h(`button.sticker.mini.s-${s}${S.stickerFilter === s ? '.on' : ''}`, {
    type: 'button', tip: `${STICKER_BY_ID[s].tip}。点击只看贴了这张贴纸的卡片`, onclick: (e) => { e.stopPropagation(); setFilter(s); },
  }, STICKER_BY_ID[s].name)));
}

// 借鉴 Figma 评论：讨论以小气泡钉在卡片角上，有新留言时带红点
const seenKey = (pid) => `relay:seen:${S.board?.id}:${pid}`;
export function markSeen(pid) {
  const last = S.discussions.filter((d) => d.project_item === pid).map((d) => d.created_at).sort().pop();
  if (last) ls.set(seenKey(pid), last);
}
function commentPin(it) {
  const list = S.discussions.filter((d) => d.project_item === it.id);
  if (!list.length) return null;
  const seen = ls.get(seenKey(it.id), '');
  const unread = list.filter((d) => d.created_at > seen && d.author_id !== S.user?.id && d.author_id !== 'local').length;
  return h(`button.comment-pin${unread ? '.unread' : ''}`, {
    type: 'button', tip: `${list.length} 条留言或决定${unread ? `，其中 ${unread} 条是新的` : ''}。点击打开项目讨论`,
    onclick: (e) => { e.stopPropagation(); markSeen(it.id); cb.openRoom?.(it.id, 'discuss'); },
  }, icon('chat', 12), list.length);
}

// 借鉴办公软件的悬停工具条：不进项目房间也能做常用操作
function cardTools(it, st) {
  const edit = canEdit();
  const role = AI_ROLES[it.ownerRole];
  const pending = (it.outputs || []).filter((o) => o.status === 'pending');
  const out = linksFrom(it.id).filter((l) => item(l.to)?.type === 'project');
  const stop = (fn) => (e) => { e.stopPropagation(); fn(e); };
  return h('div.card-tools', { role: 'toolbar', 'aria-label': '快捷操作' },
    edit && role ? h('button.ct', { type: 'button', disabled: st === 'generating', tip: `让${role.name}开始工作（不打开房间），结果会进入待确认`, 'aria-label': `运行${role.name}`, onclick: stop(() => runAgent(it.id, it.ownerRole, '')) }, icon('play', 14)) : null,
    edit && pending.length ? h('button.ct', { type: 'button', tip: `确认最新一份待确认的${pending[pending.length - 1].kind}`, 'aria-label': '确认成果', onclick: stop(() => setOutputStatus(it.id, pending[pending.length - 1].id, 'confirmed')) }, icon('check', 14)) : null,
    edit && out.length ? h('button.ct', { type: 'button', tip: '沿连线交给下游：先预览要传递的摘要、成果和附件', 'aria-label': '交给下游', onclick: stop(() => cb.openHandoff?.(out[0].id)) }, icon('baton', 14)) : null,
    h('button.ct', { type: 'button', tip: '围绕这个项目开一场 AI 圆桌：几个岗位各用自己的模型讨论', 'aria-label': 'AI 圆桌', onclick: stop(() => cb.openRoundtable?.(it.id)) }, icon('team', 14)),
    h('button.ct', { type: 'button', tip: '打开这个项目的讨论，留言或记录决定', 'aria-label': '留言', onclick: stop(() => { markSeen(it.id); cb.openRoom?.(it.id, 'discuss'); }) }, icon('chat', 14)),
    edit ? h('button.ct', { type: 'button', tip: '给卡片贴上“紧急”“卡住了”“已拍板”等贴纸', 'aria-label': '贴纸', onclick: stop((e) => stickerPicker(e.currentTarget, it.id)) }, icon('sticker', 14)) : null);
}

// ---------- 手帐动画：盖章、接力棒 ----------
export function stampItem(id, text = '已确认') {
  const it = item(id);
  if (!it || !world || wrap.closest('[hidden]')) return;
  const s = sizes.get(id) || { w: it.w || 240, h: 140 };
  const el = h('div.stamp-fx', { 'aria-hidden': 'true', style: { left: `${it.x + s.w / 2}px`, top: `${it.y + s.h / 2}px` } }, text);
  world.append(el);
  setTimeout(() => el.remove(), 1400);
}

export function animateBaton(linkId) {
  const g = svg?.querySelector(`g.link[data-link="${linkId}"] path.line`);
  if (!g || wrap.closest('[hidden]') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const len = g.getTotalLength();
  const b = h('div.baton-fx', { 'aria-hidden': 'true' }, icon('baton', 16));
  world.append(b);
  const t0 = performance.now();
  const dur = 900;
  const step = (t) => {
    const k = Math.min(1, (t - t0) / dur);
    const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
    const p = g.getPointAtLength(len * e);
    b.style.left = `${p.x}px`;
    b.style.top = `${p.y}px`;
    if (k < 1) requestAnimationFrame(step);
    else { b.classList.add('arrived'); setTimeout(() => b.remove(), 500); }
  };
  requestAnimationFrame(step);
}

// ---------- 拍立得图片 ----------
const urlCache = new Map();
function loadPolaroids() {
  for (const box of world.querySelectorAll('.polaroid-img[data-att]')) {
    const it = S.doc.items.find((x) => x.id === box.dataset.att);
    if (!it) continue;
    const key = it.path || it.localKey;
    const put = (url) => { if (box.isConnected && url) clear(box, h('img', { src: url, alt: it.caption || it.name, draggable: 'false' })); };
    const c = urlCache.get(key);
    if (c && c.until > Date.now()) { put(c.url); continue; }
    S.repo?.fileUrl?.(S.board?.id, it).then((url) => { urlCache.set(key, { url, until: Date.now() + 4 * 60000 }); put(url); }).catch(() => {});
  }
}

// ---------- 画笔层 ----------
function renderInk(temp) {
  if (!inkSvg) return;
  inkSvg.classList.toggle('hidden-ink', !!S.inkHidden);
  inkSvg.classList.toggle('erasing', S.tool === 'pen' && S.penMode === 'erase');
  const ns = 'http://www.w3.org/2000/svg';
  inkSvg.replaceChildren(...(S.doc.ink || []).map((st) => {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', st.d);
    p.setAttribute('class', `stroke c-${st.color}`);
    p.dataset.ink = st.id;
    return p;
  }));
  if (temp) {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', temp.d);
    p.setAttribute('class', `stroke c-${temp.color}`);
    inkSvg.append(p);
  }
}
// 橡皮擦：按几何距离判断，指针移动得快时也按整段轨迹检查，细线也擦得到
const inkPts = new Map();
function pointsOf(st) {
  if (!inkPts.has(st.d)) inkPts.set(st.d, [...st.d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]));
  return inkPts.get(st.d);
}
function segDist(px, py, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = dx || dy ? Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
}
function eraseAlong(w) {
  const prev = mode.last || w;
  mode.last = w;
  const tol = 10 / S.vp.k;
  for (const st of S.doc.ink || []) {
    if (mode.ids.has(st.id)) continue;
    const pts = pointsOf(st);
    const near = pts.some(([x, y]) => segDist(x, y, prev, w) < tol) ||
      pts.slice(1).some(([x, y], i) => segDist(w.x, w.y, { x: pts[i][0], y: pts[i][1] }, { x, y }) < tol);
    if (near) {
      mode.ids.add(st.id);
      inkSvg.querySelector(`[data-ink="${st.id}"]`)?.style.setProperty('display', 'none');
    }
  }
}
const pathOf = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${Math.round(p[0])} ${Math.round(p[1])}`).join(' ');

function renderPenPanel() {
  if (!penPanel) return;
  const on = S.tool === 'pen';
  penPanel.hidden = !on;
  if (!on) return;
  S.penColor ||= 'red';
  S.penMode ||= 'draw';
  clear(penPanel,
    PEN_COLORS.map((c) => h(`button.pen-color.c-${c.id}${S.penMode === 'draw' && S.penColor === c.id ? '.on' : ''}`, {
      type: 'button', tip: c.tip, 'aria-label': c.name, onclick: () => { S.penColor = c.id; S.penMode = 'draw'; renderPenPanel(); renderInk(); },
    })),
    h(`button.tool${S.penMode === 'erase' ? '.on' : ''}`, { type: 'button', tip: '橡皮擦：按住拖过笔迹就能擦掉（可以撤销）', 'aria-label': '橡皮擦', onclick: () => { S.penMode = S.penMode === 'erase' ? 'draw' : 'erase'; renderPenPanel(); renderInk(); } }, icon('eraser', 17)),
    h('button.tool', { type: 'button', tip: S.inkHidden ? '显示笔迹' : '暂时隐藏所有笔迹（不会删除）', 'aria-label': S.inkHidden ? '显示笔迹' : '隐藏笔迹', onclick: () => { S.inkHidden = !S.inkHidden; renderInk(); renderPenPanel(); } }, icon(S.inkHidden ? 'eye' : 'eyeOff', 17)),
    (S.doc.ink || []).length ? h('button.tool', { type: 'button', tip: '清除画板上的全部笔迹（可以撤销）', 'aria-label': '清除笔迹', onclick: () => { commit((d) => { d.ink = []; }); toast('笔迹已清除，可以撤销'); } }, icon('trash', 17)) : null);
}

// ---------- 远端光标 ----------
export function renderCursors() {
  if (!cursorLayer) return;
  const now = Date.now();
  clear(cursorLayer, [...peers.values()].filter((p) => p.x !== undefined && now - (p.seen || 0) < 15000).map((p) =>
    h('div.cursor', { style: { left: `${p.x}px`, top: `${p.y}px`, '--c': p.color, transform: `scale(${1 / S.vp.k})` } },
      h('svg', { viewBox: '0 0 16 16', width: '16', height: '16', html: '<path d="M1 1l5 13 2-5 5-2z" fill="currentColor" stroke="white" stroke-width="1"/>' }),
      h('span.cursor-name', {}, p.name))));
}

// ---------- 右下角：纸张、历史 ----------
function renderCorner() {
  if (!cornerEl) return;
  clear(cornerEl,
    h('button.corner-btn', { type: 'button', tip: '纸张与主题色：点阵、方格、横线、白纸、牛皮纸', onclick: (e) => paperPanel(e.currentTarget) }, icon('paper', 16), '纸张'),
    h('button.corner-btn', { type: 'button', tip: S.repo?.kind === 'cloud' ? '回看历史：拖动滑块查看每次发布的版本' : '回看历史：拖动滑块查看自动保存的版本', disabled: !!S.previewing, onclick: () => cb.openHistory?.() }, icon('history', 16), '历史'));
}

// ---------- 右键菜单 ----------
function onContext(e) {
  e.preventDefault();
  const at = { x: e.clientX, y: e.clientY };
  const el = itemAt(e.target);
  const linkG = e.target.closest?.('g.link');
  const edit = canEdit();
  const w = screenToWorld(e.clientX, e.clientY);
  if (el) {
    const it = item(el.dataset.id);
    if (!it) return;
    if (!S.sel.has(it.id)) { S.sel = new Set([it.id]); S.selLink = null; emit('sel'); }
    const dup = edit ? { label: '复制一份', tip: '在旁边放一张内容相同的卡片（不复制成果和交接）', onClick: () => duplicate(it) } : null;
    const del = edit ? { label: '删除', danger: true, hint: 'Delete', tip: '删除这张卡片和连到它的线（可以撤销）', onClick: () => removeSelected() } : null;
    if (it.type === 'project') {
      const role = AI_ROLES[it.ownerRole];
      const pending = (it.outputs || []).filter((o) => o.status === 'pending');
      const out = linksFrom(it.id).filter((l) => item(l.to)?.type === 'project');
      menu(at, [
        { label: '打开项目房间', hint: 'Enter', tip: '查看成员、对话、成果和交接记录', onClick: () => cb.openRoom?.(it.id) },
        edit && role ? { label: `运行${role.name}`, tip: `让${role.name}开始工作，结果进入待确认`, onClick: () => runAgent(it.id, it.ownerRole, '') } : null,
        edit && pending.length ? { label: `确认最新的${pending[pending.length - 1].kind}`, tip: '确认后项目算完成，可以交接给下游', onClick: () => setOutputStatus(it.id, pending[pending.length - 1].id, 'confirmed') } : null,
        edit && out.length ? { label: '交给下游…', tip: '先预览再确认交接', onClick: () => cb.openHandoff?.(out[0].id) } : null,
        edit ? { label: '贴纸…', tip: '贴上“紧急”“卡住了”等贴纸', onClick: () => stickerPicker(at, it.id) } : null,
        edit && it.stage === 'accept' ? { label: '收尾回顾…', tip: '回答三个回顾问题，知识归档时会参考', onClick: () => openRetro(it.id) } : null,
        { label: '开 AI 圆桌讨论…', tip: '几个岗位各用自己的模型，围绕这个项目讨论', onClick: () => cb.openRoundtable?.(it.id) },
        { label: '问统筹 AI 这个项目', tip: '把统筹范围设为这一个项目，并打开统筹聊天框', onClick: () => { S.hubScope = [it.id]; emit('scope'); cb.openHub?.(); } },
        '-', dup, del,
      ], it.title);
    } else if (it.type === 'note') {
      menu(at, [
        edit ? { label: '编辑文字', tip: '直接在便签上修改', onClick: () => editNote(it.id) } : null,
        edit ? { label: it.tape ? '撕掉胶带' : '贴胶带', tip: '手帐胶带：把便签“贴”在画布上，纯装饰', onClick: () => toggleTape(it.id) } : null,
        edit ? { label: '贴纸…', tip: '贴上“好主意”“已拍板”等贴纸', onClick: () => stickerPicker(at, it.id) } : null,
        '-', dup, del,
      ], '笔记');
    } else if (it.type === 'file') {
      menu(at, [
        { label: '打开', tip: '预览或下载这个文件', onClick: () => cb.openFile?.(it) },
        edit && (it.mime || '').startsWith('image/') ? { label: '写说明…', tip: '拍立得下方的手写说明', onClick: () => cb.editCaption?.(it.id) } : null,
        '-', del,
      ], it.name);
    } else if (it.type === 'hub') {
      menu(at, [{ label: '打开统筹聊天', tip: '向统筹 AI 询问依赖、进展和下一步', onClick: () => cb.openHub?.() }, '-', del], '统筹台');
    }
    return;
  }
  if (linkG) {
    const l = S.doc.links.find((x) => x.id === linkG.dataset.link);
    if (!l) return;
    menu(at, [
      edit ? { label: '沿此线交接…', tip: '预览要传递的摘要、成果和附件，确认后交给下游', onClick: () => cb.openHandoff?.(l.id) } : null,
      { label: '查看交接记录', tip: '打开下游项目的交接记录', onClick: () => cb.openRoom?.(l.to, 'handoffs') },
      edit ? '-' : null,
      edit ? { label: '删除连线', danger: true, tip: '已经发生的交接记录会保留', onClick: () => { commit((d) => { d.links = d.links.filter((x) => x.id !== l.id); }); } } : null,
    ], '连线');
    return;
  }
  menu(at, [
    edit ? { label: '在这里放项目卡', hint: 'P', tip: '在鼠标位置新建一张项目卡', onClick: () => { const it = newProject({ x: w.x - 130, y: w.y - 60 }); commit((d) => d.items.push(it)); } } : null,
    edit ? { label: '在这里放笔记', hint: 'N', tip: '在鼠标位置新建一张便签', onClick: () => { const it = newNote({ x: w.x - 100, y: w.y - 40 }); commit((d) => d.items.push(it)); S.sel = new Set([it.id]); emit('sel'); editNote(it.id); } } : null,
    { label: '纸张与主题色…', tip: '换画布底纹和主题色', onClick: () => paperPanel(at) },
    { label: '适配全部内容', hint: 'Shift+1', tip: '让所有卡片都显示出来', onClick: fit },
    { label: '命令面板', hint: 'Ctrl+K', tip: '搜索并执行任何操作', onClick: () => cb.openPalette?.() },
  ], '画布');
}

function duplicate(it) {
  const copy = JSON.parse(JSON.stringify(it));
  copy.id = uid(it.type === 'project' ? 'p_' : it.type === 'note' ? 'n_' : 'f_');
  copy.x += 30; copy.y += 30;
  if (copy.type === 'project') { copy.title = `${copy.title}（副本）`; copy.outputs = []; copy.conversation = []; copy.status = 'idle'; delete copy.retro; }
  commit((d) => d.items.push(copy));
  S.sel = new Set([copy.id]);
  emit('sel');
}

function anchor(it, side) {
  const s = sizes.get(it.id) || { w: it.w || 240, h: it.h || 120 };
  if (side === 'right') return [it.x + s.w, it.y + s.h / 2];
  if (side === 'left') return [it.x, it.y + s.h / 2];
  if (side === 'bottom') return [it.x + s.w / 2, it.y + s.h];
  return [it.x + s.w / 2, it.y];
}
function curve(a, b) {
  const dx = Math.max(50, Math.abs(b[0] - a[0]) / 2);
  return `M${a[0]} ${a[1]} C${a[0] + dx} ${a[1]} ${b[0] - dx} ${b[1]} ${b[0]} ${b[1]}`;
}
function endpoints(A, B) {
  const sa = sizes.get(A.id) || { w: 240 }, sb = sizes.get(B.id) || { w: 240 };
  if (B.x >= A.x + sa.w - 20) return [anchor(A, 'right'), anchor(B, 'left')];
  if (A.x >= B.x + sb.w - 20) return [anchor(A, 'left'), anchor(B, 'right')];
  return B.y > A.y ? [anchor(A, 'bottom'), anchor(B, 'top')] : [anchor(A, 'top'), anchor(B, 'bottom')];
}

export function renderLinks(temp) {
  [...svg.querySelectorAll('g')].forEach((n) => n.remove());
  const ns = 'http://www.w3.org/2000/svg';
  const mk = (tag, attrs) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
  for (const l of S.doc.links) {
    const A = item(l.from), B = item(l.to);
    if (!A || !B) continue;
    const [a, b] = endpoints(A, B);
    const d = A.x < B.x ? curve(a, b) : `M${a[0]} ${a[1]} L${b[0]} ${b[1]}`;
    const n = handoffsOnLink(l.id).length;
    const g = mk('g', { class: `link${n ? ' handed' : ''}${S.selLink === l.id ? ' sel' : ''}`, 'data-link': l.id,
      'data-tip': t(n ? `已交接 ${n} 次。点击这条线可以查看交接记录或再次交接` : '待交接：点击这条线，预览要传递的摘要、成果和附件，确认后交给下游') });
    g.append(mk('path', { d, class: 'hit' }), mk('path', { d, class: 'line', 'marker-end': 'url(#arrow)' }));
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    const text = n ? `已交接 ${n} 次` : (l.label || '待交接');
    const w = Math.max(64, t(text).length * (S.lang === 'en' ? 7 : 12) + 24);
    g.append(mk('rect', { x: mx - w / 2, y: my - 12, width: w, height: 24, rx: 12, class: 'baton' }));
    const tx = mk('text', { x: mx, y: my + 4, 'text-anchor': 'middle', class: 'baton-text' });
    tx.textContent = t(text);
    g.append(tx);
    if (n && l.label) {
      const lt = mk('text', { x: mx, y: my - 18, 'text-anchor': 'middle', class: 'link-label' });
      lt.textContent = t(l.label);
      g.append(lt);
    }
    svg.append(g);
  }
  if (temp) {
    const g = mk('g', { class: 'link temp' });
    g.append(mk('path', { d: curve(temp.a, temp.b), class: 'line' }));
    svg.append(g);
  }
  renderLinkPop();
}

function renderLinkPop() {
  const l = S.doc.links.find((x) => x.id === S.selLink);
  if (!l) { linkPop.hidden = true; return; }
  const A = item(l.from), B = item(l.to);
  if (!A || !B) { linkPop.hidden = true; return; }
  const [a, b] = endpoints(A, B);
  const p = worldToScreen((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  linkPop.hidden = false;
  linkPop.style.left = `${p.x}px`;
  linkPop.style.top = `${p.y + 22}px`;
  const n = handoffsOnLink(l.id).length;
  clear(linkPop,
    h('div.link-pop-title', {}, `${A.title || A.text || '上游'}  到  ${B.title || B.text || '下游'}`),
    n ? h('div.link-pop-sub', {}, `已交接 ${n} 次`) : null,
    h('div.link-pop-actions', {},
      canEdit() && A.type === 'project' && B.type === 'project'
        ? h('button.btn.primary.sm', { type: 'button', tip: '打开交接预览：选择要传递的摘要、成果和附件，确认后才交给下游', onclick: () => cb.openHandoff?.(l.id) }, icon('baton', 15), '沿此线交接') : null,
      n ? h('button.btn.sm', { type: 'button', tip: '打开下游项目房间，查看收到的交接记录', onclick: () => cb.openRoom?.(B.id, 'handoffs') }, '查看交接记录') : null,
      canEdit() ? h('button.btn.sm', { type: 'button', tip: '修改连线上显示的说明，例如“任务单 + 计划”', onclick: () => editLinkLabel(l) }, '改标签') : null,
      canEdit() ? h('button.icon-btn', { type: 'button', 'aria-label': '删除连线', tip: '删除这条连线（已经发生的交接记录会保留）', onclick: () => { commit((d) => { d.links = d.links.filter((x) => x.id !== l.id); }); S.selLink = null; emit('sel'); } }, icon('trash', 16)) : null));
}

function editLinkLabel(l) {
  const input = h('input.input', { value: l.label || '', placeholder: '例如：任务单 + 计划', maxlength: 30, tip: '连线上显示的说明，最多 30 字，回车保存' });
  const save = () => { commit(() => { const x = S.doc.links.find((y) => y.id === l.id); if (x) x.label = input.value.trim(); }); };
  clear(linkPop, h('div.link-pop-actions', {}, input, h('button.btn.primary.sm', { type: 'button', tip: '保存连线标签', onclick: save }, '保存')));
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') renderLinkPop(); });
  input.focus();
}

function renderToolbar() {
  if (!toolbarEl) return;
  const edit = canEdit();
  clear(toolbarEl,
    TOOLS.map((t) => h(`button.tool${S.tool === t.id ? '.on' : ''}`, {
      type: 'button', tip: t.edit && !edit ? `${t.label}：审阅者只能查看，不能修改画板` : t.tip, 'aria-label': t.label, 'aria-pressed': S.tool === t.id ? 'true' : 'false',
      disabled: t.edit && !edit,
      onclick: () => (t.id === 'attach' ? fileInput.click() : setTool(t.id === 'scope' && S.tool === 'scope' ? 'select' : t.id)),
    }, icon(t.icon, 19))),
    h('span.tool-sep'),
    h('button.tool', { type: 'button', tip: '撤销（Ctrl+Z）：退回上一步画板改动', 'aria-label': '撤销', disabled: !edit || !S.past.length, onclick: undo }, icon('undo', 19)),
    h('button.tool', { type: 'button', tip: '重做（Ctrl+Shift+Z）：恢复刚撤销的改动', 'aria-label': '重做', disabled: !edit || !S.future.length, onclick: redo }, icon('redo', 19)),
    h('span.tool-sep'),
    h('button.tool', { type: 'button', tip: '缩小（-）', 'aria-label': '缩小', onclick: () => zoomBy(1 / 1.2) }, icon('minus', 19)),
    zoomLabel,
    h('button.tool', { type: 'button', tip: '放大（+）。按住 Ctrl 或 ⌘ 滚动滚轮也能缩放', 'aria-label': '放大', onclick: () => zoomBy(1.2) }, icon('plus', 19)),
    h('button.tool', { type: 'button', tip: '适配全部内容（Shift+1）：缩放并移动视野，让所有卡片都显示出来', 'aria-label': '适配全部内容', onclick: fit }, icon('fit', 19)));
  zoomLabel.textContent = `${Math.round(S.vp.k * 100)}%`;
}

export function setTool(t) {
  S.tool = t;
  wrap.dataset.tool = t;
  scopeHint.hidden = t !== 'scope';
  renderToolbar();
  renderPenPanel();
  renderInk();
}

// 让视野移到某张卡片并选中它（统筹聊天里点项目名时使用）
export function focusItem(id) {
  const it = item(id);
  if (!it) return;
  const s = sizes.get(id) || { w: it.w || 240, h: 140 };
  const r = rect();
  S.vp.x = (r.width - (S.drawer && r.width > 860 ? 420 : 0)) / 2 - (it.x + s.w / 2) * S.vp.k;
  S.vp.y = r.height / 2 - (it.y + s.h / 2) * S.vp.k;
  S.sel = new Set([id]);
  S.selLink = null;
  emit('sel');
  const node = world.querySelector(`.item[data-id="${id}"]`);
  node?.classList.add('flash');
  setTimeout(() => node?.classList.remove('flash'), 1200);
}

// ---------- 视口 ----------
function stopFollow() {
  if (S.follow) { S.follow = null; emit('presence'); toast('已停止跟随'); }
}
export function applyViewport() {
  if (!world) return;
  if (S.repo?.kind === 'cloud' && !S.follow) sendView(S.vp);
  renderCursors();
  if (agentLayer) agentLayer.querySelectorAll('.sprite').forEach((n) => { n.style.transform = `scale(${1 / S.vp.k})`; });
  const { x, y, k } = S.vp;
  world.style.transform = `translate(${x}px, ${y}px) scale(${k})`;
  const g = 22 * k;
  wrap.style.backgroundSize = `${g}px ${g}px`;
  wrap.style.backgroundPosition = `${x}px ${y}px`;
  if (zoomLabel) zoomLabel.textContent = `${Math.round(k * 100)}%`;
  renderLinkPop();
}
const rect = () => wrap.getBoundingClientRect();
export function screenToWorld(cx, cy) { const r = rect(); return { x: (cx - r.left - S.vp.x) / S.vp.k, y: (cy - r.top - S.vp.y) / S.vp.k }; }
function worldToScreen(x, y) { return { x: x * S.vp.k + S.vp.x, y: y * S.vp.k + S.vp.y }; }

export function zoomAt(k, cx, cy) {
  const nk = Math.min(2.5, Math.max(0.25, k));
  const r = rect();
  const px = cx - r.left, py = cy - r.top;
  S.vp.x = px - (px - S.vp.x) * (nk / S.vp.k);
  S.vp.y = py - (py - S.vp.y) * (nk / S.vp.k);
  S.vp.k = nk;
  applyViewport();
}
export function zoomBy(f) { const r = rect(); zoomAt(S.vp.k * f, r.left + r.width / 2, r.top + r.height / 2); }
function zoomTo(k) { const r = rect(); zoomAt(k, r.left + r.width / 2, r.top + r.height / 2); }

export function fit() {
  if (!S.doc.items.length) { S.vp = { x: 80, y: 60, k: 1 }; applyViewport(); return; }
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const it of S.doc.items) {
    const s = sizes.get(it.id) || { w: it.w || 240, h: it.h || 140 };
    x1 = Math.min(x1, it.x); y1 = Math.min(y1, it.y); x2 = Math.max(x2, it.x + s.w); y2 = Math.max(y2, it.y + s.h);
  }
  const full = rect();
  // 右侧侧栏打开时，只用侧栏左边的区域来适配
  const r = { width: full.width - (S.drawer && full.width > 860 ? 420 : 0), height: full.height };
  const pad = 90;
  const topPad = Math.max(pad, modelShelf?.offsetHeight + 28 || pad);
  const k = Math.min(1.2, Math.max(0.3, Math.min((r.width - pad * 2) / (x2 - x1), (r.height - topPad - pad) / (y2 - y1))));
  if (r.width < 700 && k < 0.62) {
    // 手机上整体缩得太小时，改为从左上角开始、保持可读的比例，用手指平移查看其余部分
    S.vp = { k: 0.62, x: 16 - x1 * 0.62, y: 20 - y1 * 0.62 };
  } else {
    S.vp = { k, x: (r.width - (x2 - x1) * k) / 2 - x1 * k + 24, y: topPad+(r.height-topPad-pad-(y2-y1)*k)/2-y1*k };
  }
  applyViewport();
}

export function centerWorld() { const r = rect(); return screenToWorld(r.left + r.width / 2, r.top + r.height / 2); }

// ---------- 手势 ----------
function itemAt(target) { return target.closest?.('.item'); }

function onDown(e) {
  if (e.target.closest('.toolbar, .link-pop, .empty-board, .pen-panel, .canvas-corner, .card-tools, .sticker, .comment-pin, .agent-dock, .model-shelf, .project-team-frame')) return;
  wrap.focus({ preventScroll: true });
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) { startPinch(); return; }
  const el = itemAt(e.target);
  const linkG = e.target.closest?.('g.link');
  const edit = canEdit()&&!S.reading;
  const pan = e.button === 1 || spaceDown || S.tool === 'hand' || (e.pointerType === 'touch' && !el && !linkG && S.tool === 'select');
  if (pan) { stopFollow(); mode = { kind: 'pan', sx: e.clientX, sy: e.clientY, vx: S.vp.x, vy: S.vp.y }; capture(e); return; }
  if (e.button !== 0) return;
  if (S.tool === 'pen' && edit) {
    const w0 = screenToWorld(e.clientX, e.clientY);
    mode = S.penMode === 'erase' ? { kind: 'erase', ids: new Set(), last: w0 } : { kind: 'ink', pts: [[w0.x, w0.y]] };
    if (S.inkHidden) { S.inkHidden = false; renderInk(); renderPenPanel(); }
    if (mode.kind === 'erase') eraseAlong(w0);
    capture(e);
    return;
  }
  if (S.tool === 'scope') {
    // 框选统筹：无论按在卡片上还是空白处，都开始拉框，不移动卡片
    mode = { kind: 'marquee', w: screenToWorld(e.clientX, e.clientY), base: new Set(), scope: true };
    marqueeEl.classList.add('scope');
    capture(e);
    return;
  }

  if (el && edit && (e.target.classList.contains('handle') || S.tool === 'link')) {
    const from = item(el.dataset.id);
    const s = sizes.get(from.id) || { w: 240, h: 120 };
    mode = { kind: 'link', from: from.id, a: [from.x + s.w, from.y + s.h / 2] };
    capture(e);
    return;
  }
  if (el) {
    const id = el.dataset.id;
    // 自己判断双击：选中时画板会重绘，浏览器原生 dblclick 在指针捕获下拿不到卡片
    const now = performance.now();
    if (lastTap.id === id && now - lastTap.t < 400 && !e.shiftKey) {
      lastTap = {};
      openItem(id);
      return;
    }
    lastTap = { id, t: now };
    if (e.shiftKey || e.metaKey || e.ctrlKey) { S.sel.has(id) ? S.sel.delete(id) : S.sel.add(id); }
    else if (!S.sel.has(id)) { S.sel.clear(); S.sel.add(id); }
    S.selLink = null;
    if (edit) {
      const starts = [...S.sel].map((sid) => { const it = item(sid); return it ? { id: sid, x: it.x, y: it.y } : null; }).filter(Boolean);
      const w = screenToWorld(e.clientX, e.clientY);
      mode = { kind: 'drag', w, starts, moved: false };
      beginGesture();
      capture(e);
    }
    emit('sel');
    return;
  }
  if (linkG) {
    S.selLink = linkG.dataset.link;
    S.sel.clear();
    emit('sel');
    return;
  }
  // 空白处
  const w = screenToWorld(e.clientX, e.clientY);
  if (edit && (S.tool === 'note' || S.tool === 'project')) {
    const it = S.tool === 'note' ? newNote({ x: w.x - 100, y: w.y - 40 }) : newProject({ x: w.x - 130, y: w.y - 60 });
    commit((d) => d.items.push(it));
    S.sel = new Set([it.id]);
    setTool('select');
    emit('sel');
    if (it.type === 'note') editNote(it.id);
    return;
  }
  if (!e.shiftKey) S.sel.clear();
  S.selLink = null;
  mode = { kind: 'marquee', w, base: new Set(S.sel) };
  capture(e);
  emit('sel');
}

function capture(e) { try { wrap.setPointerCapture(e.pointerId); } catch { /* 忽略 */ } }

function onMove(e) {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (S.repo?.kind === 'cloud' && e.pointerType !== 'touch') { const w = screenToWorld(e.clientX, e.clientY); sendCursor(w.x, w.y); }
  if (mode?.kind === 'pinch') { movePinch(); return; }
  if (!mode) return;
  if (mode.kind === 'ink') {
    const w = screenToWorld(e.clientX, e.clientY);
    const last = mode.pts[mode.pts.length - 1];
    if (Math.hypot(w.x - last[0], w.y - last[1]) > 2 / S.vp.k) mode.pts.push([w.x, w.y]);
    renderInk({ d: pathOf(mode.pts), color: S.penColor });
    return;
  }
  if (mode.kind === 'erase') {
    eraseAlong(screenToWorld(e.clientX, e.clientY));
    return;
  }
  if (mode.kind === 'pan') {
    S.vp.x = mode.vx + (e.clientX - mode.sx);
    S.vp.y = mode.vy + (e.clientY - mode.sy);
    applyViewport();
  } else if (mode.kind === 'drag') {
    const w = screenToWorld(e.clientX, e.clientY);
    const dx = w.x - mode.w.x, dy = w.y - mode.w.y;
    if (Math.abs(dx) + Math.abs(dy) > 2) mode.moved = true;
    for (const s of mode.starts) {
      const it = item(s.id);
      if (!it) continue;
      it.x = Math.round(s.x + dx); it.y = Math.round(s.y + dy);
      const node = world.querySelector(`.item[data-id="${s.id}"]`);
      if (node) { node.style.left = `${it.x}px`; node.style.top = `${it.y}px`; }
    }
    renderLinks();
  } else if (mode.kind === 'link') {
    const w = screenToWorld(e.clientX, e.clientY);
    renderLinks({ a: mode.a, b: [w.x, w.y] });
    world.querySelectorAll('.item.drop').forEach((n) => n.classList.remove('drop'));
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.item');
    if (over && over.dataset.id !== mode.from) over.classList.add('drop');
  } else if (mode.kind === 'marquee') {
    const w = screenToWorld(e.clientX, e.clientY);
    const x1 = Math.min(w.x, mode.w.x), y1 = Math.min(w.y, mode.w.y), x2 = Math.max(w.x, mode.w.x), y2 = Math.max(w.y, mode.w.y);
    const a = worldToScreen(x1, y1), b = worldToScreen(x2, y2);
    Object.assign(marqueeEl.style, { left: `${a.x}px`, top: `${a.y}px`, width: `${b.x - a.x}px`, height: `${b.y - a.y}px` });
    marqueeEl.hidden = false;
    const next = new Set(mode.base);
    for (const it of S.doc.items) {
      if (mode.scope && it.type !== 'project') continue;
      const s = sizes.get(it.id) || { w: it.w, h: it.h || 100 };
      if (it.x < x2 && it.x + s.w > x1 && it.y < y2 && it.y + s.h > y1) next.add(it.id);
    }
    if (mode.scope) {
      mode.found = next;
      world.querySelectorAll('.item').forEach((n) => n.classList.toggle('scoping', next.has(n.dataset.id)));
      marqueeEl.dataset.count = next.size ? t(`${next.size} 个项目`) : '';
    } else {
      S.sel = next;
      world.querySelectorAll('.item').forEach((n) => n.classList.toggle('sel', next.has(n.dataset.id)));
    }
  }
}

function onUp(e) {
  pointers.delete(e.pointerId);
  if (mode?.kind === 'pinch') { if (pointers.size < 2) mode = null; return; }
  if (!mode) return;
  const m = mode;
  mode = null;
  if (m.kind === 'ink') {
    if (m.pts.length > 1) commit((d) => { d.ink = [...(d.ink || []), { id: uid('k_'), d: pathOf(m.pts), color: S.penColor }]; });
    else renderInk();
    return;
  }
  if (m.kind === 'erase') {
    if (m.ids.size) commit((d) => { d.ink = (d.ink || []).filter((st) => !m.ids.has(st.id)); });
    return;
  }
  if (m.kind === 'drag') endGesture();
  else if (m.kind === 'link') {
    world.querySelectorAll('.item.drop').forEach((n) => n.classList.remove('drop'));
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.item');
    if (over && over.dataset.id !== m.from) {
      let made = null;
      commit(() => { made = addLink(m.from, over.dataset.id); });
      if (made) { S.selLink = made.id; S.sel.clear(); emit('sel'); }
      else toast('这两张卡片之间已经有连线了。');
    }
    renderLinks();
  } else if (m.kind === 'marquee') {
    marqueeEl.hidden = true;
    if (m.scope) {
      marqueeEl.classList.remove('scope');
      world.querySelectorAll('.item.scoping').forEach((n) => n.classList.remove('scoping'));
      const ids = [...(m.found || [])];
      setTool('select');
      if (!ids.length) { toast('框里没有项目卡，统筹范围没有变化。'); return; }
      S.hubScope = ids;
      emit('scope');
      cb.openHub?.();
      toast(`统筹 AI 现在只关注这 ${ids.length} 个项目`, 'ok');
      return;
    }
    emit('sel');
  }
}

function startPinch() {
  const [a, b] = [...pointers.values()];
  if (mode?.kind === 'drag') endGesture();
  mode = { kind: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y), k: S.vp.k, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, vx: S.vp.x, vy: S.vp.y };
}
function movePinch() {
  const [a, b] = [...pointers.values()];
  if (!a || !b) return;
  const d = Math.hypot(a.x - b.x, a.y - b.y);
  const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
  S.vp.x = mode.vx + (cx - mode.cx);
  S.vp.y = mode.vy + (cy - mode.cy);
  S.vp.k = mode.k;
  zoomAt(mode.k * (d / mode.d), cx, cy);
}

function onWheel(e) {
  if (e.target.closest('.toolbar, .link-pop, .agent-dock')) return;
  e.preventDefault();
  stopFollow();
  if (e.ctrlKey || e.metaKey) zoomAt(S.vp.k * Math.exp(-e.deltaY * 0.0022), e.clientX, e.clientY);
  else { S.vp.x -= e.deltaX; S.vp.y -= e.deltaY; applyViewport(); }
}

let lastTap = {};
function openItem(id) {
  const it = item(id);
  if (!it) return;
  if (it.type === 'project') cb.openRoom?.(it.id);
  else if (it.type === 'hub') cb.openHub?.();
  else if (it.type === 'note' && canEdit()) editNote(it.id);
  else if (it.type === 'file') cb.openFile?.(it);
}

export function editNote(id) {
  const node = world.querySelector(`.item[data-id="${id}"] .note-text`);
  const it = item(id);
  if (!node || !it) return;
  const ta = h('textarea.note-edit', { value: it.text || '', 'aria-label': '笔记内容', placeholder: '写点什么…' });
  node.replaceWith(ta);
  ta.focus();
  // 边输入边写回，画板中途重绘也不会丢字；结束编辑时记一次撤销历史
  const before = JSON.stringify(S.doc);
  ta.addEventListener('input', () => { const x = item(id); if (x) { x.text = ta.value; touch(); } });
  ta.addEventListener('blur', () => commitFrom(before));
  ta.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') ta.blur(); });
  ta.addEventListener('pointerdown', (e) => e.stopPropagation());
}

async function onFiles() {
  const files = [...fileInput.files];
  fileInput.value = '';
  if (files.length) addFiles(files);
}

// 上传文件：选中一张项目卡时附到项目上，否则在画布上放附件卡（at 为屏幕坐标，拖放时传入）
export async function addFiles(files, at) {
  const target = !at && S.sel.size === 1 ? item([...S.sel][0]) : null;
  const c = at ? screenToWorld(at.x, at.y) : centerWorld();
  for (const [i, f] of files.entries()) {
    try {
      const att = await S.repo.uploadFile(S.board.id, f);
      if (target?.type === 'project') {
        commit(() => { const p = item(target.id); p.attachments = [...(p.attachments || []), att]; });
        toast(`已附到「${target.title}」：${f.name}`);
      } else {
        commit((d) => d.items.push(newFileCard({ ...att, x: c.x - 100 + i * 24, y: c.y - 30 + i * 24 })));
      }
    } catch (err) {
      toast(`附件没有上传：${err.message}`, 'error', 6000);
    }
  }
}
