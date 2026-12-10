// 借鉴在线文档的版本历史：拖动滑块回看画板的每个版本，和现在不同的卡片会高亮。
// 云端用发布记录；本机模式用自动保存的版本快照。
import { h, clear, toast, fmtTime } from './ui.js';
import { diffDocs } from '../../shared/logic.js';
import { S, emit, commit } from './store.js';

let bar = null;
let list = [];
const clone = (x) => JSON.parse(JSON.stringify(x));
const realEdit = () => !S.board || S.board.role === 'owner' || S.board.role === 'editor';

export async function openHistory(host) {
  if (S.previewing) return;
  try {
    list = (await S.repo.versions(S.board.id)).slice().sort((a, b) => a.version - b.version);
  } catch (e) { toast(`读不到版本记录：${e.message}`, 'error'); return; }
  if (!list.length) { toast(S.repo.kind === 'cloud' ? '还没有发布过版本。' : '还没有保存过版本，画板有改动后会自动保存。'); return; }
  S.previewSaved = S.doc;
  S.previewing = true;
  bar = h('div.history-bar', { role: 'region', 'aria-label': '回看历史版本' });
  host.append(bar);
  await show(list[list.length - 1].version);
}

async function show(v) {
  const meta = list.find((x) => x.version === v);
  let doc;
  try { doc = await S.repo.versionDoc(S.board.id, v); } catch (e) { toast(e.message, 'error'); return; }
  if (!doc) { toast('这个版本的内容读不到了。'); return; }
  S.previewVersion = v;
  S.doc = clone(doc);
  S.doc.items ||= []; S.doc.links ||= [];
  const d = diffDocs(S.doc, S.previewSaved);
  const changed = d.added.length + d.removed.length + d.changed.length;
  const range = h('input.history-range', {
    type: 'range', min: 0, max: list.length - 1, step: 1, value: String(list.findIndex((x) => x.version === v)),
    'aria-label': '选择版本', tip: '左右拖动，按时间回看每个版本',
    oninput: (e) => show(list[Number(e.target.value)].version),
  });
  clear(bar,
    h('div.history-info', {},
      h('strong', {}, `v${v}`),
      h('span', {}, `${meta.by || ''}　${fmtTime(meta.created_at || meta.at)}`),
      meta.note ? h('span.muted', {}, meta.note) : null,
      h('span.history-diff', { tip: '这个版本和现在的画板相比：现在多了、少了、改了几张卡片。和现在不同的卡片在画布上高亮' },
        changed ? `与现在相比：现在多 ${d.added.length}、少 ${d.removed.length}、改了 ${d.changed.length}` : '和现在一样')),
    range,
    h('div.history-actions', {},
      h('button.btn.sm', { type: 'button', tip: '退出回看，回到现在的画板', onclick: closeHistory }, '退出回看'),
      realEdit() ? h('button.btn.primary.sm', { type: 'button', tip: '把这个版本的内容放回画板（可以撤销）。云端画板还需要再发布一次', onclick: restore }, '用这个版本继续') : null));
  emit('doc');
}

export function closeHistory() {
  if (!S.previewing) return;
  S.doc = S.previewSaved;
  S.previewing = false;
  S.previewSaved = null;
  bar?.remove();
  bar = null;
  emit('doc');
}

function restore() {
  const v = S.previewVersion;
  const doc = clone(S.doc);
  closeHistory();
  commit((d) => { d.items = doc.items; d.links = doc.links; if (doc.settings) d.settings = doc.settings; });
  toast(`已把 v${v} 的内容放回画板。${S.repo.kind === 'cloud' ? '检查后发布即可。' : '可以用撤销退回。'}`, 'ok', 6000);
}
