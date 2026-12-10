// 借鉴手帐：贴纸、胶带、纸张和主题色。都可以不用，默认很克制。
import { h, popover, toast } from './ui.js';
import { S, emit, commit, item, canEdit } from './store.js';

export const STICKERS = [
  { id: 'urgent', name: '紧急', tip: '紧急：需要尽快处理' },
  { id: 'stuck', name: '卡住了', tip: '卡住了：进展受阻，需要有人帮忙' },
  { id: 'waiting', name: '等外部', tip: '等外部：在等团队以外的人或系统' },
  { id: 'idea', name: '好主意', tip: '好主意：值得展开讨论的想法' },
  { id: 'decided', name: '已拍板', tip: '已拍板：相关决定已经做出' },
  { id: 'review', name: '需评审', tip: '需评审：请审阅者看一下' },
];
export const STICKER_BY_ID = Object.fromEntries(STICKERS.map((s) => [s.id, s]));

export const TAPES = [
  { id: 'blue', name: '蓝色胶带' }, { id: 'green', name: '绿色胶带' }, { id: 'pink', name: '粉色胶带' }, { id: 'yellow', name: '黄色胶带' },
];

export const PAPERS = [
  { id: 'dot', name: '点阵', tip: '点阵纸：默认，方便对齐又不抢眼' },
  { id: 'grid', name: '方格', tip: '方格纸：适合画结构和排布' },
  { id: 'lined', name: '横线', tip: '横线纸：像笔记本，适合写字多的画板' },
  { id: 'plain', name: '白纸', tip: '白纸：没有任何底纹' },
  { id: 'kraft', name: '牛皮纸', tip: '牛皮纸：暖色手帐风' },
];

export const ACCENTS = [
  { id: 'cobalt', name: '钴蓝', tip: '主题色：钴蓝（默认）' },
  { id: 'green', name: '墨绿', tip: '主题色：墨绿' },
  { id: 'plum', name: '梅紫', tip: '主题色：梅紫' },
  { id: 'ink', name: '墨黑', tip: '主题色：墨黑' },
];

export const settings = () => ({ paper: 'dot', accent: 'cobalt', ...(S.doc.settings || {}) });

export function applySettings() {
  const st = settings();
  document.documentElement.dataset.accent = st.accent;
  const c = document.querySelector('.canvas');
  if (c) c.dataset.paper = st.paper;
}

export function toggleSticker(id, sticker) {
  if (!canEdit()) return;
  commit(() => {
    const it = item(id);
    const list = new Set(it.stickers || []);
    list.has(sticker) ? list.delete(sticker) : list.add(sticker);
    it.stickers = [...list];
  });
}

export function stickerPicker(anchor, id) {
  const it = item(id);
  const has = new Set(it?.stickers || []);
  const close = popover(anchor, h('div.sticker-pick', {},
    h('div.menu-title', {}, '贴纸'),
    h('div.sticker-grid', {}, STICKERS.map((s) => h(`button.sticker.s-${s.id}${has.has(s.id) ? '.on' : ''}`, {
      type: 'button', tip: `${s.tip}。${has.has(s.id) ? '再点一下撕掉' : '点一下贴上'}`,
      onclick: () => { toggleSticker(id, s.id); close(); },
    }, s.name))),
    S.stickerFilter ? null : h('p.muted.small', {}, '贴好后，点卡片上的贴纸可以只看贴了同样贴纸的卡片。')));
}

export function setFilter(stickerId) {
  S.stickerFilter = S.stickerFilter === stickerId ? null : stickerId;
  emit('sel');
  if (S.stickerFilter) toast(`只看贴了「${STICKER_BY_ID[stickerId].name}」的卡片，再点一次贴纸取消`);
}

export function paperPanel(anchor) {
  // 面板重绘时按钮会被替换，所以先记下位置
  if (anchor?.getBoundingClientRect) { const r = anchor.getBoundingClientRect(); anchor = { x: r.left, y: r.top }; }
  const st = settings();
  const set = (k, v) => {
    if (!canEdit()) { toast('审阅者不能修改画板外观。'); return; }
    commit((d) => { d.settings = { ...settings(), [k]: v }; });
    applySettings();
    paperPanel(anchor);
  };
  popover(anchor, h('div.paper-panel', {},
    h('div.menu-title', {}, '纸张'),
    h('div.paper-grid', {}, PAPERS.map((p) => h(`button.paper-swatch.pp-${p.id}${st.paper === p.id ? '.on' : ''}`, { type: 'button', tip: p.tip, 'aria-pressed': st.paper === p.id ? 'true' : 'false', onclick: () => set('paper', p.id) }, h('span.paper-sample'), p.name))),
    h('div.menu-title', {}, '主题色'),
    h('div.accent-row', {}, ACCENTS.map((a) => h(`button.accent-swatch.ac-${a.id}${st.accent === a.id ? '.on' : ''}`, { type: 'button', tip: a.tip, 'aria-label': a.name, 'aria-pressed': st.accent === a.id ? 'true' : 'false', onclick: () => set('accent', a.id) }))),
    h('p.muted.small', {}, '纸张和主题色属于这张画板，发布后团队成员看到的一样。')));
}

export function toggleTape(id) {
  if (!canEdit()) return;
  commit(() => {
    const it = item(id);
    if (it.tape) delete it.tape;
    else it.tape = TAPES[Math.floor(Math.random() * TAPES.length)].id;
  });
}
