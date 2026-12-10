// 跨项目统筹的独立聊天框。聊天记录按“画板 + 当前账号”保存在本机，不写进画板，
// 所以审阅者也能问，问答不会进入撤销历史，也不需要发布。
import { h, icon, clear, toast, fmtTime, uid } from './ui.js';
import { AI_ROLES, STAGE_BY_ID, STATUS } from '../../shared/roles.js';
import { S, emit, item, projects, canEdit, handoffsOnLink, handoffsTo, ls } from './store.js';
import { boardContext, runAgent, setOutputStatus, renderData } from './work.js';
import { api } from './api.js';
import { setTool, focusItem, STATUS_TIPS } from './board.js';

const QUICK = [
  ['哪里卡住了？', '找出失败、待确认和等上游交接的地方'],
  ['下一步谁该做什么？', '按负责人列出接下来最该做的事'],
  ['整体进展怎么样？', '用一句话概括，再列出各项目状态'],
  ['有什么风险？', '指出可能影响交付的依赖或问题'],
];

const key = () => `relay:hubchat:${S.board?.id}:${S.user?.id || 'local'}`;
export const hubChat = () => ls.get(key(), []);
function saveChat(list) { ls.set(key(), list.slice(-200)); }

export async function hubAsk(question) {
  const q = String(question || '').trim();
  if (!q || S.hubBusy || !S.board) return;
  const scopeIds = S.hubScope.filter((id) => item(id));
  const scope = scopeIds.map((id) => item(id).title);
  const prior = hubChat();
  saveChat([...prior, { id: uid('q_'), from: 'user', text: q, scope, at: new Date().toISOString() }]);
  S.hubBusy = true;
  S.hubDraft = '';
  emit('hub');
  try {
    const res = await api.hubChat({ question: q, scope, board: boardContext(scopeIds), history: prior.slice(-8) });
    const ids = (res.projects || []).map((t) => projects().find((p) => p.title === t)?.id).filter(Boolean);
    saveChat([...hubChat(), { id: uid('a_'), from: 'hub', text: res.reply, projectIds: ids, at: new Date().toISOString(), model: res.model, demo: !!res.demo }]);
  } catch (e) {
    saveChat([...hubChat(), { id: uid('a_'), from: 'hub', failed: true, text: e.message, retry: q, code: e.code, at: new Date().toISOString() }]);
  } finally {
    S.hubBusy = false;
    emit('hub');
  }
}

function setScope(ids, msg) {
  S.hubScope = ids;
  emit('scope');
  if (msg) toast(msg, 'ok');
}

function stats() {
  const ps = projects();
  const st = (p) => (S.running.has(p.id) ? 'generating' : p.status || 'idle');
  return [
    ['项目', ps.length, '画板上的项目数量'],
    ['待确认', ps.filter((p) => st(p) === 'pending').length, STATUS_TIPS.pending],
    ['失败', ps.filter((p) => st(p) === 'failed').length, STATUS_TIPS.failed],
    ['待交接', S.doc.links.filter((l) => !handoffsOnLink(l.id).length).length, '还没有交接过的连线数量'],
  ];
}

function scopeBar() {
  const scoped = S.hubScope.filter((id) => item(id));
  const selected = [...S.sel].filter((id) => item(id)?.type === 'project');
  return h('div.scope-bar', {},
    h('span.scope-label', { tip: '统筹 AI 回答时只看这里列出的项目。没有框选时看全部项目' }, '范围'),
    scoped.length
      ? h('div.scope-chips', {}, scoped.map((id) => h('span.chip.scope-chip', {},
        h('button.link-btn', { type: 'button', tip: '在画布上定位这张项目卡', onclick: () => focusItem(id) }, item(id).title),
        h('button.chip-x', { type: 'button', 'aria-label': `移出 ${item(id).title}`, tip: '把这个项目移出统筹范围', onclick: () => setScope(scoped.filter((x) => x !== id)) }, '×'))))
      : h('span.scope-all', {}, '全部项目'),
    h('div.scope-actions', {},
      h('button.btn.sm', { type: 'button', tip: '在画布上拖出一个框，圈住要统筹的项目卡（快捷键 F）', onclick: () => { setTool('scope'); toast('在画布上拖出一个框，圈住要统筹的项目卡'); } }, icon('frame', 14), '框选项目'),
      selected.length && selected.join() !== scoped.join()
        ? h('button.btn.sm', { type: 'button', tip: '把画布上当前选中的项目卡设为统筹范围', onclick: () => setScope(selected, `统筹范围改为选中的 ${selected.length} 个项目`) }, `用选中的 ${selected.length} 个`) : null,
      scoped.length ? h('button.btn.sm', { type: 'button', tip: '清除范围，统筹 AI 重新看全部项目', onclick: () => setScope([], '统筹范围已恢复为全部项目') }, '看全部') : null));
}

function message(m) {
  if (m.from === 'user') {
    return h('li.chat-msg.me', {},
      h('div.bubble', {}, m.text),
      h('div.chat-meta', {}, m.scope?.length ? `范围：${m.scope.length} 个项目　` : '', fmtTime(m.at)));
  }
  return h(`li.chat-msg.ai${m.failed ? '.failed' : ''}`, {},
    h('span.badge.ai', { tip: '跨项目统筹 AI' }, icon('orchestrator', 14)),
    h('div', {},
      h('div.bubble', {}, m.text),
      m.projectIds?.length ? h('div.chat-refs', {}, m.projectIds.filter((id) => item(id)).map((id) =>
        h('button.chip.ref', { type: 'button', tip: '在画布上定位这张项目卡', onclick: () => focusItem(id) }, item(id).title))) : null,
      h('div.chat-meta', {}, m.demo ? '演示模拟，未调用模型　' : '', fmtTime(m.at),
        m.failed && m.retry ? h('button.link-btn', { type: 'button', tip: '用同一个问题再问一次', onclick: () => hubAsk(m.retry) }, '　重试') : null,
        m.failed && m.code === 'relay_unpaired' ? h('span', {}, '　请先到「连接与授权」配对') : null)));
}

function details() {
  const ps = projects();
  const hub = S.doc.items.find((i) => i.type === 'hub');
  const rows = S.doc.links.map((l) => {
    const A = item(l.from), B = item(l.to);
    const n = handoffsOnLink(l.id).length;
    return { A, B, n, state: n ? '已交接' : A?.status === 'done' ? '可交接' : '等待上游' };
  }).filter((r) => r.A && r.B);
  const report = hub && [...(hub.outputs || [])].reverse()[0];
  const running = hub && S.running.has(hub.id);
  return h('details.hub-more', { open: S.hubMoreOpen || null, ontoggle: (e) => { S.hubMoreOpen = e.target.open; } },
    h('summary', { tip: '展开查看每个项目的状态、每条连线的交接情况，以及完整的统筹报告' }, '依赖明细与完整报告'),
    h('div.table-wrap', {}, h('table.data', {}, h('thead', {}, h('tr', {}, ['项目', '阶段', '状态', '收到'].map((t) => h('th', {}, t)))),
      h('tbody', {}, ps.map((p) => {
        const st = S.running.has(p.id) ? 'generating' : p.status || 'idle';
        return h('tr', {}, h('td', {}, h('button.link-btn', { type: 'button', tip: '在画布上定位这张项目卡', onclick: () => focusItem(p.id) }, p.title)),
          h('td', {}, STAGE_BY_ID[p.stage]?.name || ''), h('td', {}, h(`span.pill.st-${st}`, { tip: STATUS_TIPS[st] }, STATUS[st].name)),
          h('td', { tip: '收到上游交接的次数' }, String(handoffsTo(p.id).length)));
      })))),
    rows.length ? h('ul.deps', {}, rows.map((r) => h('li', {}, h('span', {}, r.A.title || r.A.text), icon('baton', 14), h('span', {}, r.B.title || r.B.text),
      h(`span.verdict.${r.state === '已交接' ? 'ok' : r.state === '可交接' ? 'warn' : 'muted'}`, {
        tip: r.state === '已交接' ? '上游已经确认交接' : r.state === '可交接' ? '上游成果已确认，可以交接了' : '上游还没完成，下游在等',
      }, r.n ? `已交接 ${r.n} 次` : r.state)))) : h('p.empty', {}, '画板上还没有连线。'),
    hub && canEdit() ? h('button.btn.sm', { type: 'button', disabled: running, tip: '让统筹 AI 生成一份结构化报告（项目健康度、依赖、风险、下一步），保存在统筹台上', onclick: () => runAgent(hub.id, 'orchestrator', '生成当前画板的依赖与进展报告') }, running ? '报告生成中…' : '生成完整统筹报告') : null,
    report ? h('article.output', {}, h('div.output-kind', {}, `统筹报告　${fmtTime(report.at)}`), h('p.output-summary', {}, report.data?.summary || ''), renderData(report.data),
      canEdit() && report.status === 'pending' ? h('button.btn.sm', { type: 'button', tip: '确认这份报告，标记为已确认', onclick: () => setOutputStatus(hub.id, report.id, 'confirmed') }, '确认报告') : null) : null);
}

export function hubPanel() {
  const list = hubChat();
  const input = h('textarea.textarea.chat-box', {
    rows: 2, maxlength: 2000, 'data-keep': 'hubq', placeholder: '问统筹 AI，例如：哪个项目在等上游？',
    tip: '输入问题，回车发送，Shift+回车换行', 'aria-label': '向统筹 AI 提问', value: S.hubDraft || '',
  });
  const send = () => { const q = input.value; input.value = ''; input._init = ''; S.hubDraft = ''; hubAsk(q); };
  input.addEventListener('input', () => { S.hubDraft = input.value; });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); send(); }
  });
  const log = h('ol.chat-log', { 'aria-live': 'polite' },
    list.length ? list.map(message) : h('li.chat-empty', {},
      h('p', {}, '我是跨项目统筹 AI，只看项目之间的依赖和进展，回答尽量简短。'),
      h('p.muted.small', {}, '想只问几个项目？点“框选项目”，在画布上圈住它们。')),
    S.hubBusy ? h('li.chat-msg.ai', {}, h('span.badge.ai', {}, icon('orchestrator', 14)), h('div.bubble.typing', {}, h('i.spinner'), '正在查看画板…')) : null);
  const panel = h('div.hub-chat', {},
    h('div.hub-strip', {}, stats().map(([n, v, tip]) => h('span.stat', { tip }, h('b', {}, v), n))),
    scopeBar(),
    log,
    h('div.quick', {}, QUICK.map(([q, tip]) => h('button.chip.quick-q', { type: 'button', tip, disabled: S.hubBusy, onclick: () => hubAsk(q) }, q)),
      h('button.chip.quick-q.rt-chip', { type: 'button', tip: '不只问统筹一个：请几个岗位一起上桌，各用自己的模型讨论', onclick: () => S.openRoundtable?.(S.hubScope[0]) }, '开 AI 圆桌')),
    h('div.chat-input', {}, input,
      h('button.btn.primary.send', { type: 'button', 'aria-label': '发送', tip: '发送问题（回车）', disabled: S.hubBusy, onclick: send }, icon('send', 16))),
    h('div.chat-foot', {},
      list.length ? h('button.link-btn', { type: 'button', tip: '清空这张画板上你和统筹 AI 的聊天记录（只影响这台设备）', onclick: () => { saveChat([]); emit('hub'); } }, '清空聊天') : null,
      h('span.muted.small', {}, '聊天记录只保存在这台设备上')),
    details());
  requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
  return panel;
}
