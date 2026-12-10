// 同一批项目的另外三种看法：看板（办公软件）、时间轴（甘特图）、本周跨页（子弹笔记手帐）。
import { h, icon, toast, uid } from './ui.js';
import { AI_ROLES, STAGES, STATUS } from '../../shared/roles.js';
import { S, commit, item, projects, canEdit, handoffsTo } from './store.js';
import { STATUS_TIPS } from './board.js';
import { STICKER_BY_ID } from './deco.js';
import { collectEvents, dayKey, EVENT_KINDS } from './journal.js';
import { t } from './i18n.js';

export const ALT_VIEWS = [
  { id: 'canvas', name: '画布', tip: '画布：自由摆放项目卡、连线、笔记和附件' },
  { id: 'kanban', name: '看板', tip: '看板：按阶段或状态分列，适合每天推进；拖动卡片可以换阶段' },
  { id: 'timeline', name: '时间轴', tip: '时间轴：按日期看每个项目的截止日和发生过的事' },
  { id: 'week', name: '本周', tip: '本周跨页：像手帐一样按天记待办，周末把没做完的迁移到下周' },
];

const stOf = (p) => (S.running.has(p.id) ? 'generating' : p.status || 'idle');
const unreadCount = (pid) => S.discussions.filter((d) => d.project_item === pid).length;
const DAY = 86400000;
const parseDay = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (k, n) => dayKey(parseDay(k).getTime() + n * DAY);
export const mondayOf = (t = Date.now()) => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return dayKey(d); };
const WEEK = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

function miniCard(p, open) {
  const st = stOf(p);
  const role = AI_ROLES[p.ownerRole];
  return h(`div.kcard.stage-${p.stage}`, {
    tabindex: 0, draggable: canEdit() && (S.kanbanGroup || 'stage') === 'stage' ? 'true' : null, 'data-id': p.id,
    tip: canEdit() ? '点击进入项目房间；拖到其他列可以换阶段' : '点击进入项目房间',
    onclick: () => open(p.id), onkeydown: (e) => { if (e.key === 'Enter') open(p.id); },
    ondragstart: (e) => { e.dataTransfer.setData('text/plain', p.id); e.currentTarget.classList.add('dragging'); },
    ondragend: (e) => e.currentTarget.classList.remove('dragging'),
  },
  h('div.kcard-head', {}, h('span.badge.ai', {}, icon(role?.icon || 'project', 13)), h('span.card-role', {}, role?.name || ''),
    h(`span.pill.st-${st}`, { tip: STATUS_TIPS[st] }, STATUS[st].name)),
  h('div.kcard-title', {}, p.title),
  (p.stickers || []).length ? h('div.kcard-stickers', {}, p.stickers.map((s) => h(`span.sticker.mini.s-${s}`, { tip: STICKER_BY_ID[s]?.tip }, STICKER_BY_ID[s]?.name))) : null,
  h('div.kcard-foot', {},
    p.due ? h('span', { tip: '截止日期' }, `截止 ${p.due.slice(5)}`) : h('span.muted', {}, '未设截止'),
    h('span', { tip: '收到的交接次数和讨论条数' }, `收到 ${handoffsTo(p.id).length}　讨论 ${unreadCount(p.id)}`)));
}

// ---------- 看板 ----------
export function kanbanView(open) {
  const group = S.kanbanGroup || 'stage';
  const cols = group === 'stage'
    ? STAGES.map((s) => ({ id: s.id, name: s.name, tip: `${s.name}：这一段主要产出${s.product}`, items: projects().filter((p) => p.stage === s.id) }))
    : Object.keys(STATUS).map((k) => ({ id: k, name: STATUS[k].name, tip: STATUS_TIPS[k], items: projects().filter((p) => stOf(p) === k) }));
  return h('div.alt.kanban', {},
    h('div.alt-bar', {},
      h('div.seg', { role: 'radiogroup', 'aria-label': '看板分组' }, [['stage', '按阶段', '按需求、执行、验收三个阶段分列；可以拖动卡片换阶段'], ['status', '按状态', '按未开始、生成中、待确认、完成、失败分列（状态由成果决定，不能拖动）']].map(([k, n, tip]) =>
        h(`button.seg-btn${group === k ? '.on' : ''}`, { type: 'button', role: 'radio', 'aria-checked': group === k ? 'true' : 'false', tip, onclick: () => { S.kanbanGroup = k; S.renderAlt(); } }, n)))),
    h('div.kcols', {}, cols.map((c) => h(`section.kcol${group === 'stage' ? `.stage-${c.id}` : ''}`, {
      'data-col': c.id,
      ondragover: (e) => { if (group === 'stage' && canEdit()) { e.preventDefault(); e.currentTarget.classList.add('over'); } },
      ondragleave: (e) => e.currentTarget.classList.remove('over'),
      ondrop: (e) => {
        e.preventDefault(); e.currentTarget.classList.remove('over');
        const id = e.dataTransfer.getData('text/plain');
        if (group !== 'stage' || !item(id) || item(id).stage === c.id) return;
        commit(() => { item(id).stage = c.id; });
        toast(`「${item(id).title}」移到了${c.name}`);
      },
    },
    h('header.kcol-head', { tip: c.tip }, h('span', {}, c.name), h('span.count', {}, c.items.length)),
    h('div.kcol-body', {}, c.items.length ? c.items.map((p) => miniCard(p, open)) : h('p.empty.small', {}, '空'))))));
}

// ---------- 时间轴 ----------
export function timelineView(open) {
  const start = S.tlStart || addDays(mondayOf(), -7);
  const days = Array.from({ length: 28 }, (_, i) => addDays(start, i));
  const today = dayKey(Date.now());
  const ev = collectEvents();
  const nav = (n) => { S.tlStart = addDays(start, n); S.renderAlt(); };
  const rows = projects().map((p) => {
    const mine = ev.filter((e) => e.pid === p.id);
    const first = mine[0] ? dayKey(mine[0].at) : today;
    const end = p.due || null;
    const idx = (k) => days.indexOf(k);
    const clampIdx = (k) => (k < days[0] ? 0 : k > days[27] ? 27 : idx(k));
    const bar = end ? { from: clampIdx(first < end ? first : end), to: clampIdx(end), late: end < today && stOf(p) !== 'done' } : null;
    const byDay = new Map();
    for (const e of mine) { const k = dayKey(e.at); if (idx(k) >= 0) { if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(e); } }
    return h('div.tl-row', {},
      h('div.tl-label', {},
        h('button.link-btn', { type: 'button', tip: '进入项目房间', onclick: () => open(p.id) }, p.title),
        h('input.input.date', { type: 'date', value: p.due || '', disabled: !canEdit(), 'aria-label': `${p.title} 的截止日期`, tip: '设置截止日期，时间轴上会画出从开始到截止的条带',
          onchange: (e) => commit(() => { item(p.id).due = e.target.value || undefined; }) })),
      h('div.tl-track', { style: { gridTemplateColumns: 'repeat(28, 1fr)' } },
        bar ? h(`div.tl-bar.stage-${p.stage}${bar.late ? '.late' : ''}`, { style: { gridColumn: `${bar.from + 1} / ${bar.to + 2}` }, tip: `${p.title}：${first} 开始，${end} 截止${bar.late ? '，已逾期' : ''}` }) : null,
        [...byDay].map(([k, list]) => h(`span.tl-dot.ev-${list[list.length - 1].kind}`, {
          style: { gridColumn: `${idx(k) + 1}` },
          tip: `${k}\n${list.map((e) => `${EVENT_KINDS[e.kind].name}：${e.text}`).join('\n').slice(0, 400)}`,
        }, list.length > 1 ? list.length : null))));
  });
  return h('div.alt.timeline-view', {},
    h('div.alt-bar', {},
      h('button.btn.sm', { type: 'button', tip: '往前看两周', onclick: () => nav(-14) }, '‹ 前两周'),
      h('button.btn.sm', { type: 'button', tip: '回到包含今天的四周', onclick: () => { S.tlStart = null; S.renderAlt(); } }, '今天'),
      h('button.btn.sm', { type: 'button', tip: '往后看两周', onclick: () => nav(14) }, '后两周 ›'),
      h('span.muted.small', {}, `${days[0]} 至 ${days[27]}`),
      h('span.tl-legend', {}, ['confirm', 'handoff', 'decision', 'fail'].map((k) => h(`span.tl-dot.ev-${k}`, { tip: EVENT_KINDS[k].tip }))), h('span.muted.small', {}, '确认 / 交接 / 决定 / 失败')),
    h('div.tl-grid', {},
      h('div.tl-row.tl-header', {}, h('div.tl-label', {}, '项目 / 截止'),
        h('div.tl-track', { style: { gridTemplateColumns: 'repeat(28, 1fr)' } }, days.map((k) => {
          const d = parseDay(k);
          return h(`span.tl-day${k === today ? '.today' : ''}${d.getDay() === 0 || d.getDay() === 6 ? '.weekend' : ''}`, { tip: `${k} ${t(WEEK[(d.getDay() + 6) % 7])}` }, d.getDate() === 1 || k === days[0] ? `${d.getMonth() + 1}/${d.getDate()}` : d.getDate());
        }))),
      rows.length ? rows : h('p.empty', {}, '画板上还没有项目。')));
}

// ---------- 本周跨页（子弹笔记） ----------
const BULLET = { task: '•', done: '×', migrated: '>', event: '○', note: '–' };
const BULLET_TIP = { task: '待办：点一下标记完成', done: '已完成：点一下改回待办', migrated: '已迁移到下周', event: '事件：发生或安排的事', note: '笔记：一句备忘' };

export function weekView(open) {
  const wk = S.weekStart || mondayOf();
  const list = S.doc.week?.[wk] || [];
  const today = dayKey(Date.now());
  const ev = collectEvents();
  const edit = canEdit();
  const setWeek = (fn) => commit((d) => { d.week = { ...(d.week || {}) }; d.week[wk] = fn([...(d.week[wk] || [])]); });
  const add = (day, text) => {
    const t = text.trim();
    if (!t) return;
    const kind = /^o\s/i.test(t) ? 'event' : /^-\s/.test(t) ? 'note' : 'task';
    setWeek((l) => [...l, { id: uid('w_'), day, kind, text: t.replace(/^(o|-)\s+/i, ''), done: false }]);
  };
  const cols = WEEK.map((name, i) => {
    const k = addDays(wk, i);
    const due = projects().filter((p) => p.due === k);
    const happened = ev.filter((e) => dayKey(e.at) === k);
    const bullets = list.filter((b) => b.day === i);
    const input = h('input.input.week-add', { placeholder: '+ 写一条', 'aria-label': `${name} 新增一条`, disabled: !edit,
      tip: '回车添加。默认是待办；以“o ”开头是事件，以“- ”开头是笔记', onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { add(i, e.target.value); } } });
    return h(`section.wcol${k === today ? '.today' : ''}`, {},
      h('header.wcol-head', { tip: k }, h('strong', {}, name), h('span.muted.small', {}, k.slice(5))),
      due.map((p) => h('button.chip.due', { type: 'button', tip: '这天截止的项目，点击进入项目房间', onclick: () => open(p.id) }, `截止：${p.title}`)),
      happened.length ? h('div.week-happened', { tip: happened.map((e) => `${EVENT_KINDS[e.kind].name}：${e.text}`).join('\n').slice(0, 500) }, `${happened.length} 件事发生`) : null,
      h('ul.bullets', {}, bullets.map((b) => {
        const sym = b.migrated ? 'migrated' : b.kind === 'task' ? (b.done ? 'done' : 'task') : b.kind;
        return h(`li.bullet.b-${sym}`, {},
          h('button.bullet-sym', { type: 'button', disabled: !edit || b.kind !== 'task' || b.migrated, tip: BULLET_TIP[sym], 'aria-label': BULLET_TIP[sym],
            onclick: () => setWeek((l) => l.map((x) => (x.id === b.id ? { ...x, done: !x.done } : x))) }, BULLET[sym]),
          h('span.bullet-text', {}, b.text),
          edit ? h('button.chip-x', { type: 'button', 'aria-label': '删除这一条', tip: '删除这一条', onclick: () => setWeek((l) => l.filter((x) => x.id !== b.id)) }, '×') : null);
      })),
      input);
  });
  const undone = list.filter((b) => b.kind === 'task' && !b.done && !b.migrated);
  const go = (n) => { S.weekStart = addDays(wk, n); S.renderAlt(); };
  return h('div.alt.week-view', {},
    h('div.alt-bar', {},
      h('button.btn.sm', { type: 'button', tip: '上一周', onclick: () => go(-7) }, '‹ 上周'),
      h('button.btn.sm', { type: 'button', tip: '回到本周', onclick: () => { S.weekStart = null; S.renderAlt(); } }, '本周'),
      h('button.btn.sm', { type: 'button', tip: '下一周', onclick: () => go(7) }, '下周 ›'),
      h('strong', {}, `${wk} 这一周`),
      edit ? h('button.btn.sm', { type: 'button', disabled: !undone.length, tip: '子弹笔记的“迁移”：把本周没完成的待办标成“>”，复制到下周一', onclick: () => {
        const next = addDays(wk, 7);
        commit((d) => {
          d.week = { ...(d.week || {}) };
          d.week[wk] = (d.week[wk] || []).map((b) => (undone.find((u) => u.id === b.id) ? { ...b, migrated: true } : b));
          d.week[next] = [...(d.week[next] || []), ...undone.map((b) => ({ ...b, id: uid('w_'), day: 0, migrated: false, from: wk }))];
        });
        toast(`已把 ${undone.length} 条待办迁移到下周`, 'ok');
      } }, `迁移未完成（${undone.length}）到下周`) : null),
    h('div.wcols', {}, cols));
}
