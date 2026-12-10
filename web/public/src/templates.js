// 新建画板时可选的模板。每个模板都是“三段接力 + 统筹台 + 说明笔记”，内容全部虚构。
import { uid } from './ui.js';
import { newProject, newNote, EMPTY_DOC } from './store.js';

const M = (kind, role, name) => ({ id: uid('m_'), kind, role, name });

function threeStage({ titles, briefs, people, labels, tip }) {
  const [a, b, c] = titles;
  const req = newProject({ x: 40, y: 120, title: a, stage: 'req', ownerRole: 'analyst', brief: briefs[0],
    members: [M('human', 'pm', people[0]), M('ai', 'analyst', '业务分析'), M('ai', 'planner', '项目计划')] });
  const exec = newProject({ x: 420, y: 120, title: b, stage: 'exec', ownerRole: 'maker', brief: briefs[1],
    members: [M('human', people[1][1], people[1][0]), M('ai', 'maker', '交付制作'), M('ai', 'coordinator', '协作跟进')] });
  const acc = newProject({ x: 800, y: 120, title: c, stage: 'accept', ownerRole: 'reviewer', brief: briefs[2],
    members: [M('human', 'approver', people[2]), M('ai', 'reviewer', '独立验收'), M('ai', 'archivist', '知识归档')] });
  const hub = { id: uid('hub_'), type: 'hub', x: 420, y: 390, w: 268, title: '统筹台', outputs: [], conversation: [] };
  return {
    schema: 1,
    settings: { paper: 'dot', accent: 'cobalt' },
    items: [
      newNote({ x: 40, y: 20, w: 300, h: 70, text: '需求与决策\n产出任务单，真人拍板范围。', tape: 'blue' }),
      newNote({ x: 420, y: 20, w: 300, h: 70, text: '执行与协作\n产出成果包，协作跟进盯阻塞。', tape: 'green' }),
      newNote({ x: 800, y: 20, w: 300, h: 70, text: '验收与归档\n按任务单逐项检查并给出结论。', tape: 'pink' }),
      newNote({ x: 40, y: 390, w: 320, h: 120, text: tip }),
      req, exec, acc, hub,
    ],
    links: [
      { id: uid('l_'), from: req.id, to: exec.id, label: labels[0] },
      { id: uid('l_'), from: exec.id, to: acc.id, label: labels[1] },
    ],
  };
}

const TIP = '试试看：双击左边项目卡 → 运行业务分析 → 确认任务单 → 点连线上的“待交接” → 预览后交给下游。按 Ctrl+K 打开命令面板。';

export const TEMPLATES = [
  { id: 'blank', name: '空白画板', desc: '什么都没有，从零开始摆放', build: () => ({ ...EMPTY_DOC(), settings: { paper: 'dot', accent: 'cobalt' } }) },
  {
    id: 'demo', name: '图书角预约（演示）', desc: '虚构的社区图书角预约，三段接力的完整示例',
    build: () => threeStage({
      titles: ['需求与决策：图书角预约', '执行与协作：预约页与提醒', '验收与归档：上线前检查'],
      briefs: [
        '虚构项目「青柠社区」想让居民在线预约图书角的借阅时段。每个时段最多 6 人，可以提前 3 天预约。预约成功后居民要收到提醒。管理员要能看到当天的预约名单。首版不做支付和会员。',
        '依据收到的任务单和计划，产出预约页说明、提醒文案和管理员名单页说明。',
        '对照原任务单逐项检查成果包，给出结论；通过后整理归档摘要。',
      ],
      people: ['林夏', ['周屿', 'engineer'], '唐棠'], labels: ['任务单 + 计划', '成果包 + 任务单'], tip: TIP,
    }),
  },
  {
    id: 'product', name: '产品需求', desc: '从需求评审、设计开发到上线验收',
    build: () => threeStage({
      titles: ['需求评审：新功能', '设计与开发：新功能', '上线验收：新功能'],
      briefs: ['写下要解决的用户问题、目标用户和成功标准。', '依据任务单完成设计稿和开发说明。', '按任务单逐项验收，记录上线结论和遗留问题。'],
      people: ['产品负责人', ['设计师', 'designer'], '审阅人'], labels: ['任务单', '成果包 + 任务单'], tip: TIP,
    }),
  },
  {
    id: 'event', name: '活动策划', desc: '方案决策、物料执行、复盘归档',
    build: () => threeStage({
      titles: ['活动方案：确定目标与预算', '物料与执行：海报、报名、现场', '活动复盘：效果与经验'],
      briefs: ['写下活动目标、人数、预算上限和日期。', '依据方案准备海报文案、报名表和现场流程。', '对照方案检查执行情况，整理复盘和可复用物料。'],
      people: ['活动负责人', ['运营', 'ops'], '审阅人'], labels: ['活动方案', '执行记录 + 方案'], tip: TIP,
    }),
  },
  {
    id: 'hiring', name: '招聘流程', desc: '岗位定义、筛选面试、录用决定',
    build: () => threeStage({
      titles: ['岗位定义：职责与要求', '筛选与面试：候选人评估', '录用决定：结论与入职准备'],
      briefs: ['写下岗位职责、必须条件、加分项和评估标准。', '依据岗位定义整理面试题和评估记录（只用虚构候选人）。', '对照评估标准给出录用结论，整理入职准备清单。'],
      people: ['用人经理', ['招聘专员', 'ops'], '审阅人'], labels: ['岗位定义', '评估记录 + 标准'], tip: TIP,
    }),
  },
  {
    id: 'content', name: '内容发布', desc: '选题、写作排版、审核发布',
    build: () => threeStage({
      titles: ['选题：主题与读者', '写作与排版：初稿到定稿', '审核与发布：检查与归档'],
      briefs: ['写下主题、目标读者、核心观点和篇幅。', '依据选题单完成初稿、配图说明和排版。', '对照选题单逐项检查，确认后发布并归档。'],
      people: ['主编', ['作者', 'designer'], '审稿人'], labels: ['选题单', '定稿 + 选题单'], tip: TIP,
    }),
  },
];

export const demoDoc = () => TEMPLATES.find((t) => t.id === 'demo').build();
