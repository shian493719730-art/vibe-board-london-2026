import { uid } from './ui.js';

export const EMPTY_DOC = () => ({ schema: 1, items: [], links: [] });

export const S = {
  demo: typeof window !== 'undefined' && !!window.__RELAY_DEMO__,
  repo: null, // 当前存储：本机或云端
  user: null,
  config: {},
  boards: [],
  board: null, // {id, name, role, version, baseDoc, remote}
  doc: EMPTY_DOC(),
  dirty: false,
  past: [],
  future: [],
  view: 'board',
  drawer: null, // 'discuss' | 'team' | 'hub' | 'inspect'
  tool: 'select',
  sel: new Set(),
  selLink: null,
  vp: { x: 80, y: 60, k: 1 },
  discussions: [],
  handoffs: [],
  members: [],
  questions: [], notifications: [], onboarding: [],
  pullNotice: null,
  conflict: null,
  running: new Map(), // projectId -> {roleId, instruction}
  hubScope: [], // 统筹 AI 当前关注的项目（框选得到），空数组表示全部项目
  hubBusy: false,
  relay: { paired: false, token: null },
};

const listeners = new Set();
export function on(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function emit(reason = 'doc') { for (const fn of listeners) fn(reason); }

export const canEdit = () => !S.previewing && !S.displayMode && (!S.board || S.board.role === 'owner' || S.board.role === 'editor');
export const isOwner = () => !S.board || S.board.role === 'owner';

// ---------- 文档修改与历史 ----------
let gesture = null;
// 回看历史版本时，画布显示的是旧版本；这期间到达的改动（例如 AI 结果）写进真正的画板
const live = () => (S.previewing ? S.previewSaved : S.doc);
export function commit(fn, { history = true } = {}) {
  const target = live();
  const before = JSON.stringify(target);
  fn(target);
  const after = JSON.stringify(target);
  if (before === after) return false;
  if (history) pushHistory(before);
  S.dirty = true;
  persist();
  emit('doc');
  return true;
}
function pushHistory(snapshot) {
  S.past.push(snapshot);
  if (S.past.length > 120) S.past.shift();
  S.future = [];
}
export function beginGesture() { gesture = JSON.stringify(S.doc); }
export function endGesture() {
  if (gesture === null) return;
  const before = gesture;
  gesture = null;
  if (before !== JSON.stringify(S.doc)) { pushHistory(before); S.dirty = true; persist(); emit('doc'); }
}
// 把编辑前的快照记入历史（用于笔记这类边输入边保存的编辑）
export function commitFrom(before) {
  if (before === JSON.stringify(S.doc)) return;
  pushHistory(before);
  S.dirty = true;
  persist();
  emit('doc');
}
export function touch() { S.dirty = true; persist(); }

export function undo() {
  if (!S.past.length) return;
  S.future.push(JSON.stringify(S.doc));
  S.doc = JSON.parse(S.past.pop());
  S.dirty = true; pruneSel(); persist(); emit('doc');
}
export function redo() {
  if (!S.future.length) return;
  S.past.push(JSON.stringify(S.doc));
  S.doc = JSON.parse(S.future.pop());
  S.dirty = true; pruneSel(); persist(); emit('doc');
}
function pruneSel() {
  for (const id of [...S.sel]) if (!item(id)) S.sel.delete(id);
  if (S.selLink && !S.doc.links.find((l) => l.id === S.selLink)) S.selLink = null;
}

export function resetDoc(doc, { keepHistory = false } = {}) {
  S.doc = doc || EMPTY_DOC();
  S.doc.items ||= []; S.doc.links ||= [];
  if (!keepHistory) { S.past = []; S.future = []; }
  pruneSel();
}

// ---------- 查询 ----------
export const item = (id) => S.doc.items.find((i) => i.id === id);
export const projects = () => S.doc.items.filter((i) => i.type === 'project');
export const linksFrom = (id) => S.doc.links.filter((l) => l.from === id);
export const linksTo = (id) => S.doc.links.filter((l) => l.to === id);
export const handoffsTo = (id) => S.handoffs.filter((h) => h.to_item === id);
export const handoffsFrom = (id) => S.handoffs.filter((h) => h.from_item === id);
export const handoffsOnLink = (lid) => S.handoffs.filter((h) => h.link_id === lid);

// ---------- 结构操作 ----------
export function newProject(p = {}) {
  return {
    id: uid('p_'), type: 'project', x: 0, y: 0, w: 268, h: 150,
    title: '新项目', stage: 'req', ownerRole: 'analyst', status: 'idle',
    brief: '', members: [{ id: uid('m_'), kind: 'ai', role: 'analyst', name: '业务分析' }],
    outputs: [], conversation: [], attachments: [], ...p,
  };
}
export function newNote(p = {}) { return { id: uid('n_'), type: 'note', x: 0, y: 0, w: 200, h: 120, text: '', ...p }; }
export function newFileCard(p = {}) { return { id: uid('f_'), type: 'file', x: 0, y: 0, w: 210, h: 64, ...p }; }

export function addLink(from, to, label = '') {
  if (from === to) return null;
  if (S.doc.links.find((l) => l.from === from && l.to === to)) return null;
  const l = { id: uid('l_'), from, to, label };
  S.doc.links.push(l);
  return l;
}

export function removeSelected() {
  const ids = new Set(S.sel);
  if (!ids.size && !S.selLink) return;
  commit((d) => {
    d.items = d.items.filter((i) => !ids.has(i.id));
    d.links = d.links.filter((l) => !ids.has(l.from) && !ids.has(l.to) && l.id !== S.selLink);
  });
  S.sel.clear(); S.selLink = null; emit('sel');
}

// ---------- 持久化 ----------
let saveTimer;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => S.repo?.saveLocal?.(S.board?.id, live(), S.board), 250);
}
export function persistNow() { clearTimeout(saveTimer); S.repo?.saveLocal?.(S.board?.id, live(), S.board); }

export const ls = {
  get(k, fallback = null) { try { const v = localStorage.getItem(k); return v === null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch { /* 忽略 */ } },
};

// ---------- 本机存储（未登录或演示时使用） ----------
export function localRepo() {
  const KEY = 'relay:local:boards';
  const now = () => new Date().toISOString();
  return {
    kind: 'local',
    async listBoards() { return ls.get(KEY, []); },
    async createBoard(name, doc) {
      const b = { id: uid('b_'), name, version: 1, role: 'owner', updated_at: now() };
      ls.set(KEY, [b, ...ls.get(KEY, [])]);
      ls.set(`relay:local:board:${b.id}`, doc || EMPTY_DOC());
      this.snapshot(b.id, doc || EMPTY_DOC(), '创建画板');
      return { ...b, doc: doc || EMPTY_DOC() };
    },
    async loadBoard(id) {
      const meta = ls.get(KEY, []).find((b) => b.id === id);
      if (!meta) throw new Error('本机没有这个画板');
      return { ...meta, doc: ls.get(`relay:local:board:${id}`, EMPTY_DOC()) };
    },
    saveLocal(id, doc) {
      if (!id) return;
      if (!ls.set(`relay:local:board:${id}`, doc)) return;
      const vers = ls.get(`relay:local:ver:${id}`, []);
      if (!vers.length || Date.now() - Date.parse(vers[vers.length - 1].at) > 5 * 60000) this.snapshot(id, doc, '自动保存');
      ls.set(KEY, ls.get(KEY, []).map((b) => (b.id === id ? { ...b, updated_at: now() } : b)));
    },
    // 本机模式的版本快照：自动保存每 5 分钟一个，确认成果、交接等关键动作时也存一个，最多 40 个
    snapshot(id, doc, note = '') {
      if (!id) return;
      const k = `relay:local:ver:${id}`;
      const list = ls.get(k, []);
      const last = list[list.length - 1];
      if (last && JSON.stringify(last.doc) === JSON.stringify(doc)) return;
      list.push({ version: (last?.version || 0) + 1, at: now(), note, by: '我（本机）', doc: JSON.parse(JSON.stringify(doc)) });
      while (list.length > 40) list.shift();
      while (!ls.set(k, list) && list.length > 1) list.shift();
    },
    async versions(id) { return ls.get(`relay:local:ver:${id}`, []).map(({ doc, ...v }) => ({ ...v, created_at: v.at })); },
    async versionDoc(id, v) { return ls.get(`relay:local:ver:${id}`, []).find((x) => x.version === v)?.doc || null; },
    async renameBoard(id, name) { ls.set(KEY, ls.get(KEY, []).map((b) => (b.id === id ? { ...b, name } : b))); },
    async deleteBoard(id) {
      ls.set(KEY, ls.get(KEY, []).filter((b) => b.id !== id));
      for (const k of ['board', 'disc', 'hand', 'ver']) ls.del(`relay:local:${k}:${id}`);
    },
    async listDiscussions(boardId) { return ls.get(`relay:local:disc:${boardId}`, []); },
    async postDiscussion(boardId, d) {
      const rec = { id: uid('d_'), board_id: boardId, author_name: '我（本机）', author_id: 'local', created_at: now(), ...d };
      ls.set(`relay:local:disc:${boardId}`, [...ls.get(`relay:local:disc:${boardId}`, []), rec]);
      return rec;
    },
    async listHandoffs(boardId) { return ls.get(`relay:local:hand:${boardId}`, []); },
    async addHandoff(boardId, h) {
      const rec = { id: uid('h_'), board_id: boardId, created_by_name: '我（本机）', created_at: now(), ...h };
      ls.set(`relay:local:hand:${boardId}`, [...ls.get(`relay:local:hand:${boardId}`, []), rec]);
      return rec;
    },
    async uploadFile(boardId, file) {
      if (file.size > 1.5 * 1048576) throw new Error('本机模式只能存放 1.5 MB 以内的附件，登录团队空间后可上传更大的文件。');
      const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
      const key = uid('file_');
      if (!ls.set(`relay:local:file:${key}`, data)) throw new Error('浏览器本机空间不足，附件没有保存。');
      return { id: uid('a_'), name: file.name, size: file.size, mime: file.type, localKey: key };
    },
    async fileUrl(_boardId, att) { return att.localKey ? ls.get(`relay:local:file:${att.localKey}`) : null; },
    subscribe() { return () => {}; },
  };
}
