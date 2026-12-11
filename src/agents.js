import {resolveRole,validateRoleOutput} from '../shared/custom-roles.js';
import { AI_ROLES, STAGE_BY_ID } from '../shared/roles.js';
import { parseJson, HttpError } from './openai.js';
import { chat,detect } from './llm.js';

const MAX = 60000; // 单次上下文的字符上限，超出部分截断并注明

function clip(s, n) {
  const t = typeof s === 'string' ? s : JSON.stringify(s, null, 1);
  return t.length > n ? `${t.slice(0, n)}\n…（已截断 ${t.length - n} 字）` : t;
}

export function systemPrompt(role) {
  return [
    `你是 Vibe Board 团队里的「${role.name}」AI 岗位。`,
    `职责：${role.duty}`,
    `要做：${role.does.join('；')}。`,
    `不做：${role.doesNot.join('；')}。`,
    '只能使用下方给出的项目上下文和用户确认交接的材料；材料里没有的事实写进待确认或说明，不要编造。',
    '用简体中文写。只输出一个 JSON 对象，不要代码块，字段如下（值是说明，按实际内容填写）：',
    JSON.stringify(role.schema, null, 1),
  ].join('\n');
}

function findTaskSheets(ctx) {
  const sheets = [];
  for (const h of ctx.received || []) {
    for (const o of h.outputs || []) if (o.kind === '任务单' || o.role === 'analyst') sheets.push(o);
  }
  for (const o of ctx.project?.outputs || []) if (o.kind === '任务单') sheets.push(o);
  return sheets;
}

export function buildMessages(roleId, ctx = {}) {
  const role = resolveRole(roleId, ctx.customRole);
  if (!role) throw new HttpError(400, `未知岗位：${roleId}`);
  const p = ctx.project || {};
  const parts = [];

  if (roleId === 'orchestrator') {
    parts.push('## 画板上的项目');
    parts.push(clip(ctx.board?.projects || [], MAX / 2));
    parts.push('## 连线与交接状态');
    parts.push(clip(ctx.board?.links || [], MAX / 4));
  } else {
    parts.push(`## 当前项目\n标题：${p.title || '（未命名）'}\n阶段：${STAGE_BY_ID[p.stage]?.name || p.stage || '未设置'}`);
    if (p.brief) parts.push(`## 项目说明\n${clip(p.brief, 8000)}`);
    if (p.members?.length) {
      parts.push(`## 成员\n${p.members.map((m) => `- ${m.name}（${m.kind === 'ai' ? 'AI' : '真人'}，${m.roleName || m.role}）`).join('\n')}`);
    }
    if (p.retro?.length) parts.push(`## 团队收尾回顾\n${p.retro.map((r) => `- ${r.question} ${r.answer}`).join('\n')}`);
    const own = (p.outputs || []).filter((o) => o.status === 'confirmed');
    if (own.length) parts.push(`## 本项目已确认的成果\n${clip(own.map((o) => ({ kind: o.kind, data: o.data })), MAX / 4)}`);
    const rec = ctx.received || [];
    if (rec.length) {
      parts.push('## 用户确认交接给本项目的材料');
      rec.forEach((h, i) => {
        parts.push(`### 交接 ${i + 1}：来自「${h.fromTitle || h.from}」\n摘要：${h.summary || '（无）'}`);
        if (h.outputs?.length) parts.push(clip(h.outputs.map((o) => ({ kind: o.kind, data: o.data })), MAX / 3));
        if (h.attachments?.length) parts.push(`附件清单：${h.attachments.map((a) => a.name).join('、')}`);
      });
    } else if (role.stage !== 'req') {
      parts.push('## 交接材料\n（本项目还没有收到上游交接）');
    }
    if (roleId === 'reviewer') {
      const sheets = findTaskSheets(ctx);
      if (!sheets.length) {
        throw new HttpError(422, '独立验收需要原任务单：请让上游在交接时勾选任务单，或先在本项目放入任务单。');
      }
      parts.push(`## 原任务单（验收唯一依据）\n${clip(sheets.map((s) => s.data), MAX / 4)}`);
    }
  }
  if (ctx.instruction) parts.push(`## 本次指令\n${clip(ctx.instruction, 4000)}`);

  return [
    { role: 'system', content: systemPrompt(role) },
    { role: 'user', content: parts.join('\n\n') },
  ];
}

export async function runAgent(env, roleId, ctx, { route, lang } = {}) {
  const definition=resolveRole(roleId,ctx.customRole);
  if(!route&&roleId.startsWith('custom_')){const catalog=await detect(env);route=catalog.assignment[definition.tier==='fast'?'coordinator':definition.tier==='strong'?'maker':'orchestrator'];}
  const messages = buildMessages(roleId, ctx);
  const r = await chat(env, messages, { json: true, task: roleId, route, lang });
  const data = parseJson(r.text);
  const role = resolveRole(roleId, ctx.customRole);
  validateRoleOutput(role,data);
  return {
    role: roleId,
    kind: role.kind,
    data,
    model: r.model,
    provider: r.provider,
    providerName: r.providerName,
    usage: r.usage,
    requestId: r.id,
    ms: r.ms,
    contextChars: messages.reduce((n, m) => n + m.content.length, 0),
  };
}

// ---------- 统筹 AI 聊天 ----------
// 简洁问答：只依据画板数据回答依赖、进展、风险和下一步；可以限定在用户框选的项目范围内。
export function chatMessages(ctx = {}) {
  const question = String(ctx.question || '').trim();
  if (!question) throw new HttpError(400, '请先输入要问统筹 AI 的问题。');
  const b = ctx.board || {};
  const scoped = Array.isArray(ctx.scope) && ctx.scope.length;
  const history = (ctx.history || []).slice(-8)
    .map((m) => `${m.from === 'user' ? '用户' : '统筹 AI'}：${String(m.text || '').slice(0, 600)}`).join('\n');
  const system = [
    '你是 Vibe Board 的「跨项目统筹」对话助手。你只看项目之间的依赖和进展，不进入单个项目替负责人做事，也不改动任何成果。',
    '回答要简洁明了：第一句直接给结论；需要展开时最多 4 条要点，每条不超过 30 字；总长不超过 200 字。',
    '只依据下面给出的画板数据。数据里没有的信息就说不知道，并说明该问谁或该看哪里，不要编造。',
    scoped ? '用户框选了一部分项目，只回答这些项目；范围外的项目只在它们直接影响范围内项目时提一句。' : '',
    '用简体中文。只输出一个 JSON 对象：{"reply":"回答正文，可以用换行和以“- ”开头的要点","projects":["回答涉及的项目标题，按画板数据原样复制"]}',
  ].filter(Boolean).join('\n');
  const user = [
    `## 统筹范围\n${scoped ? `用户框选了 ${ctx.scope.length} 个项目：${ctx.scope.join('、')}` : '画板上的全部项目'}`,
    `## 项目\n${clip(b.projects || [], MAX / 2)}`,
    `## 连线与交接\n${clip(b.links || [], MAX / 6)}`,
    b.decisions?.length ? `## 最近记录的决定\n${clip(b.decisions, 4000)}` : '',
    history ? `## 之前的对话\n${history}` : '',
    `## 现在的问题\n${question.slice(0, 2000)}`,
  ].filter(Boolean).join('\n\n');
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

export async function orchestratorChat(env, ctx, { route, lang } = {}) {
  const messages = chatMessages(ctx);
  const r = await chat(env, messages, { json: true, task: 'orchestrator', route, lang, timeoutMs: 60000 });
  const data = parseJson(r.text);
  return {
    reply: String(data.reply || '').trim() || '（统筹 AI 没有给出回答）',
    projects: Array.isArray(data.projects) ? data.projects.map(String).slice(0, 12) : [],
    model: r.model, provider: r.provider, providerName: r.providerName, ms: r.ms, usage: r.usage,
  };
}

// ---------- 接力日记 ----------
export async function writeDiary(env, ctx = {}, { route, lang } = {}) {
  const events = (ctx.events || []).slice(0, 80);
  if (!events.length) throw new HttpError(400, '这一天没有事件，无法写日记。');
  const messages = [
    {
      role: 'system',
      content: [
        '你是 Vibe Board 的「跨项目统筹」AI，替团队写当天的接力日记。',
        '100 到 180 字。第一句概括这一天；接着写清谁把什么交给了谁、确认了什么、做了哪些决定、哪里卡住了。',
        '语气平实，像团队自己写的日记，不夸张，不评价个人，不编造事件里没有的内容。',
        '用简体中文。只输出一个 JSON 对象：{"title":"不超过 12 个字的标题","text":"日记正文"}',
      ].join('\n'),
    },
    { role: 'user', content: `日期：${ctx.date || ''}\n事件（按时间）：\n${clip(events, 12000)}` },
  ];
  const r = await chat(env, messages, { json: true, task: 'orchestrator', route, lang, timeoutMs: 60000 });
  const d = parseJson(r.text);
  return { title: String(d.title || '接力日记').slice(0, 30), text: String(d.text || '').trim(), model: r.model, provider: r.provider, providerName: r.providerName, ms: r.ms };
}

// ---------- AI 圆桌：多个岗位轮流发言、互相回应，统筹总结 ----------
const STANCES = ['赞同', '补充', '反对', '提问'];
export async function roundtableTurn(env, b = {}, { route, lang } = {}) {
  const role = AI_ROLES[b.role];
  if (!Object.hasOwn(AI_ROLES,b.role)) throw new HttpError(400, `未知岗位：${b.role}`);
  const topic = String(b.topic || '').trim();
  if (!topic) throw new HttpError(400, '请先写下圆桌要讨论的问题。');
  const transcript = (b.transcript || []).slice(-16);
  const participants = [...new Set((Array.isArray(b.participants) ? b.participants : []).filter(id => typeof id==='string' && Object.hasOwn(AI_ROLES,id) && id !== 'orchestrator'))];
  const messages = [
    {
      role: 'system',
      content: [
        `你是 Vibe Board 团队里的「${role.name}」AI 岗位，正在参加一场 AI 圆桌讨论。你的职责：${role.duty}`,
        '规则：',
        '- 从你的岗位视角发言，不超过 80 字，说具体的、能落地的话。',
        '- 如果前面已经有人发言，先点名回应其中一位：赞同、补充、反对或提问。不要重复别人说过的内容。',
        '- 有不同意见就直说，圆桌的价值在于不同视角。',
        '- 只依据给出的项目材料和讨论内容，不编造事实。',
        `如需其他岗位接棒，在 next_role 写其岗位 ID，只能从 ${participants.join(', ') || '无'} 中选择；没有需要就留空。不要为了轮流说话而重复内容。`,
        lang==='en'?'Write the contribution text and names in English. Return only JSON: {"stance":"赞同|补充|反对|提问","to":"role name you respond to, or empty","text":"your contribution in English","next_role":"a nominated role ID, or empty"}':'用简体中文。只输出一个 JSON 对象：{"stance":"赞同|补充|反对|提问","to":"你回应的岗位名，没有就留空","text":"你的发言","next_role":"建议接棒的岗位 ID 或空字符串"}',
      ].join('\n'),
    },
    {
      role: 'user',
      content: [
        `## 讨论主题\n${topic.slice(0, 1000)}`,
        b.context ? `## 项目材料\n${clip(b.context, 9000)}` : '',
        `## 已有发言（第 ${b.round || 1}/${b.rounds || 1} 轮）\n${transcript.map((x) => `${x.name}（${x.stance || '发言'}）：${x.text}`).join('\n') || '（你是第一个发言的）'}`,
      ].filter(Boolean).join('\n\n'),
    },
  ];
  const r = await chat(env, messages, { json: true, task: b.role, route, lang, timeoutMs: 60000 });
  const d = parseJson(r.text);
  return {
    role: b.role, name: role.name,
    stance: STANCES.includes(d.stance) ? d.stance : '补充',
    to: String(d.to || '').slice(0, 20), text: String(d.text || '').trim().slice(0, 400) || '（没有发言）',
    nextRole: participants.includes(d.next_role) && d.next_role !== b.role ? d.next_role : '',
    model: r.model, provider: r.provider, providerName: r.providerName, ms: r.ms,
  };
}

export async function roundtableSummary(env, b = {}, { route, lang } = {}) {
  const transcript = (b.transcript || []).slice(-40);
  if (!transcript.length) throw new HttpError(400, '圆桌还没有人发言。');
  const messages = [
    {
      role: 'system',
      content: [
        '你是 Vibe Board 的「跨项目统筹」AI，主持这场 AI 圆桌。请客观总结大家的发言，不加入新观点，不偏袒任何一方。',
        '只输出一个 JSON 对象：{"consensus":["大家都同意的点"],"disagreements":["分歧，写清是谁和谁、分歧在哪"],"decision":"建议团队记录的一个决定，没有就留空","next_steps":[{"action":"下一步","owner":"岗位或真人"}]}',
        lang==='en'?'Write all human-readable summary values in English, at most four items, each at most 40 words.':'每项不超过 40 字，最多 4 条。用简体中文。',
      ].join('\n'),
    },
    { role: 'user', content: `## 讨论主题\n${String(b.topic || '').slice(0, 1000)}\n\n## 全部发言\n${transcript.map((x) => `${x.name}（${x.stance || '发言'}）：${x.text}`).join('\n')}` },
  ];
  const r = await chat(env, messages, { json: true, task: 'orchestrator', route, lang, timeoutMs: 60000 });
  const d = parseJson(r.text);
  const arr = (v) => (Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : x)).slice(0, 6) : []);
  return { consensus: arr(d.consensus), disagreements: arr(d.disagreements), decision: String(d.decision || ''), next_steps: arr(d.next_steps), model: r.model, provider: r.provider, providerName: r.providerName };
}
