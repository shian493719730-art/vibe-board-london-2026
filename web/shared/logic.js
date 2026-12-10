// 纯函数：能力库匹配、外部会话解析、画板三方合并。服务端、网页和测试共用。

// ---------- 能力库匹配 ----------
export function tokens(text = '') {
  const t = String(text).toLowerCase();
  const out = new Set();
  for (const w of t.match(/[a-z0-9][a-z0-9-]{1,}/g) || []) {
    out.add(w);
    for (const part of w.split('-')) if (part.length > 1) out.add(part);
  }
  for (const run of t.match(/[\u4e00-\u9fff]+/g) || []) {
    for (let i = 0; i < run.length - 1; i++) out.add(run.slice(i, i + 2));
  }
  return out;
}

export function scoreSkill(skill, query) {
  const q = tokens(query);
  if (!q.size) return 0;
  const name = tokens(`${skill.name} ${skill.id}`);
  const desc = tokens(`${skill.description} ${(skill.tags || []).join(' ')} ${(skill.goals || []).join(' ')}`);
  let s = 0;
  for (const w of q) {
    if (name.has(w)) s += 3;
    if (desc.has(w)) s += 1;
  }
  return s / Math.sqrt(q.size);
}

export function rankSkills(skills, query, limit = 8) {
  return skills
    .map((sk) => ({ skill: sk, score: scoreSkill(sk, query) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

// 搜索词用来筛选，项目目标用来排序；两者都没有时返回全部。
export function searchSkills(all, q = '', goal = '', limit = 12) {
  q = String(q).trim(); goal = String(goal).trim();
  if (!q && !goal) return all.map((skill) => ({ skill, score: 0 }));
  const needle = q.toLowerCase();
  const hay = (s) => `${s.id} ${s.name} ${s.title || ''} ${s.description}`.toLowerCase();
  const pool = q ? all.filter((s) => scoreSkill(s, q) > 0 || hay(s).includes(needle)) : all;
  return pool
    .map((skill) => ({ skill, score: scoreSkill(skill, `${q} ${goal}`) + (q && `${skill.name} ${skill.title || ''}`.toLowerCase().includes(needle) ? 2 : 0) }))
    .filter((r) => q || r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export function parseFrontmatter(md = '') {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(md);
  if (!m) return { meta: {}, body: md };
  const meta = {};
  let key = null;
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (kv) { key = kv[1]; meta[key] = kv[2].replace(/^["']|["']$/g, ''); }
    else if (key && /^\s+/.test(line)) meta[key] += ' ' + line.trim();
  }
  return { meta, body: md.slice(m[0].length) };
}

// ---------- 外部会话解析 ----------
// 行首的说话人标记，例如“用户：”“ChatGPT:”“## Assistant”“You said:”“DeepSeek：”
const MARKER = /^(?:#{1,6}\s*)?(?:\*\*)?(you said|(?:chatgpt|gemini|claude|copilot) said|user|human|assistant|ai|claude|chatgpt|gpt|gemini|deepseek|kimi|grok|copilot|system|用户|我|你说|助手|模型|系统|豆包|通义千问|通义|千问|文心一言|文心|元宝)(?:\*\*)?\s*[:：]?\s*(.*)$/i;

// 粘贴或拖入的内容像不像一段聊天：JSON 导出，或至少有两行说话人标记
export function looksLikeChat(raw = '') {
  const t = String(raw).trim();
  if (/^[[{]/.test(t) && /"(mapping|chat_messages|messages|role|sender)"/.test(t)) return true;
  const n = t.split(/\r?\n/).filter((l) => { const m = MARKER.exec(l.trim()); return m && (l.trim().length < 24 || /[:：]/.test(l)); }).length;
  return n >= 2;
}

// 整个导出文件里可能有很多段对话（ChatGPT、Claude 的导出都是这样），先列出来让用户挑
export function parseExport(raw = '') {
  const text = String(raw).trim();
  if (/^[[{]/.test(text)) {
    try {
      const data = JSON.parse(text);
      if (Array.isArray(data) && data.some((c) => c && c.mapping)) {
        return { format: 'ChatGPT 导出', conversations: data.filter((c) => c && c.mapping).map((c, i) => ({ id: `c${i}`, title: c.title || '', at: c.create_time ? new Date(c.create_time * 1000).toISOString() : null, raw: JSON.stringify(c), count: Object.values(c.mapping).filter((n) => n.message && ['user', 'assistant'].includes(n.message.author?.role)).length })) };
      }
      if (Array.isArray(data) && data.some((c) => c && Array.isArray(c.chat_messages))) {
        return { format: 'Claude 导出', conversations: data.filter((c) => c && Array.isArray(c.chat_messages)).map((c, i) => ({ id: `c${i}`, title: c.name || '', at: c.created_at || null, raw: JSON.stringify(c), count: c.chat_messages.length })) };
      }
    } catch { /* 当作单段处理 */ }
  }
  return { format: null, conversations: [{ id: 'c0', title: '', at: null, raw: text, count: null }] };
}
const ROLE_ALIASES = [
  [/^(user|human|me|you|you said|用户|我|提问|你说)$/i, 'user'],
  [/^(system|系统|tool|工具)$/i, 'system'],
  [/^(assistant|ai|claude|chatgpt|gpt|model|gemini|deepseek|kimi|grok|copilot|豆包|通义|千问|通义千问|文心|文心一言|元宝|助手|模型|回答|(chatgpt|gemini|claude|copilot) said|.+ 说)$/i, 'assistant'],
];
function normRole(r = '') {
  for (const [re, v] of ROLE_ALIASES) if (re.test(String(r).trim())) return v;
  return 'assistant';
}
function textOf(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map((c) => (typeof c === 'string' ? c : c?.text || '')).join('\n');
  if (content && Array.isArray(content.parts)) return content.parts.map((p) => (typeof p === 'string' ? p : '')).join('\n');
  if (content && typeof content.text === 'string') return content.text;
  return '';
}

export function parseSession(raw = '') {
  const text = String(raw).trim();
  let messages = [];
  let format = '纯文本';
  if (/^[[{]/.test(text)) {
    try {
      const data = JSON.parse(text);
      const conv = Array.isArray(data) && data[0]?.mapping ? data[0] : data;
      if (conv && conv.mapping) {
        format = 'ChatGPT 导出';
        const nodes = Object.values(conv.mapping).filter((n) => n.message && !['system', 'tool'].includes(n.message.author?.role));
        nodes.sort((a, b) => (a.message.create_time || 0) - (b.message.create_time || 0));
        messages = nodes.map((n) => ({ role: normRole(n.message.author?.role), text: textOf(n.message.content) }));
      } else {
        const arr = Array.isArray(data) ? data : data.messages || data.chat_messages || data.conversation || [];
        format = data.chat_messages ? 'Claude 导出' : 'JSON 消息列表';
        messages = arr.map((m) => ({ role: normRole(m.role || m.sender || m.author), text: textOf(m.text || m.content) }));
      }
    } catch { /* 当作纯文本 */ }
  }
  if (!messages.length) {
    const re = MARKER;
    let cur = null;
    for (const line of text.split(/\r?\n/)) {
      const m = re.exec(line.trim());
      if (m && (line.trim().length < 24 || /[:：]/.test(line))) {
        if (cur) messages.push(cur);
        cur = { role: normRole(m[1]), text: m[2] || '' };
      } else if (cur) cur.text += (cur.text ? '\n' : '') + line;
      else cur = { role: 'user', text: line };
    }
    if (cur) messages.push(cur);
    if (messages.length > 1) format = '带角色标记的文本';
  }
  messages = messages
    .map((m) => ({ ...m, text: m.text.trim() }))
    .filter((m) => m.text && m.role !== 'system')
    .map((m, i) => ({ id: `m${i + 1}`, ...m }));

  const extras = [];
  const seen = new Set();
  const push = (kind, t, from) => {
    const k = kind + t;
    if (!t || seen.has(k)) return;
    seen.add(k);
    extras.push({ id: `x${extras.length + 1}`, kind, text: t, from });
  };
  for (const m of messages) {
    for (const block of m.text.match(/```[\s\S]*?```/g) || []) push('code', block, m.id);
    for (const line of m.text.split(/\n/)) {
      const l = line.trim();
      if (/^(?:[-*]\s*)?(?:决定|决策|结论|decision)\s*[:：]/i.test(l)) push('decision', l.replace(/^[-*]\s*/, ''), m.id);
      else if (/^(?:[-*]\s*\[\s\]|todo[:：]|待办[:：]|\[\s\])/i.test(l)) push('todo', l.replace(/^[-*]\s*/, ''), m.id);
    }
    for (const url of m.text.match(/https?:\/\/[^\s)）\]]+/g) || []) push('link', url, m.id);
  }
  return { format, messages, extras };
}

// ---------- 画板三方合并 ----------
// base：上次同步的版本；local：本机编辑；remote：云端最新版本。
// 只有一方改动的对象直接采用该方；双方都改的对象保留本机并列为冲突，绝不静默丢弃本机编辑。
function byId(list = []) { return new Map(list.map((x) => [x.id, x])); }
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function mergeList(base = [], local = [], remote = []) {
  const B = byId(base), L = byId(local), R = byId(remote);
  const ids = [...new Set([...R.keys(), ...L.keys(), ...B.keys()])];
  const out = [];
  const conflicts = [];
  const notes = [];
  for (const id of ids) {
    const b = B.get(id), l = L.get(id), r = R.get(id);
    const lChanged = !same(b, l), rChanged = !same(b, r);
    if (!lChanged && !rChanged) { if (r) out.push(r); continue; }
    if (lChanged && !rChanged) { if (l) out.push(l); continue; }
    if (!lChanged && rChanged) { if (r) out.push(r); continue; }
    // 双方都改了
    if (same(l, r)) { if (l) out.push(l); continue; }
    if (l && r) { out.push(l); conflicts.push({ id, title: l.title || l.text || l.label || id, kept: 'local' }); continue; }
    if (l && !r) { out.push(l); notes.push({ id, title: l.title || l.text || id, msg: '云端已删除，本机有改动，已保留本机' }); continue; }
    if (!l && r) { out.push(r); notes.push({ id, title: r.title || r.text || id, msg: '本机已删除，云端有改动，已保留云端' }); continue; }
  }
  return { list: out, conflicts, notes };
}

// 按键三方合并对象：只有一方改的键采用该方，双方都改时保留本机
function mergeMap(base = {}, local = {}, remote = {}) {
  const out = {};
  for (const k of new Set([...Object.keys(base || {}), ...Object.keys(local || {}), ...Object.keys(remote || {})])) {
    const b = base?.[k], l = local?.[k], r = remote?.[k];
    const v = same(l, b) ? r : l;
    if (v !== undefined) out[k] = v;
  }
  return out;
}

export function mergeDocs(base, local, remote) {
  const items = mergeList(base?.items, local?.items, remote?.items);
  const itemIds = new Set(items.list.map((i) => i.id));
  const links = mergeList(base?.links, local?.links, remote?.links);
  const keptLinks = links.list.filter((l) => itemIds.has(l.from) && itemIds.has(l.to));
  const ink = mergeList(base?.ink, local?.ink, remote?.ink).list;
  const weeks = {};
  for (const wk of new Set([...Object.keys(base?.week || {}), ...Object.keys(local?.week || {}), ...Object.keys(remote?.week || {})])) {
    weeks[wk] = mergeList(base?.week?.[wk], local?.week?.[wk], remote?.week?.[wk]).list;
  }
  return {
    doc: {
      ...(remote || {}), ...(local || {}), items: items.list, links: keptLinks, ink, week: weeks,
      diary: mergeMap(base?.diary, local?.diary, remote?.diary),
      settings: mergeMap(base?.settings, local?.settings, remote?.settings),
    },
    conflicts: [...items.conflicts, ...links.conflicts],
    notes: [...items.notes, ...links.notes],
  };
}

export function diffDocs(a, b) {
  const A = byId(a?.items), Bm = byId(b?.items);
  const added = [], removed = [], changed = [];
  for (const [id, x] of Bm) {
    if (!A.has(id)) added.push(x.title || x.text || x.name || id);
    else if (!same(A.get(id), x)) changed.push(x.title || x.text || x.name || id);
  }
  for (const [id, x] of A) if (!Bm.has(id)) removed.push(x.title || x.text || x.name || id);
  const la = (a?.links || []).length, lb = (b?.links || []).length;
  return { added, removed, changed, linksDelta: lb - la };
}
