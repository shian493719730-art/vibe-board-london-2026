import { createClient } from '@supabase/supabase-js';
import { ls } from './store.js';

export const BUCKET = 'relay-attachments';
let sb = null;

export function initSupabase(url, key) {
  if (!url || !key) return null;
  sb = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } });
  return sb;
}
export const client = () => sb;

function fail(error, fallback) {
  if (!error) return;
  const msg = error.message || fallback;
  const e = new Error(/42501|row-level security|permission/i.test(`${error.code} ${msg}`) ? `没有权限：${msg}` : msg);
  e.code = error.code;
  throw e;
}

// ---------- 登录 ----------
export async function currentUser() {
  const { data } = await sb.auth.getSession();
  return data.session?.user || null;
}
export async function signIn(email, password) {
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  fail(error);
  return data.user;
}
export async function signUp(email, password, displayName) {
  const { data, error } = await sb.auth.signUp({ email, password, options: { data: { display_name: displayName || email.split('@')[0] } } });
  fail(error);
  return { user: data.user, needsConfirm: !data.session };
}
export async function sendEmailCode(email) {
  const {error}=await sb.auth.signInWithOtp({email,options:{emailRedirectTo:location.origin+'/workspace/'}});
  fail(error);
}
export async function verifyEmailCode(email,token) {
  const {data,error}=await sb.auth.verifyOtp({email,token,type:'email'});fail(error);return data.user;
}
export async function signOut() { await sb.auth.signOut(); }
export function onAuth(fn) { return sb.auth.onAuthStateChange((_e, session) => fn(session?.user || null)); }

// ---------- 云端存储（与本机存储接口一致） ----------
export function cloudRepo(user) {
  const draftKey = (id) => `relay:draft:${user.id}:${id}`;
  const nameCache = new Map();
  async function names(ids) {
    const need = [...new Set(ids)].filter((id) => id && !nameCache.has(id));
    if (need.length) {
      const { data } = await sb.from('profiles').select('id, display_name, email').in('id', need);
      for (const p of data || []) nameCache.set(p.id, p.display_name || p.email);
    }
    return (id) => (id === user.id ? '我' : nameCache.get(id) || '已离开的成员');
  }

  return {
    kind: 'cloud',
    user,
    nameOf: (id) => (id === user.id ? '我' : nameCache.get(id) || '成员'),
    async listBoards() {
      const { data, error } = await sb.rpc('my_boards');
      fail(error);
      return data;
    },
    async createBoard(name, doc) {
      const { data, error } = await sb.rpc('create_board', { p_name: name, p_doc: doc });
      fail(error);
      return { ...data, role: 'owner' };
    },
    async loadBoard(id) {
      const { data, error } = await sb.from('boards').select('*').eq('id', id).maybeSingle();
      fail(error);
      if (!data) { const e = new Error('无法打开这个画板：你不是成员，或访问已被撤回。'); e.code = 'no_access'; throw e; }
      const { data: m } = await sb.from('board_members').select('role').eq('board_id', id).eq('user_id', user.id).maybeSingle();
      await names([data.updated_by]);
      return { ...data, role: m?.role || 'reviewer', draft: ls.get(draftKey(id)) };
    },
    async remoteVersion(id) {
      const { data, error } = await sb.from('boards').select('version, updated_by, updated_at, doc').eq('id', id).maybeSingle();
      fail(error);
      if (data) await names([data.updated_by]);
      return data;
    },
    // 云端模式下，本机编辑先存为草稿，发布时才写入云端
    saveLocal(id, doc, board) {
      if (!id || !board) return;
      ls.set(draftKey(id), { baseVersion: board.version, baseDoc: board.baseDoc, doc, savedAt: new Date().toISOString() });
    },
    clearDraft(id) { ls.del(draftKey(id)); },
    async publish(id, expected, doc, note) {
      const { data, error } = await sb.rpc('publish_board', { p_board: id, p_expected: expected, p_doc: doc, p_note: note || null });
      fail(error);
      if (data?.updated_by) await names([data.updated_by]);
      return data;
    },
    async renameBoard(id, name) { fail((await sb.rpc('rename_board', { p_board: id, p_name: name })).error); },
    async deleteBoard(id) { fail((await sb.from('boards').delete().eq('id', id)).error); ls.del(draftKey(id)); },

    async listDiscussions(boardId) {
      const { data, error } = await sb.from('discussions').select('*').eq('board_id', boardId).order('created_at');
      fail(error);
      const nm = await names(data.map((d) => d.author_id));
      return data.map((d) => ({ ...d, author_name: nm(d.author_id) }));
    },
    async postDiscussion(boardId, d) {
      const { data, error } = await sb.from('discussions')
        .insert({ board_id: boardId, project_item: d.project_item || null, kind: d.kind, body: d.body, author_id: user.id })
        .select().single();
      fail(error);
      return { ...data, author_name: '我' };
    },
    async listHandoffs(boardId) {
      const { data, error } = await sb.from('handoffs').select('*').eq('board_id', boardId).order('created_at');
      fail(error);
      const nm = await names(data.map((d) => d.created_by));
      return data.map((d) => ({ ...d, created_by_name: nm(d.created_by) }));
    },
    async addHandoff(boardId, h) {
      const { data, error } = await sb.from('handoffs').insert({ board_id: boardId, created_by: user.id, ...h }).select().single();
      fail(error);
      return { ...data, created_by_name: '我' };
    },
    async uploadFile(boardId, file) {
      // Storage 路径只用 ASCII（中文文件名会被拒绝），原文件名保存在附件记录里
      const ext = (/\.[A-Za-z0-9]{1,8}$/.exec(file.name) || [''])[0].toLowerCase();
      const path = `${boardId}/${crypto.randomUUID()}${ext}`;
      const { error } = await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type || 'application/octet-stream', cacheControl: '0' });
      fail(error);
      return { id: crypto.randomUUID(), name: file.name, size: file.size, mime: file.type, path };
    },
    async fileUrl(_boardId, att) {
      if (!att.path) return null;
      const { data, error } = await sb.storage.from(BUCKET).download(att.path, { cacheNonce: crypto.randomUUID() });
      fail(error);
      const url=URL.createObjectURL(data);setTimeout(()=>URL.revokeObjectURL(url),300000);return url;
    },

    // ---------- 团队 ----------
    async members(boardId) {
      const { data, error } = await sb.rpc('list_board_members', { p_board: boardId });
      fail(error);
      const extra=await sb.from('board_members').select('user_id,mentor_id,assignment,added_by').eq('board_id',boardId);fail(extra.error);for(const m of data)Object.assign(m,extra.data.find(x=>x.user_id===m.user_id));
      for (const m of data) nameCache.set(m.user_id, m.display_name || m.email);
      return data;
    },
    async invites(boardId) {
      const { data, error } = await sb.from('board_invites').select('id, role, created_at, expires_at, used_at, revoked_at, used_by')
        .eq('board_id', boardId).order('created_at', { ascending: false });
      fail(error);
      return data;
    },
    async createInvite(boardId, role,mentor,assignment='') {
      const { data, error } = await sb.rpc(mentor?'create_mentored_invite':'create_invite', { p_board: boardId, p_role: role,...(mentor?{p_mentor:mentor,p_assignment:assignment}:{}) });
      fail(error);
      return data[0];
    },
    async revokeInvite(id) { fail((await sb.rpc('revoke_invite', { p_invite: id })).error); },
    async acceptInvite(token) {
      const { data, error } = await sb.rpc('accept_invite', { p_token: token });
      fail(error);
      return data;
    },
    async setRole(boardId, userId, role) { fail((await sb.rpc('set_member_role', { p_board: boardId, p_user: userId, p_role: role })).error); },
    async revokeMember(boardId, userId) { fail((await sb.rpc('revoke_member', { p_board: boardId, p_user: userId })).error); },
    async revokeAll(boardId) {
      const { data, error } = await sb.rpc('revoke_all_access', { p_board: boardId });
      fail(error);
      return data;
    },
    async versionDoc(boardId, version) {
      const { data, error } = await sb.from('board_versions').select('doc').eq('board_id', boardId).eq('version', version).maybeSingle();
      fail(error);
      return data?.doc || null;
    },
    snapshot() { /* 云端的版本来自每次发布 */ },
    async versions(boardId) {
      const { data, error } = await sb.from('board_versions').select('version, published_by, note, created_at')
        .eq('board_id', boardId).order('version', { ascending: false }).limit(60);
      fail(error);
      const nm = await names(data.map((v) => v.published_by));
      return data.map((v) => ({ ...v, by: nm(v.published_by) }));
    },

    // ---------- 实时 ----------
    subscribe(boardId, h) {
      const ch = sb.channel(`relay-board-${boardId}`, { config: { postgres_changes_options: { wait: true } } })
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'boards', filter: `id=eq.${boardId}` }, async (p) => {
          const nm = await names([p.new.updated_by]);
          h.onBoard?.({ version: p.new.version, updated_by: p.new.updated_by, by: nm(p.new.updated_by), at: p.new.updated_at });
        })
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'discussions', filter: `board_id=eq.${boardId}` }, async (p) => {
          const nm = await names([p.new.author_id]);
          h.onDiscussion?.({ ...p.new, author_name: nm(p.new.author_id) });
        })
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'handoffs', filter: `board_id=eq.${boardId}` }, async (p) => {
          const nm = await names([p.new.created_by]);
          h.onHandoff?.({ ...p.new, created_by_name: nm(p.new.created_by) });
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'board_members' }, () => h.onMembers?.())
        .subscribe((status) => h.onStatus?.(status));
      return () => sb.removeChannel(ch);
    },
  };
}
