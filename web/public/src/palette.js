// 命令面板：借鉴 Linear / Raycast 的 ⌘K。输入几个字就能跳转或执行操作。
import { h, clear } from './ui.js';
import { t } from './i18n.js';

let open = null;

export function openPalette(buildCommands) {
  if (open) { open.close(); return; }
  const all = buildCommands();
  let sel = 0;
  let shown = all;
  const input = h('input.palette-input', { placeholder: '输入要做的事，例如：交接、运行、看板、日记…', 'aria-label': '搜索命令', tip: '输入关键词筛选命令；↑↓ 选择，回车执行，Esc 关闭', autocomplete: 'off' });
  const list = h('ul.palette-list', { role: 'listbox' });
  const prev = document.activeElement;
  const close = () => { wrap.remove(); open = null; prev?.focus?.({ preventScroll: true }); };
  const run = (c) => { close(); c.run(); };
  const render = () => {
    const q = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    shown = all.filter((c) => !c.disabled && q.every((w) => `${t(c.label)} ${t(c.group)} ${c.label} ${t(c.keywords || '')} ${c.keywords || ''}`.toLowerCase().includes(w)));
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    let lastGroup = null;
    clear(list, shown.length ? shown.slice(0, 60).map((c, i) => {
      const head = c.group !== lastGroup ? h('li.palette-group', { role: 'presentation' }, (lastGroup = c.group)) : null;
      return [head, h(`li.palette-item${i === sel ? '.on' : ''}`, {
        role: 'option', 'aria-selected': i === sel ? 'true' : 'false', tip: c.tip,
        onmousemove: () => { if (sel !== i) { sel = i; render(); } },
        onclick: () => run(c),
      }, h('span', {}, c.label), c.hint ? h('span.palette-hint', {}, c.hint) : null)];
    }) : h('li.palette-empty', {}, '没有匹配的命令'));
    list.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  };
  input.addEventListener('input', () => { sel = 0; render(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(sel + 1, shown.length - 1); render(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(sel - 1, 0); render(); }
    else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (shown[sel]) run(shown[sel]); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
  });
  const wrap = h('div.palette-wrap', { onmousedown: (e) => { if (e.target === wrap) close(); } },
    h('div.palette', { role: 'dialog', 'aria-label': '命令面板' }, input, list,
      h('div.palette-foot', {}, '↑↓ 选择　回车 执行　Esc 关闭')));
  document.body.append(wrap);
  render();
  input.focus();
  open = { close };
}

export const paletteOpen = () => !!open;
