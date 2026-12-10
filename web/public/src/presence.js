// 借鉴 Figma：同一张画板上的成员能看到彼此的光标，点头像可以跟随对方的视野。
// 只在登录团队空间时启用；光标位置用 Realtime 广播，不写数据库。
import { S, emit } from './store.js';

const COLORS = ['#d9480f', '#2b8a3e', '#7048e8', '#c2255c', '#0b7285', '#e67700', '#364fc7'];
export const colorFor = (id = '') => COLORS[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];

export const peers = new Map(); // id -> {id, name, color, x, y, seen, vp}
let channel = null;
let me = null;
let lastCursor = 0;
let lastView = 0;

function throttle(last, ms) { return Date.now() - last > ms; }

export function handlers() {
  return {
    sync(state) {
      const ids = new Set();
      for (const metas of Object.values(state)) {
        const m = metas[0];
        if (!m || m.id === me?.id) continue;
        ids.add(m.id);
        const p = peers.get(m.id) || {};
        peers.set(m.id, { ...p, id: m.id, name: m.name, color: colorFor(m.id) });
      }
      for (const id of [...peers.keys()]) if (!ids.has(id)) peers.delete(id);
      if (S.follow && !peers.has(S.follow)) S.follow = null;
      emit('presence');
    },
    cursor(p) {
      const old = peers.get(p.id) || { id: p.id, name: p.name, color: colorFor(p.id) };
      peers.set(p.id, { ...old, x: p.x, y: p.y, seen: Date.now() });
      emit('cursors');
    },
    view(p) {
      const old = peers.get(p.id);
      if (old) old.vp = p.vp;
      if (S.follow === p.id) { S.vp = { ...p.vp }; emit('follow'); }
    },
  };
}

export function joinPresence(client, boardId, user) {
  leavePresence();
  if (!client || !user) return;
  me = { id: user.id, name: (user.user_metadata?.display_name || user.email || '成员').split('@')[0] };
  const hd = handlers();
  channel = client.channel(`relay-presence-${boardId}`, { config: { private: true, presence: { key: user.id }, broadcast: { self: false } } })
    .on('presence', { event: 'sync' }, () => hd.sync(channel.presenceState()))
    .on('broadcast', { event: 'cursor' }, ({ payload }) => hd.cursor(payload))
    .on('broadcast', { event: 'view' }, ({ payload }) => hd.view(payload))
    .subscribe(async (st) => { if (st === 'SUBSCRIBED') await channel.track({ id: me.id, name: me.name, at: Date.now() }); });
  if (new URLSearchParams(location.search).has('relaytest')) window.__relayPresence = hd;
}

export function leavePresence() {
  if (channel) { channel.unsubscribe(); channel = null; }
  peers.clear();
  S.follow = null;
}

export function sendCursor(x, y) {
  if (!channel || !throttle(lastCursor, 60)) return;
  lastCursor = Date.now();
  channel.send({ type: 'broadcast', event: 'cursor', payload: { id: me.id, name: me.name, x: Math.round(x), y: Math.round(y) } });
}

export function sendView(vp) {
  if (!channel || !throttle(lastView, 150)) return;
  lastView = Date.now();
  channel.send({ type: 'broadcast', event: 'view', payload: { id: me.id, vp: { x: Math.round(vp.x), y: Math.round(vp.y), k: vp.k } } });
}

// 测试与演示用：在没有 Supabase 的环境里注入一位虚拟成员
export function installTestHook() {
  if (!new URLSearchParams(location.search).has('relaytest')) return;
  window.__relayPresence = handlers();
}
