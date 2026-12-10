// “模型”页：像桌面客户端一样，自动识别本机配置了哪些厂商、有哪些模型，并给每个岗位分配；可以手动改。
import { h, icon, clear, toast, fmtTime } from './ui.js';
import { AI_ROLES } from '../../shared/roles.js';
import { PROVIDERS } from '../../shared/providers.js';
import { S } from './store.js';
import { api, routeFor, setRoute } from './api.js';

export const TASK_NAMES = {
  analyst: '业务分析', planner: '项目计划', maker: '交付制作', reviewer: '独立验收', coordinator: '协作跟进', archivist: '知识归档',
  orchestrator: '跨项目统筹（聊天、日记、报告）', prompt: 'Prompt 优化与连接验证',
};
const TASK_ICON = { orchestrator: 'orchestrator', prompt: 'wand' };
export const TIER_NAMES = { strong: '强推理', balanced: '均衡', fast: '快速' };
const TIER_TIPS = { strong: '强推理：适合拆需求、写成果、严谨验收，速度慢一些、费用高一些', balanced: '均衡：能力和速度折中', fast: '快速：响应快、便宜，适合汇总和聊天' };
const STATUS = {
  ok: ['st-done', '已配置', '已读取本机连接目录，调用结果以实际生成为准'],
  missing: ['st-idle', '未配置', '.env 里还没有这家的密钥'],
  error: ['st-failed', '连接失败', '有密钥，但连不上或密钥无效，看下面的说明'],
  offline: ['st-idle', '本机未运行', '本机模型服务没有启动'],
  empty: ['st-pending', '没有模型', '连上了，但没有列出可用的对话模型'],
};
const providerName = (id) => S.modelProviders?.find((p) => p.id === id)?.name || PROVIDERS.find((p) => p.id === id)?.name || id;

export function modelsView(go) {
  const box = h('section.page');
  let data = null;
  const render = () => {
    const ok = data ? data.providers.filter((p) => p.status === 'ok') : [];
    const others = data ? data.providers.filter((p) => p.status !== 'ok') : [];
    const all = ok.flatMap((p) => p.models.filter(m=>m.textOutput!==false).map((m) => ({ ...m, provider: p.id })));
    clear(box,
      h('header.page-head', {}, h('h2', {}, '模型'),
        h('p.muted', {}, '在本机 .env 里填好哪家的 API 密钥，这里就会自动识别可用的模型，并给每个 AI 岗位分配合适的一个。想换可以手动指定。')),
      h('div.inline-form', {},
        h('span.muted', {}, data ? (S.demo ? '演示页不读取密钥，也不连接任何模型。' : `已连接 ${ok.length} 家，共 ${all.length} 个对话模型　检测于 ${fmtTime(data.checkedAt)}`) : '正在检测…'),
        h('button.btn.sm', { type: 'button', tip: '重新读取 .env 并检测每家厂商的可用模型（不消耗模型额度）', onclick: () => load(true) }, icon('retry', 14), '读取目录'), h('button.btn.sm',{type:'button',onclick:()=>window.open('/design-v2/?workspace=company&models=1','vibe-model-settings'),tip:'管理已保存的官方、自定义及本机模型连接'},'连接管理'),
        h('button.btn.sm', { type: 'button', tip: '查看每家厂商怎么获取 API 密钥、写进 .env', onclick: () => go('guide', 'keys') }, icon('help', 14), '怎么获取 API 密钥')),
      data ? assignTable(data, all, render) : null,
      data ? h('h3.section-title', {}, '已连接的厂商') : null,
      data && ok.length ? h('div.provider-grid', {}, ok.map((p) => providerCard(p))) : data ? h('p.empty', {}, S.demo ? '在本机运行 Vibe Board 后，这里会列出你配置的厂商。' : '还没有可用的厂商。按“怎么获取 API 密钥”的步骤填好 .env，再点重新检测。') : null,
      data ? h('h3.section-title', {}, '其他厂商') : null,
      data ? h('div.provider-chips', {}, others.map((p) => {
        const [cls, label, tip] = STATUS[p.status] || STATUS.missing;
        return h('button.provider-chip', { type: 'button', tip: `${p.name}：${tip}。${p.detail || ''}点击查看怎么获取密钥`, onclick: () => go('guide', 'keys', p.id) },
          h('span', {}, p.name), h(`span.pill.${cls}`, {}, label));
      })) : null);
  };
  const load = async (refresh) => {
    try { data = await api.models(refresh); S.modelProviders=data.providers; S.assignment=data.assignment; } catch (e) { clear(box, h('div.alert.bad', {}, e.message)); return; }
    render();
  };
  load(false);
  return box;
}

function assignTable(data, all, rerender) {
  const tasks = Object.keys(TASK_NAMES);
  const anyManual = tasks.some((t) => routeFor(t));
  return h('div.card-pane.assign', {},
    h('div.assign-head', {}, h('h3', {}, '岗位分配'),
      anyManual ? h('button.btn.sm', { type: 'button', tip: '清除所有手动指定，全部改回自动分配', onclick: () => { tasks.forEach((t) => setRoute(t, null)); rerender(); toast('已全部恢复自动分配'); } }, '全部恢复自动') : null),
    h('div.table-wrap', {}, h('table.data.assign-table', {},
      h('thead', {}, h('tr', {}, ['岗位', '正在使用', '手动指定', '为什么这样分'].map((x) => h('th', {}, x)))),
      h('tbody', {}, tasks.map((t) => {
        const manual = routeFor(t);
        const auto = data.assignment[t];
        const cur = manual || auto;
        const tier = cur ? (all.find((m) => m.provider === cur.provider && m.id === cur.model)?.tier || auto?.tier) : null;
        const sel = h('select.select.sm', { 'aria-label': `${TASK_NAMES[t]} 用哪个模型`, tip: '选“自动”由 Vibe Board 按能力档位分配；也可以指定任意一个已连接的模型',
          onchange: (e) => { const v = e.target.value; setRoute(t, v ? JSON.parse(v) : null); rerender(); } },
        h('option', { value: '' }, auto ? `自动（${providerName(auto.provider)} · ${auto.model}）` : '自动'),
        data.providers.filter((p) => p.status === 'ok').map((p) => h('optgroup', { label: p.name }, p.models.filter(m=>m.textOutput!==false).map((m) => {
          const v = JSON.stringify({ provider: p.id, model: m.id });
          return h('option', { value: v, selected: manual && manual.provider === p.id && manual.model === m.id }, `${m.id}　${TIER_NAMES[m.tier] || ''}`);
        }))));
        return h('tr', {},
          h('td', {}, h('span.task-name', {}, h('span.badge.ai', {}, icon(TASK_ICON[t] || AI_ROLES[t]?.icon || 'spark', 14)), TASK_NAMES[t])),
          h('td', {}, cur ? h('span.model-cur', {}, h('strong', {}, providerName(cur.provider)), ` · ${cur.model}`, tier ? h(`span.tier.t-${tier}`, { tip: TIER_TIPS[tier] }, TIER_NAMES[tier]) : null,
            h(`span.how.${manual ? 'manual' : 'auto'}`, { tip: manual ? '你手动指定的模型' : '自动分配' }, manual ? '手动' : '自动')) : h('span.muted', {}, '没有可用模型')),
          h('td', {}, sel),
          h('td.muted.small', {}, manual ? '你手动指定了这个模型' : auto?.reason || ''));
      })))));
}

function providerCard(p) {
  const [cls, label, tip] = STATUS[p.status] || STATUS.missing;
  const counts = { strong: 0, balanced: 0, fast: 0 };
  for (const m of p.models) if(m.tier)counts[m.tier] = (counts[m.tier] || 0) + 1;
  const testModel = p.preferred || p.models[0]?.id;
  return h('article.provider-card', {},
    h('header', {}, h('strong', {}, p.name), h(`span.pill.${cls}`, { tip }, label)),
    h('dl.kv.small', {},
      h('dt', {}, p.local ? '地址' : '密钥'), h('dd.mono', {}, p.local ? p.base : `${p.keyMasked || ''}　${p.keyEnv}`),
      h('dt', {}, '模型'), h('dd', {}, `${p.models.length} 个：`, ['strong', 'balanced', 'fast'].filter((k) => counts[k]).map((k) => h(`span.tier.t-${k}`, { tip: TIER_TIPS[k] }, `${TIER_NAMES[k]} ${counts[k]}`))),
      p.preferred ? [h('dt', {}, '首选'), h('dd.mono', {}, p.preferred)] : null),
    p.detail ? h('p.muted.small', {}, p.detail) : null,
    h('details', {}, h('summary', { tip: '展开查看这家所有可用的对话模型和档位' }, '查看全部模型'),
      h('ul.model-list', {}, p.models.map((m) => h('li', {}, h('span.mono', {}, m.id), h(`span.tier.t-${m.tier}`, { tip: TIER_TIPS[m.tier] }, TIER_NAMES[m.tier] || '非文字模型'), m.unlisted ? h('span.muted.small', {}, '（.env 指定）') : null)))),
    h('div.inline-form', {},
      h('button.btn.sm', { type: 'button', disabled: !testModel, tip: `用 ${testModel || ''} 发一条虚构的小请求，确认真的能用（会消耗极少额度）`, onclick: async (e) => {
        e.target.disabled = true;
        try { const r = await api.testModel(p.id, testModel); toast(`${p.name} · ${r.model} 正常，${r.ms} ms`, 'ok'); } catch (err) { toast(`${p.name} 测试失败：${err.message}`, 'error', 7000); } finally { e.target.disabled = false; }
      } }, '测试')));
}

// 输出上显示“厂商 · 模型”
export function modelLabel(o) {
  if (o.demo) return '演示模拟内容，未调用模型';
  if (!o.model) return '';
  return `模型：${o.providerName || providerName(o.provider) || ''}${o.provider || o.providerName ? ' · ' : ''}${o.model}`;
}
