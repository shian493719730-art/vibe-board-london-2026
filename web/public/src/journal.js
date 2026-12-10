// 借鉴日记软件：把画板上发生的事串成时间线、每天一篇接力日记、活动热力日历、收尾回顾提问。
import { h, icon, clear, modal, toast, fmtTime } from './ui.js';
import { AI_ROLES } from '../../shared/roles.js';
import { S, emit, commit, item, projects, canEdit } from './store.js';
import { api } from './api.js';

const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const titleOf = (id) => item(id)?.title || item(id)?.text || '已删除的卡片';

export const EVENT_KINDS = {
  output: { name: '产出', icon: 'spark', tip: 'AI 岗位或真人产出了一份成果' },
  confirm: { name: '确认', icon: 'check', tip: '有人确认了一份成果' },
  reject: { name: '退回', icon: 'close', tip: '有人退回了一份成果' },
  handoff: { name: '交接', icon: 'baton', tip: '沿连线把材料交给了下游' },
  decision: { name: '决定', icon: 'approver', tip: '在讨论里记录了一个决定' },
  comment: { name: '留言', icon: 'chat', tip: '在讨论里留言' },
  fail: { name: '失败', icon: 'retry', tip: 'AI 岗位生成失败' },
  retro: { name: '回顾', icon: 'book', tip: '完成了收尾回顾' },
};

// 从画板、交接和讨论中汇总出所有事件
export function collectEvents() {
  const ev = [];
  for (const p of projects()) {
    for (const o of p.outputs || []) {
      ev.push({ at: o.at, kind: 'output', pid: p.id, text: `${AI_ROLES[o.role]?.name || '真人'}产出${o.kind}：${o.data?.title || ''}` });
      if (o.decidedAt && o.status !== 'pending') { const who = o.decidedBy || '有人'; ev.push({ at: o.decidedAt, kind: o.status === 'confirmed' ? 'confirm' : 'reject', pid: p.id, text: o.status === 'confirmed' ? `${who}确认了${o.kind}` : `${who}退回了${o.kind}` }); }
    }
    for (const c of p.conversation || []) if (c.failed) ev.push({ at: c.at, kind: 'fail', pid: p.id, text: c.text });
    if (p.retro?.at) ev.push({ at: p.retro.at, kind: 'retro', pid: p.id, text: `${p.retro.by || '团队'}完成了收尾回顾` });
  }
  for (const x of S.handoffs) ev.push({ at: x.created_at, kind: 'handoff', pid: x.to_item, from: x.from_item, text: `${x.created_by_name || '有人'}把「${x.payload?.fromTitle || titleOf(x.from_item)}」交给「${x.payload?.toTitle || titleOf(x.to_item)}」` });
  for (const d of S.discussions) ev.push({ at: d.created_at, kind: d.kind === 'decision' ? 'decision' : 'comment', pid: d.project_item, text: `${d.author_name || '成员'}：${d.body}` });
  return ev.filter((e) => e.at).sort((a, b) => (a.at < b.at ? -1 : 1));
}

function eventRow(e, showProject = true) {
  const k = EVENT_KINDS[e.kind];
  return h(`li.ev.ev-${e.kind}`, {},
    h('span.ev-dot', { tip: k.tip }, icon(k.icon, 13)),
    h('div', {},
      h('div.ev-text', {}, e.text),
      h('div.ev-meta', {}, fmtTime(e.at), showProject && e.pid && item(e.pid) ? `　${titleOf(e.pid)}` : '')));
}

// ---------- 项目时间线（项目房间里的一个标签） ----------
export function timelinePane(pid) {
  const ev = collectEvents().filter((e) => e.pid === pid || e.from === pid);
  if (!ev.length) return h('p.empty', {}, '这个项目还没有发生任何事。运行 AI、确认成果、交接或留言后，会按时间出现在这里。');
  const groups = new Map();
  for (const e of ev) { const k = dayKey(e.at); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e); }
  return h('div.timeline', {}, [...groups].reverse().map(([day, list]) => h('section.tl-day', {},
    h('h4.tl-date', {}, day),
    h('ol.ev-list', {}, [...list].reverse().map((e) => eventRow(e, false))))));
}

// ---------- 活动热力日历 + 接力日记 ----------
function heatmap(byDay, selected, onPick) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const start = new Date(today);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7) - 7 * 11); // 12 周，从周一开始
  const cells = [];
  for (let i = 0; i < 84; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const k = dayKey(d);
    const n = byDay.get(k)?.length || 0;
    const lvl = n === 0 ? 0 : n < 3 ? 1 : n < 6 ? 2 : n < 10 ? 3 : 4;
    const future = d > today;
    cells.push(h(`button.heat.l${lvl}${k === selected ? '.on' : ''}${future ? '.future' : ''}${S.doc.diary?.[k] ? '.has-diary' : ''}`, {
      type: 'button', disabled: future, 'aria-label': `${k}，${n} 件事`,
      tip: `${k}：${n} 件事${S.doc.diary?.[k] ? '，有日记' : ''}。点击查看这一天`, onclick: () => onPick(k),
    }));
  }
  return h('div.heatmap-wrap', {},
    h('div.heatmap', { role: 'grid', 'aria-label': '最近 12 周的活动' }, cells),
    h('div.heat-legend', { tip: '颜色越深，这一天发生的事越多；带小圆点的日子写过日记' }, '少', [0, 1, 2, 3, 4].map((l) => h(`span.heat.l${l}`)), '多'));
}

export function diaryDrawer() {
  const ev = collectEvents();
  const byDay = new Map();
  for (const e of ev) { const k = dayKey(e.at); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(e); }
  const day = S.diaryDay || dayKey(Date.now());
  const list = byDay.get(day) || [];
  const entry = S.doc.diary?.[day];
  const busy = S.diaryBusy === day;
  return h('div.drawer-body.diary', {},
    heatmap(byDay, day, (k) => { S.diaryDay = k; emit('hub'); }),
    h('div.diary-head', {},
      h('h3', {}, day === dayKey(Date.now()) ? `今天　${day}` : day),
      h('span.muted.small', { tip: '这一天发生的事件数' }, `${list.length} 件事`)),
    entry ? h('article.diary-entry', {},
      h('h4', {}, entry.title || '接力日记'),
      h('p.pre', {}, entry.text),
      h('p.muted.small', {}, `${entry.demo ? '演示模拟　' : ''}统筹 AI 写于 ${fmtTime(entry.at)}`)) : null,
    canEdit() && list.length ? h('button.btn.sm', { type: 'button', disabled: busy, tip: '让统筹 AI 根据这一天的事件，写一篇不超过 180 字的接力日记，保存在画板上', onclick: () => writeDiary(day, list) },
      icon('book', 14), busy ? '正在写…' : entry ? '重写这天的日记' : '写这天的接力日记') : null,
    !canEdit() && !entry && list.length ? h('p.muted.small', {}, '审阅者不能写画板日记，可以请编辑者生成。') : null,
    list.length ? h('ol.ev-list', {}, [...list].reverse().map((e) => eventRow(e))) : h('p.empty', {}, '这一天没有记录。点日历上颜色深的日子看看。'));
}

async function writeDiary(day, list) {
  S.diaryBusy = day;
  emit('hub');
  try {
    const r = await api.hubDiary({
      date: day,
      events: list.map((e) => ({ time: fmtTime(e.at), kind: EVENT_KINDS[e.kind].name, project: e.pid ? titleOf(e.pid) : '画板', text: e.text.slice(0, 200) })),
    });
    commit((d) => { d.diary = { ...(d.diary || {}), [day]: { title: r.title, text: r.text, at: new Date().toISOString(), model: r.model, demo: !!r.demo } }; }, { history: false });
    toast('接力日记已写好', 'ok');
  } catch (e) {
    toast(`日记没有写成：${e.message}`, 'error', 6000);
  } finally {
    S.diaryBusy = null;
    emit('hub');
  }
}

// ---------- 收尾回顾（借鉴日记软件的写作提示） ----------
export const RETRO_QUESTIONS = ['这次最意外的是什么？', '下次会提前做什么？', '哪些东西值得以后复用？'];

export function openRetro(pid) {
  const p = item(pid);
  if (!p || !canEdit()) return;
  const boxes = RETRO_QUESTIONS.map((q, i) => h('textarea.textarea', { rows: 2, value: p.retro?.answers?.[i] || '', 'aria-label': q, tip: `回答“${q}”，可以只写一句`, placeholder: '一两句话就够' }));
  modal({
    title: `收尾回顾：${p.title}`,
    body: h('div.form.retro', {},
      h('p.muted', {}, '验收结束了，花一分钟回答三个问题。知识归档岗位整理归档摘要时会参考这些回答。'),
      RETRO_QUESTIONS.map((q, i) => [h('label.lbl', {}, q), boxes[i]])),
    actions: [
      { label: '跳过', tip: '先不回顾，之后可以在项目房间里点“收尾回顾”再填' },
      { label: '保存回顾', primary: true, tip: '保存回答，归档时 AI 会参考', onClick: () => {
        const answers = boxes.map((b) => b.value.trim());
        if (!answers.some(Boolean)) { toast('至少回答一个问题再保存。'); return false; }
        commit(() => { const x = item(pid); x.retro = { answers, at: new Date().toISOString(), by: S.user?.email?.split('@')[0] || '我' }; });
        S.repo?.snapshot?.(S.board?.id, S.doc, '收尾回顾');
        toast('回顾已保存，知识归档岗位运行时会参考', 'ok');
      } },
    ],
  });
}
