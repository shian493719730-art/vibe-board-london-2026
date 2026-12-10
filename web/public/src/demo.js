// 只在公开演示页使用：没有本机服务时，用固定规则模拟各接口，返回结果都标注“演示模拟”。
import { AI_ROLES } from '../../shared/roles.js';
import { rankSkills, searchSkills } from '../../shared/logic.js';
import { SKILLS } from './generated-skills.js';
import { tDeep, t } from './i18n.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const sentences = (t = '') => String(t).split(/[。；;！!？?\n]+/).map((s) => s.replace(/^[-*\d.、\s]+/, '').trim()).filter((s) => s.length > 3);

function taskSheetFrom(ctx) {
  for (const h of ctx.received || []) for (const o of h.outputs || []) if (o.kind === '任务单') return o.data;
  return (ctx.project?.outputs || []).find((o) => o.kind === '任务单')?.data || null;
}
function packFrom(ctx) {
  for (const h of ctx.received || []) for (const o of h.outputs || []) if (o.kind === '成果包') return o.data;
  return null;
}

function simulate(role, ctx) {
  const p = ctx.project || {};
  const lines = sentences(p.brief);
  const sheet = taskSheetFrom(ctx);
  const tag = '（演示模拟，未调用模型）';
  switch (role) {
    case 'analyst': {
      const items = (lines.length ? lines.slice(1, 5) : ['核心流程可以走通']).map((s, i) => ({ id: `A${i + 1}`, item: s, method: '按描述操作一遍并记录结果' }));
      return { title: `${p.title || '项目'}任务单`, summary: `${lines[0] || '把需求整理成可验收的任务单'}${tag}`, goal: lines[0] || '待确认', in_scope: items.map((i) => i.item.slice(0, 18)), out_of_scope: ['支付与会员体系'], checklist: items, constraints: ['只使用虚构测试数据'], open_questions: ['预约是否需要实名？'] };
    }
    case 'planner':
      return { title: '计划与分工', summary: `三段接力，AI 起草、真人拍板${tag}`, milestones: [{ name: '任务单定稿', stage: '需求与决策', due: '第 1 天' }, { name: '成果包交付', stage: '执行与协作', due: '第 4 天' }, { name: '验收与归档', stage: '验收与归档', due: '第 5 天' }], assignments: [{ task: '起草任务单', owner_type: 'AI', owner_role: '业务分析', deliverable: '任务单' }, { task: '确认范围', owner_type: '真人', owner_role: '产品负责人', deliverable: '决定记录' }, { task: '制作成果包', owner_type: 'AI', owner_role: '交付制作', deliverable: '成果包' }, { task: '最终验收签字', owner_type: '真人', owner_role: '审阅人', deliverable: '验收结论' }], decisions_needed: [{ question: '是否需要实名预约', options: ['需要', '不需要'], recommended: '首版不需要' }], risks: ['通知渠道未定'] };
    case 'maker': {
      const items = sheet?.checklist || [];
      if (!items.length) throw new Error('交付制作没有收到任务单：请先沿连线把任务单交给本项目。');
      return { title: '成果包', summary: `覆盖 ${items.length} 个验收项${tag}`, deliverables: items.map((c, i) => ({ name: `成果 ${i + 1}：${c.item.slice(0, 14)}`, type: '说明稿', content: `针对「${c.item}」的演示成果正文。`, covers: [c.id] })), self_check: items.map((c) => ({ id: c.id, status: '已覆盖', note: '演示自查' })), notes_for_reviewer: ['演示数据均为虚构'] };
    }
    case 'coordinator':
      return { title: '跟进记录', summary: `收到 ${(ctx.received || []).length} 次交接${tag}`, progress: [{ item: '成果包制作', state: '进行中', owner: '交付制作' }], blockers: [{ issue: '通知渠道未定', waiting_on: '产品负责人', suggestion: '先用站内通知' }], next_steps: [{ action: '确认通知渠道', owner: '产品负责人', by: '明天' }] };
    case 'reviewer': {
      if (!sheet) throw new Error('独立验收需要原任务单：请让上游在交接时勾选任务单。');
      const pack = packFrom(ctx);
      const covered = new Set((pack?.deliverables || []).flatMap((d) => d.covers || []));
      const results = sheet.checklist.map((c) => ({ id: c.id, item: c.item, verdict: covered.has(c.id) ? '通过' : '无法判断', evidence: covered.has(c.id) ? `成果包中有对应 ${c.id} 的成果` : '成果包中没有找到对应成果' }));
      const allPass = results.every((r) => r.verdict === '通过');
      return { title: '验收结论', summary: `${results.filter((r) => r.verdict === '通过').length}/${results.length} 项通过${tag}`, results, conclusion: allPass ? '通过' : '有条件通过', required_fixes: results.filter((r) => r.verdict !== '通过').map((r) => `${r.id} 补充证据`), notes: [] };
    }
    case 'archivist':
      return { title: '归档摘要', summary: `${p.title || '项目'}已归档${tag}`, what_was_delivered: '任务单、成果包与验收结论', decisions: ['首版不做实名'], lessons: ['下次在需求阶段就确定通知渠道'], reusable_assets: [{ name: '验收清单', where: '本项目成果', how_to_reuse: '复制后改编号' }], tags: ['预约', '社区', '演示'] };
    case 'orchestrator': {
      const ps = ctx.board?.projects || [];
      return { title: '统筹报告', summary: `${ps.length} 个项目在画板上${tag}`, projects: ps.map((x) => ({ title: x.title, stage: x.stageName, state: x.statusName, health: x.status === 'failed' ? '风险' : x.status === 'pending' ? '关注' : '正常' })), dependencies: (ctx.board?.links || []).map((l) => ({ from: l.fromTitle, to: l.toTitle, state: l.handoffs ? '已交接' : l.upstreamDone ? '可交接' : '等待上游', note: '' })), risks: [], next_actions: [{ action: '确认待确认的成果', owner: '各项目负责人', project: '全部' }] };
    }
    default:
      throw new Error(`未知岗位 ${role}`);
  }
}

function hubDemo(ctx) {
  const ps = ctx.board?.projects || [];
  const links = ctx.board?.links || [];
  const q = String(ctx.question || '');
  const by = (st) => ps.filter((p) => p.status === st);
  const waiting = links.filter((l) => !l.handoffs);
  const scope = ctx.scope?.length ? `（只看框选的 ${ps.length} 个项目）` : '';
  let reply;
  let mentioned = [];
  if (/卡|阻|堵|等/.test(q)) {
    const items = [
      ...by('failed').map((p) => `- ${p.title}：上次生成失败，需要重试`),
      ...by('pending').map((p) => `- ${p.title}：有成果待确认`),
      ...waiting.map((l) => `- ${l.toTitle}：在等「${l.fromTitle}」交接`),
    ].slice(0, 4);
    reply = items.length ? `有 ${items.length} 处需要处理${scope}：\n${items.join('\n')}` : `目前没有卡住的地方${scope}。`;
    mentioned = [...by('failed'), ...by('pending')].map((p) => p.title).concat(waiting.map((l) => l.toTitle));
  } else if (/下一步|谁|该做/.test(q)) {
    const items = [
      ...by('pending').map((p) => `- 确认「${p.title}」的成果（${(p.people || [])[0] || '负责人'}）`),
      ...links.filter((l) => !l.handoffs && l.upstreamDone).map((l) => `- 把「${l.fromTitle}」交给「${l.toTitle}」`),
      ...by('idle').map((p) => `- 启动「${p.title}」的${p.ownerRole || 'AI 岗位'}`),
    ].slice(0, 4);
    reply = items.length ? `接下来最该做的${scope}：\n${items.join('\n')}` : `范围内的项目都已完成${scope}。`;
    mentioned = ps.filter((p) => p.status !== 'done').map((p) => p.title);
  } else if (/风险/.test(q)) {
    const items = [...by('failed').map((p) => `- ${p.title} 生成失败`), ...waiting.map((l) => `- ${l.toTitle} 依赖的交接还没发生`)].slice(0, 4);
    reply = items.length ? `主要风险${scope}：\n${items.join('\n')}` : `暂时没有看到风险${scope}。`;
    mentioned = by('failed').map((p) => p.title);
  } else {
    const count = (st) => by(st).length;
    reply = `${ps.length} 个项目${scope}：完成 ${count('done')}，待确认 ${count('pending')}，失败 ${count('failed')}，未开始 ${count('idle')}。\n${ps.slice(0, 4).map((p) => `- ${p.title}：${p.statusName}`).join('\n')}`;
    mentioned = ps.map((p) => p.title);
  }
  return { reply, projects: [...new Set(mentioned)].slice(0, 6), model: '演示模拟', demo: true };
}

function optimizeDemo({ prompt = '', goal = '' }) {
  const all = SKILLS.catalog;
  const picked = rankSkills(all, `${prompt} ${goal}`, 2).map((r) => r.skill);
  const ps = all.find((s) => s.name === 'prompt-structure');
  if (ps && !picked.includes(ps)) picked.unshift(ps);
  const cat = /验收|检查|评审/.test(prompt) ? '评审验收' : /拆|计划|分工/.test(prompt) ? '任务拆解' : /需求|任务单/.test(prompt) ? '需求澄清' : /写|文案|稿/.test(prompt) ? '内容创作' : '其他';
  const missing = [];
  if (!/给|面向|读者|用户/.test(prompt)) missing.push('产出给谁看');
  if (!/字|篇幅|长度|条/.test(prompt)) missing.push('篇幅或数量要求');
  if (!/格式|表格|JSON|列表|markdown/i.test(prompt)) missing.push('输出格式');
  const optimized = [
    '【角色】你是熟悉团队协作流程的助理。',
    `【背景】${goal || '【待确认：项目背景】'}`,
    `【任务】${prompt.trim()}`,
    `【输出格式】${missing.includes('输出格式') ? '【待确认：输出格式】' : '按原文要求'}`,
    `【约束】不编造材料里没有的事实；信息不足时列出待确认问题。${missing.includes('篇幅或数量要求') ? '【待确认：篇幅】' : ''}`,
    '【自检】输出前逐条核对任务要求是否都已覆盖。',
  ].join('\n');
  return {
    intent: { intent: prompt.slice(0, 40), category: cat, deliverable: '待确认', audience: '待确认', signals: ['演示模式按关键词判断'], missing },
    skills: picked.map((s) => ({ id: s.id, name: s.title, reason: '关键词匹配', sourceId: s.sourceId, license: s.license, bytes: new TextEncoder().encode(SKILLS.bodies[s.id] || '').length, sha256: '演示', from: s.path })),
    result: {
      optimized_prompt: optimized,
      methods: picked.map((s) => ({ skill_id: s.id, method: s.title, applied_as: '按其中的结构补齐缺失部分' })),
      open_questions: missing.map((m) => `请补充：${m}`),
      assumptions: ['演示模式只做规则改写，没有调用模型'],
      changes: ['补齐了角色、格式、约束与自检'],
    },
    model: '演示模拟',
    demo: true,
  };
}

export async function handle(path, opts) {
  return tDeep(await handleRaw(path, opts));
}

async function handleRaw(path, { body }) {
  const url = new URL(path, 'http://demo');
  switch (url.pathname) {
    case '/api/config': return { supabaseUrl: null, supabaseAnonKey: null, supabaseSource: '演示页' };
    case '/api/models': {
      const { PROVIDERS, TASKS } = await import('../../shared/providers.js');
      return { checkedAt: new Date().toISOString(), tasks: TASKS, assignment: {}, providers: PROVIDERS.map((p) => ({ id: p.id, name: p.name, region: p.region, local: !!p.local, console: p.console, keyEnv: p.keyEnv, status: 'missing', detail: '演示页不读取密钥。', models: [] })) };
    }
    case '/api/models/test': throw new Error('演示页没有本机服务，不能发出真实请求。请在本机运行 Vibe Board 后测试。');
    case '/api/openai/status':
      return { connection: 'demo', providers: [], providerCount: 0, modelCount: 0, model: '', provider: '', keySource: '演示页不读取任何密钥', detail: '在本机运行 npm start 后，这里会显示 .env 中配置的模型厂商', checkedAt: new Date().toISOString() };
    case '/api/openai/verify': throw new Error('演示页没有本机服务，不能发出真实请求。请在本机运行 Vibe Board 后验证。');
    case '/api/agent/run': {
      await wait(900 + Math.random() * 600);
      if (body.context?.simulateFailure) throw new Error('演示：模拟一次失败（例如模型超时），可以点重试。');
      const role = AI_ROLES[body.role];
      return { role: body.role, kind: role.kind, data: simulate(body.role, body.context || {}), model: '演示模拟', demo: true };
    }
    case '/api/prompt/optimize': await wait(800); return optimizeDemo(body);
    case '/api/roundtable/turn': {
      await wait(650);
      const r = AI_ROLES[body.role];
      const prev = (body.transcript || []).slice(-1)[0];
      const STANCE = { analyst: '补充', planner: '赞同', maker: '提问', reviewer: '反对', coordinator: '补充', archivist: '赞同' };
      const LINES = {
        analyst: '验收项要能独立检查，比如“提醒”要写清多久内收到。',
        planner: '可以先做站内信，短信放到第二期，减少外部依赖。',
        maker: '如果首版不做短信，任务单里的提醒验收项要不要跟着改？',
        reviewer: '我不同意直接砍短信：任务单写的是“收到提醒”，站内信要能证明居民真的看得到。',
        coordinator: '这件事在等产品负责人拍板，建议今天定下来，别卡住执行。',
        archivist: '把这次关于提醒渠道的取舍记下来，下次类似项目可以直接参考。',
      };
      return { role: body.role, name: r.name, stance: prev ? STANCE[body.role] : '赞同', to: prev ? prev.name : '', text: `${prev ? t(`回应${prev.name}：`) : ''}${t(LINES[body.role])}`, model: '演示模拟', demo: true };
    }
    case '/api/roundtable/summary':
      await wait(600);
      return { consensus: ['首版先保证居民能收到提醒'], disagreements: ['独立验收和项目计划对“站内信算不算收到提醒”有分歧'], decision: '首版用站内信，并在验收项里写清“登录后 1 分钟内可见”', next_steps: [{ action: '修改任务单里的提醒验收项', owner: '业务分析' }, { action: '确认短信预算', owner: '产品负责人' }], model: '演示模拟', demo: true };
    case '/api/orchestrator/chat': await wait(600); return hubDemo(body.context || {});
    case '/api/orchestrator/diary': {
      await wait(600);
      const ev = body.context?.events || [];
      const count = (k) => ev.filter((e) => e.kind === k).length;
      const projectsTouched = [...new Set(ev.map((e) => e.project))].slice(0, 3).join('、');
      return {
        title: count('交接') ? '接力棒传下去了' : '稳步推进的一天',
        text: `今天一共发生了 ${ev.length} 件事，主要在${projectsTouched}。${count('交接') ? `完成 ${count('交接')} 次交接，` : ''}${count('确认') ? `确认了 ${count('确认')} 份成果，` : ''}${count('决定') ? `记录了 ${count('决定')} 个决定，` : ''}${count('失败') ? `有 ${count('失败')} 次生成失败，重试后继续。` : '没有遇到卡住的地方。'}`,
        model: '演示模拟', demo: true,
      };
    }
    case '/api/skills': {
      const results = searchSkills(SKILLS.catalog, url.searchParams.get('q') || '', url.searchParams.get('goal') || '')
        .map((r) => ({ ...r.skill, score: Math.round(r.score * 100) / 100 }));
      return { updatedAt: SKILLS.updatedAt, sources: SKILLS.sources, skills: SKILLS.catalog, results };
    }
    case '/api/skills/body': {
      const id = url.searchParams.get('id');
      const text = SKILLS.bodies[id];
      if (!text) throw new Error('演示页只附带内置指南的正文；开源来源的正文请在本机运行时读取，或打开来源链接。');
      return { skill: SKILLS.catalog.find((s) => s.id === id), text, from: '演示页内置', bytes: text.length };
    }
    case '/api/relay/status': return { paired: false, demo: true, scopes: [], available: [], pending: [] };
    default: throw new Error('演示页没有本机服务，这个操作需要在本机运行 Vibe Board。');
  }
}
