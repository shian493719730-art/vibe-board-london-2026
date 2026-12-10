// 中英双语：代码里的界面文字保持中文原文；切到英文时，在生成界面元素的那一刻查表替换。
// 词表由 scripts/i18n.js 从源码提取，英文写在 i18n/en.txt，构建时生成 generated-i18n.js。
// 带变量的句子（例如 `已交接 ${n} 次`）按句式匹配，变量部分再递归翻译。
import { DICT } from './generated-i18n.js';

export const LANGS = { zh: '中文', en: 'English' };
const KEY = 'relay:lang';

function initial() {
  try { const v = JSON.parse(localStorage.getItem(KEY)); if (v === 'zh' || v === 'en') return v; } catch { /* 忽略 */ }
  return /^zh/i.test(navigator.language || '') ? 'zh' : 'en';
}
let lang = typeof window === 'undefined' ? 'zh' : initial();
export const getLang = () => lang;
export function setLang(v) {
  lang = v === 'en' ? 'en' : 'zh';
  try { localStorage.setItem(KEY, JSON.stringify(lang)); } catch { /* 忽略 */ }
  cache.clear();
  if (typeof document !== 'undefined') document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
}

const CJK = /[\u3400-\u9fff\u3000-\u303f\uff00-\uffef]/;
const cache = new Map();
let compiled = null;

function compile() {
  const byFirst = new Map();
  const wild = [];
  for (const [key, en] of DICT.patterns || []) {
    const parts = key.split(/\{\d+\}/);
    const order = [...key.matchAll(/\{(\d+)\}/g)].map((m) => Number(m[1]));
    const src = parts.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('([\\s\\S]*?)');
    const p = { re: new RegExp(`^${src}$`), en, order, literal: parts.join('').length };
    const first = parts[0][0];
    if (first) { if (!byFirst.has(first)) byFirst.set(first, []); byFirst.get(first).push(p); } else wild.push(p);
  }
  // 字面部分越长越具体，优先匹配
  for (const list of [...byFirst.values(), wild]) list.sort((a, b) => b.literal - a.literal);
  return { byFirst, wild };
}

function translateCore(core, depth) {
  const hit = DICT.exact?.[core];
  if (hit !== undefined) return hit;
  if (depth > 3) return undefined;
  compiled ||= compile();
  const cands = [...(compiled.byFirst.get(core[0]) || []), ...compiled.wild];
  for (const p of cands) {
    const m = p.re.exec(core);
    if (!m) continue;
    return p.en.replace(/\{(\d+)\}/g, (_, i) => {
      const v = m[p.order.indexOf(Number(i)) + 1] ?? '';
      return tr(v, depth + 1);
    });
  }
  return undefined;
}

// 由几段拼起来、没有对应句式的文字（例如“真人　产品负责人”“业务分析（演示模拟）”）：按中文分隔符切开逐段翻译
const SEP = /(\u3000+|，|：|（|）|。|、|；)/;
const SEP_EN = { '，': ', ', '：': ': ', '（': ' (', '）': ')', '。': '. ', '、': ', ', '；': '; ' };
function translatePieces(core, depth) {
  if (!SEP.test(core)) return undefined;
  let changed = false;
  const out = core.split(SEP).map((p) => {
    if (!p) return p;
    if (/^\u3000+$/.test(p)) return '  ';
    if (SEP_EN[p]) return SEP_EN[p];
    const x = translateCore(p.trim(), depth + 1);
    if (x !== undefined) { changed = true; return x; }
    return p;
  }).join('').replace(/\s+\)/g, ')').trim();
  return changed ? out : undefined;
}

function tr(s, depth = 0) {
  if (lang === 'zh' || typeof s !== 'string' || !CJK.test(s)) return s;
  if (depth === 0 && cache.has(s)) return cache.get(s);
  const m = /^([\s\u3000]*)([\s\S]*?)([\s\u3000]*)$/.exec(s);
  let out = translateCore(m[2], depth);
  if (out === undefined && depth < 3) out = translatePieces(m[2], depth);
  // 中文标点在英文里换成半角
  const res = out === undefined ? s : `${m[1] ? ' ' : ''}${out}${m[3] ? ' ' : ''}`;
  if (depth === 0) cache.set(s, res);
  return res;
}

export const t = (s) => tr(s, 0);

// 把一个对象里所有字符串值翻译一遍（演示页的模拟输出用）
export function tDeep(v) {
  if (lang === 'zh') return v;
  if (typeof v === 'string') return t(v);
  if (Array.isArray(v)) return v.map(tDeep);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tDeep(x)]));
  return v;
}

export function fmtDate(d, withTime = true) {
  const pad = (n) => String(n).padStart(2, '0');
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const today = new Date().toDateString() === d.toDateString();
  if (lang === 'en') {
    if (today) return withTime ? `Today ${hm}` : 'Today';
    const md = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    return withTime ? `${md} ${hm}` : md;
  }
  if (today) return withTime ? `今天 ${hm}` : '今天';
  return withTime ? `${d.getMonth() + 1}月${d.getDate()}日 ${hm}` : `${d.getMonth() + 1}月${d.getDate()}日`;
}

if (typeof document !== 'undefined') document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
