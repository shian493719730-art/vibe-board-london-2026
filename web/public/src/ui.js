// 轻量 DOM 工具与图标。没有框架，所有界面都由 h() 构造。
// 文字在这里统一经过 t()：中文界面原样显示，英文界面查表翻译。
import { t, fmtDate } from './i18n.js';

export function h(tag, attrs = {}, ...kids) {
  const [name, ...classes] = tag.split('.');
  const el = name === 'svg' || name === 'path' ? document.createElementNS('http://www.w3.org/2000/svg', name) : document.createElement(name || 'div');
  if (classes.length) el.setAttribute('class', classes.join(' '));
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.setAttribute('class', [el.getAttribute('class'), v].filter(Boolean).join(' '));
    else if (k === 'style' && typeof v === 'object') { for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv; } }
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'tip' || k === 'title') el.setAttribute('data-tip', t(v)); // 统一用自绘悬停说明，不用浏览器原生 title
    else if (k === 'placeholder' || k === 'aria-label' || k === 'label') el.setAttribute(k, t(v));
    else if (k === 'value') { el.value = v; el._init = v; }
    else if (k === 'checked') el[k] = v;
    else if (k in el && typeof v !== 'string' && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, kids);
  return el;
}

function append(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k === null || k === undefined || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(el.hasAttribute('data-user-content')?String(k):t(String(k))));
  }
}

export function clear(el, ...kids) {
  el.replaceChildren();
  append(el, kids);
  return el;
}

// ---------- 图标（24 网格，描边） ----------
const P = {
  bell:'M18 8a6 6 0 00-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4',
  select: 'M5 3l13 8-6 1.5L9 19z',
  hand: 'M8 12V5.5a1.5 1.5 0 013 0V11m0-6.5a1.5 1.5 0 013 0V11m0-4.5a1.5 1.5 0 013 0V14a6 6 0 01-6 6h-1a6 6 0 01-5-2.7L4 14.5a1.5 1.5 0 012.4-1.8L8 14',
  project: 'M4 6a2 2 0 012-2h12a2 2 0 012 2v12a2 2 0 01-2 2H6a2 2 0 01-2-2zM4 9h16M8 13h5M8 16h8',
  note: 'M5 4h10l4 4v12H5zM15 4v4h4M8 12h8M8 16h5',
  link: 'M4 17c5 0 6-10 11-10h5M17 4l3 3-3 3',
  attach: 'M20 11.5l-7.8 7.8a5 5 0 01-7.1-7.1L13 4.4a3.4 3.4 0 014.8 4.8l-7.8 7.8a1.7 1.7 0 01-2.4-2.4l7.1-7.1',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3',
  redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3',
  minus: 'M5 12h14', plus: 'M12 5v14M5 12h14',
  fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  close: 'M6 6l12 12M18 6L6 18',
  chat: 'M4 5h16v11H9l-5 4z',
  team: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM3 20a6 6 0 0112 0M16 4.5a3.5 3.5 0 010 6.5M18 14a6 6 0 013 6',
  hub: 'M12 9a3 3 0 100 6 3 3 0 000-6zM12 3v6M12 15v6M3 12h6M15 12h6',
  upload: 'M12 16V4M7 9l5-5 5 5M4 20h16',
  check: 'M5 12.5l4.5 4.5L19 7',
  retry: 'M4 12a8 8 0 0114-5.3L20 9M20 4v5h-5M20 12a8 8 0 01-14 5.3L4 15M4 20v-5h5',
  trash: 'M5 7h14M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  baton: 'M5 19L19 5M15 5h4v4',
  sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  moon: 'M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z',
  // AI 岗位
  analyst: 'M10.5 17a6.5 6.5 0 100-13 6.5 6.5 0 000 13zM15.5 15.5L20 20M7.5 9h6M7.5 12h4',
  planner: 'M5 21V4M5 4h11l-2 4 2 4H5',
  maker: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  coordinator: 'M17 3l3 3-3 3M20 6H8a4 4 0 00-4 4M7 21l-3-3 3-3M4 18h12a4 4 0 004-4',
  reviewer: 'M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6zM8.5 12l2.5 2.5 4.5-5',
  archivist: 'M3 5h18v4H3zM5 9v10h14V9M10 13h4',
  orchestrator: 'M12 3a2 2 0 100 4 2 2 0 000-4zM5 17a2 2 0 100 4 2 2 0 000-4zM19 17a2 2 0 100 4 2 2 0 000-4zM12 7v5M12 12l-6 5M12 12l6 5',
  // 真人岗位
  pm: 'M12 3a9 9 0 100 18 9 9 0 000-18zM15.5 8.5l-2 5-5 2 2-5z',
  engineer: 'M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14',
  designer: 'M12 3l5 9-5 9-5-9zM12 12v.01M7 12h10',
  ops: 'M4 10v4h3l6 4V6L7 10zM17 9a4 4 0 010 6',
  approver: 'M7 3h10v6l-3 3v3h3v3H7v-3h3v-3L7 9zM5 21h14',
  person: 'M12 11a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',
  file: 'M6 3h8l4 4v14H6zM14 3v4h4',
  spark: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6',
  key: 'M14 7a4 4 0 11-3.6 5.8L4 19v2h3v-2h2v-2h2l1.4-1.4A4 4 0 0114 7zM15 9.5h.01',
  db: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  plug: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 01-12 0zM12 17v4',
  book: 'M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 19V5M8 7h7',
  wand: 'M4 20L15 9M14 4l1 2 2 1-2 1-1 2-1-2-2-1 2-1zM19 11l.7 1.3L21 13l-1.3.7L19 15l-.7-1.3L17 13l1.3-.7z',
  import: 'M12 3v12M7 10l5 5 5-5M5 21h14',
  frame: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M9 12h6M12 9v6',
  send: 'M4 12l16-8-6 16-2.5-6.5z',
  brand: 'M3 19c2.5-3 4.5 1 7-2M14 4l6 6-8 8H6v-6z',
  globe: 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9M12 3C9.5 5.5 8.5 8.5 8.5 12s1 6.5 3.5 9',
  help: 'M12 3a9 9 0 100 18 9 9 0 000-18zM9.5 9.5a2.5 2.5 0 114 2c-1 .6-1.5 1.2-1.5 2.5M12 17h.01',
  monitor: 'M3 4h18v13H3zM8 21h8M12 17v4',
  cpu: 'M7 7h10v10H7zM10 10h4v4h-4zM9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4',
  pen: 'M4 20l4-1 11-11-3-3L5 16zM14 6l3 3',
  eraser: 'M8 20h11M5 15l9-9 5 5-9 9H8z',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z',
  eyeOff: 'M3 3l18 18M10.6 6.1A10 10 0 0112 6c6.5 0 10 6 10 6a17 17 0 01-3.2 4M6.5 6.6C3.7 8.3 2 12 2 12s3.5 7 10 7a9.6 9.6 0 004.5-1.1',
  paper: 'M6 3h12v18H6zM9 7h6M9 11h6M9 15h4',
  history: 'M3 12a9 9 0 103-6.7L3 8M3 3v5h5M12 7v5l3 3',
  play: 'M7 5l12 7-12 7z',
  sticker: 'M5 4h14v9l-6 6H5zM13 19v-6h6',
  calendar: 'M4 6h16v14H4zM4 10h16M9 3v5M15 3v5',
  kanban: 'M4 4h4v16H4zM10 4h4v10h-4zM16 4h4v13h-4z',
  timeline: 'M4 6h10M8 12h12M4 18h8',
  command: 'M9 6a3 3 0 10-3 3h12a3 3 0 10-3-3v12a3 3 0 103-3H6a3 3 0 103 3z',
};

export function icon(name, size = 18) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.7');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', P[name] || P.person);
  svg.append(p);
  return svg;
}

// ---------- 悬停说明 ----------
// 任何带 data-tip 的元素：鼠标停留约 0.35 秒或用键盘聚焦时，显示一段说明。
let tipEl, tipTimer, tipFor = null;
export function initTooltips() {
  if (tipEl) return;
  tipEl = document.body.appendChild(h('div.tooltip', { role: 'tooltip', id: 'relay-tip', hidden: true }));
  const show = (target) => {
    const text = target?.getAttribute('data-tip');
    if (!text || !target.isConnected) return;
    tipFor = target;
    tipEl.textContent = text;
    tipEl.hidden = false;
    const r = target.getBoundingClientRect();
    const t = tipEl.getBoundingClientRect();
    let x = r.left + r.width / 2 - t.width / 2;
    let y = r.bottom + 8;
    if (y + t.height > window.innerHeight - 8) y = r.top - t.height - 8;
    // 左侧工具栏的说明放在右边，避免挡住按钮
    if (target.closest('.toolbar') && window.innerWidth > 860) { x = r.right + 10; y = r.top + r.height / 2 - t.height / 2; }
    x = Math.max(8, Math.min(x, window.innerWidth - t.width - 8));
    y = Math.max(8, y);
    tipEl.style.left = `${x}px`;
    tipEl.style.top = `${y}px`;
    target.setAttribute('aria-describedby', 'relay-tip');
  };
  const hide = () => {
    clearTimeout(tipTimer);
    tipEl.hidden = true;
    tipFor?.removeAttribute?.('aria-describedby');
    tipFor = null;
  };
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const t = e.target.closest?.('[data-tip]');
    if (t === tipFor) return;
    hide();
    if (t) tipTimer = setTimeout(() => show(t), 350);
  });
  document.addEventListener('pointerout', (e) => {
    const t = e.target.closest?.('[data-tip]');
    if (t && !t.contains(e.relatedTarget)) hide();
  });
  document.addEventListener('focusin', (e) => { const t = e.target.closest?.('[data-tip]'); hide(); if (t && t.matches(':focus-visible')) show(t); });
  document.addEventListener('focusout', hide);
  document.addEventListener('pointerdown', hide, true);
  document.addEventListener('wheel', hide, { passive: true });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
}

// 重绘一块区域时，保住用户正在输入但还没保存的内容和光标位置
export function keepFields(root, render) {
  const saved = new Map();
  let focus = null;
  root.querySelectorAll('[data-keep]').forEach((el) => {
    if ('value' in el && el.value !== (el._init ?? '')) saved.set(el.dataset.keep, el.value);
    if (el === document.activeElement) focus = { k: el.dataset.keep, s: el.selectionStart, e: el.selectionEnd };
  });
  render();
  for (const [k, v] of saved) { const el = root.querySelector(`[data-keep="${k}"]`); if (el) el.value = v; }
  if (focus) {
    const el = root.querySelector(`[data-keep="${focus.k}"]`);
    if (el) { el.focus({ preventScroll: true }); try { el.setSelectionRange(focus.s, focus.e); } catch { /* 下拉框等不支持 */ } }
  }
}

// ---------- 浮层（菜单、贴纸、纸张等小面板） ----------
let pop = null;
export function closePopover() { pop?.close(); }
export function popover(anchor, content, { className = '' } = {}) {
  closePopover();
  const r = anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y };
  const el = h(`div.popover${className ? `.${className}` : ''}`, { role: 'dialog' }, content);
  document.body.append(el);
  const w = el.offsetWidth, ht = el.offsetHeight;
  let x = Math.min(r.left, window.innerWidth - w - 8);
  let y = r.bottom + 6;
  if (y + ht > window.innerHeight - 8) y = Math.max(8, r.top - ht - 6);
  el.style.left = `${Math.max(8, x)}px`;
  el.style.top = `${y}px`;
  const outside = (e) => { if (!el.contains(e.target)) close(); };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  const close = () => { el.remove(); document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', onKey, true); if (pop?.el === el) pop = null; };
  setTimeout(() => { document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', onKey, true); });
  pop = { el, close };
  (el.querySelector('button.on, input') || el.querySelector('button'))?.focus({ preventScroll: true });
  return close;
}

// 菜单：items 为 {label, tip, onClick, danger, disabled, hint} 或 '-' 分隔线
export function menu(anchor, items, title) {
  const close = popover(anchor, h('div.menu-list', { role: 'menu' },
    title ? h('div.menu-title', {}, title) : null,
    items.filter(Boolean).map((it) => (it === '-' ? h('hr') : h(`button.menu-item${it.danger ? '.danger' : ''}`, {
      type: 'button', role: 'menuitem', tip: it.tip, disabled: it.disabled,
      onclick: () => { close(); it.onClick?.(); },
    }, h('span', {}, it.label), it.hint ? h('span.muted.small', {}, it.hint) : null)))), { className: 'menu-pop' });
  return close;
}

// ---------- 提示 ----------
let toastHost;
export function toast(msg, kind = 'info', ms = 3600) {
  if (!toastHost) toastHost = document.body.appendChild(h('div.toasts', { role: 'status', 'aria-live': 'polite' }));
  const t = h(`div.toast.${kind}`, {}, msg);
  toastHost.append(t);
  while (toastHost.children.length > 4) toastHost.firstElementChild.remove();
  setTimeout(() => t.classList.add('out'), ms);
  setTimeout(() => t.remove(), ms + 400);
}

// ---------- 弹窗 ----------
export function modal({ title, body, actions = [], wide = false, onClose, className = '' }) {
  const prev = document.activeElement;
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey); onClose?.(); prev?.focus?.(); };
  // 叠了多层弹窗时，Esc 只关最上面一层
  const onKey = (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    if (wrap !== [...document.querySelectorAll('.modal-wrap')].pop()) return;
    e.preventDefault();
    close();
  };
  const defaultTip = { 取消: '关闭窗口，不做任何改动', 稍后: '先关闭，之后还可以再处理', 稍后处理: '先关闭，本机编辑继续保留在这台设备上' };
  const foot = actions.length ? h('footer.modal-foot', {}, actions.map((a) => h(`button.btn${a.primary ? '.primary' : ''}${a.danger ? '.danger' : ''}`, {
    type: 'button', disabled: a.disabled, tip: a.tip || defaultTip[a.label] || null, onclick: async (e) => { if ((await a.onClick?.(e, close)) !== false && !a.keepOpen) close(); },
  }, a.label))) : null;
  const box = h(`div.modal${wide ? '.wide' : ''}`, { role: 'dialog', 'aria-modal': 'true', 'aria-label': title, class: className },
    h('header.modal-head', {}, h('h2', {}, title), h('button.icon-btn', { type: 'button', 'aria-label': '关闭', tip: '关闭（Esc）', onclick: close }, icon('close'))),
    h('div.modal-body', {}, body),
    foot);
  const wrap = h('div.modal-wrap', { onmousedown: (e) => { if (e.target === wrap) close(); } }, box);
  document.body.append(wrap);
  document.addEventListener('keydown', onKey);
  setTimeout(() => (box.querySelector('[autofocus], input, textarea, select, button.primary') || box).focus?.(), 30);
  return { close, box };
}

export function confirmDialog({ title, message, confirm = '确认', danger = false }) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    modal({
      title,
      body: typeof message === 'string' ? h('p', {}, message) : message,
      onClose: () => finish(false),
      actions: [
        { label: '取消', onClick: () => finish(false) },
        { label: confirm, primary: !danger, danger, tip: typeof message === 'string' ? message : `确认${confirm}`, onClick: () => finish(true) },
      ],
    });
  });
}

export function fmtTime(v) {
  if (!v) return '';
  return fmtDate(new Date(v));
}

export function uid(prefix = '') {
  const a = crypto.getRandomValues(new Uint8Array(6));
  return prefix + Array.from(a, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 9);
}

export function fmtBytes(n = 0) {
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1048576).toFixed(1)} MB`;
}
