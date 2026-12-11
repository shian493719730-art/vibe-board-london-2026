import { parseJson, HttpError } from './openai.js';
import { chat } from './llm.js';
import { catalog, search, body } from './skills.js';

const BODY_LIMIT = 14000;

export async function optimize(env, { prompt, goal = '', projectTitle = '' }, { route, lang } = {}) {
  if (!prompt || !String(prompt).trim()) throw new HttpError(400, '请先填写要优化的 Prompt。');
  const all = catalog().skills;
  // 先用本地匹配缩小候选范围，再交给模型判断，避免把整个目录塞进上下文。
  const ranked = search({ goal: `${prompt} ${goal}`, limit: 10 }).map((r) => r.skill);
  const core = all.filter((s) => s.sourceId === 'relay-local');
  const candidates = [...new Map([...ranked, ...core].map((s) => [s.id, s])).values()].slice(0, 16);

  // 第一步：识别意图并选择 Skill
  const step1 = await chat(env, [
    {
      role: 'system',
      content: [
        '你是 Prompt 优化流程的第一步：识别任务意图，并从候选 Skill 中选 1 到 3 个最适用的。',
        '只输出一个 JSON 对象：',
        '{"intent":"一句话说明用户真正要完成的事","category":"需求澄清|任务拆解|内容创作|代码实现|数据分析|评审验收|沟通协作|其他","deliverable":"期望产出","audience":"产出给谁用","signals":["原文中支持判断的线索"],"missing":["原文缺少、会影响结果的信息"],"skills":[{"id":"候选 id 原样复制","reason":"为什么适用"}]}',
        '只能从候选列表里选 id。',
      ].join('\n'),
    },
    {
      role: 'user',
      content: [
        projectTitle ? `所属项目：${projectTitle}` : '',
        goal ? `项目目标：${goal}` : '',
        `原始 Prompt：\n${prompt}`,
        '候选 Skill：',
        ...candidates.map((s) => `- id: ${s.id}\n  名称: ${s.title || s.name}\n  说明: ${s.description.slice(0, 220)}`),
      ].filter(Boolean).join('\n'),
    },
  ], { task: 'prompt', route, lang,json:true,objectIds:candidates.map(s=>'skill:'+s.id) });
  const intent = parseJson(step1.text);
  const picked = (intent.skills || []).filter((x) => candidates.some((c) => c.id === x.id)).slice(0, 3);
  if (!picked.length) picked.push({ id: core[0]?.id, reason: '模型没有选出有效候选，使用默认的 Prompt 结构方法' });

  // 第二步：读取所选 Skill 的正文
  const read = [];
  for (const p of picked) {
    if (!p.id) continue;
    const b = await body(p.id);
    read.push({ ...p, body: b });
  }

  // 第三步：依据正文生成优化稿
  const step2 = await chat(env, [
    {
      role: 'system',
      content: [
        '你是 Prompt 优化器。依据下面 Skill 正文里的方法改写用户的原始 Prompt。',
        '要求：保留用户原意；不虚构事实；原文缺的信息不要替用户编造，用【待确认：…】占位并列入 open_questions。',
        '只输出一个 JSON 对象：',
        '{"optimized_prompt":"优化后的完整 Prompt","methods":[{"skill_id":"所用 Skill id","method":"采用的方法","applied_as":"在优化稿中如何体现"}],"open_questions":["需要用户确认的问题"],"assumptions":["你做出的假设"],"changes":["与原稿相比的主要改动"]}',
      ].join('\n'),
    },
    {
      role: 'user',
      content: [
        `意图识别结果：${JSON.stringify({ intent: intent.intent, category: intent.category, deliverable: intent.deliverable, audience: intent.audience, missing: intent.missing })}`,
        `原始 Prompt：\n${prompt}`,
        ...read.map((r) => `---\nSkill：${r.id}\n正文：\n${r.body.text.slice(0, BODY_LIMIT)}`),
      ].join('\n\n'),
    },
  ], { task: 'prompt', route, lang,json:true,objectIds:read.map(r=>'skill:'+r.id),validate:text=>{const value=JSON.parse(text);if(typeof value.optimized_prompt!=='string'||!value.optimized_prompt.trim()||!Array.isArray(value.methods))throw Object.assign(Error('Invalid optimized prompt contract'),{code:'format'});} });
  const result = parseJson(step2.text);

  return {
    intent,
    skills: read.map((r) => ({
      id: r.id, reason: r.reason, name: r.body.skill.title || r.body.skill.name,
      sourceId: r.body.skill.sourceId, url: r.body.skill.url, license: r.body.skill.license,
      bytes: r.body.bytes, sha256: r.body.sha256, from: r.body.from,
      truncated: r.body.text.length > BODY_LIMIT,
    })),
    result,
    candidates: candidates.map((c) => c.id),
    model: step2.model,
    provider: step2.provider,
    providerName: step2.providerName,
    usage: [step1.usage, step2.usage],
    ms: step1.ms + step2.ms,
  };
}
