// 岗位、阶段与输出格式的唯一定义，服务端与网页共用。

export const STAGES = [
  { id: 'req', name: '需求与决策', product: '任务单' },
  { id: 'exec', name: '执行与协作', product: '成果包' },
  { id: 'accept', name: '验收与归档', product: '验收结论' },
];

export const STAGE_BY_ID = Object.fromEntries(STAGES.map((s) => [s.id, s]));

// AI 岗位使用共享模型目录，每个岗位可独立绑定或由策略自动分配。
export const AI_ROLES = {
  analyst: {
    id: 'analyst', name: '业务分析', stage: 'req', kind: '任务单', icon: 'analyst',
    duty: '把原始需求整理成可执行、可逐项验收的任务单。',
    does: ['写清目标、范围和不做的事', '把验收标准拆成带编号、可检查的验收项', '列出约束和需要真人拍板的问题'],
    doesNot: ['不写实现方案', '不替真人做商业决定', '不编造需求里没有的数据'],
    schema: {
      title: '任务单标题', summary: '一句话摘要', goal: '目标',
      in_scope: ['范围内'], out_of_scope: ['不做的事'],
      checklist: [{ id: 'A1', item: '可检查的验收项', method: '怎么检查' }],
      constraints: ['约束'], open_questions: ['待确认问题'],
    },
  },
  planner: {
    id: 'planner', name: '项目计划', stage: 'req', kind: '计划与分工', icon: 'planner',
    duty: '依据任务单拆出里程碑和任务，写明真人与 AI 的分工和决策点。',
    does: ['按阶段排里程碑', '每项任务指定负责类型（真人或 AI）和岗位', '列出需要拍板的决定和风险'],
    doesNot: ['不改动任务单的验收项', '不替负责人承诺日期以外的资源'],
    schema: {
      title: '计划标题', summary: '一句话摘要',
      milestones: [{ name: '里程碑', stage: '阶段', due: '时间' }],
      assignments: [{ task: '任务', owner_type: '真人|AI', owner_role: '岗位', deliverable: '交付物' }],
      decisions_needed: [{ question: '待决定事项', options: ['选项'], recommended: '建议' }],
      risks: ['风险'],
    },
  },
  maker: {
    id: 'maker', name: '交付制作', stage: 'exec', kind: '成果包', icon: 'maker',
    duty: '按收到的任务单和计划产出成果包，并标明每项成果覆盖了哪些验收项。',
    does: ['产出可直接使用的成果内容', '每项成果写明覆盖的验收项编号', '自查未覆盖的部分并说明原因'],
    doesNot: ['不自行扩大范围', '不宣布验收通过'],
    schema: {
      title: '成果包标题', summary: '一句话摘要',
      deliverables: [{ name: '成果名称', type: '类型', content: '成果正文', covers: ['A1'] }],
      self_check: [{ id: 'A1', status: '已覆盖|部分覆盖|未覆盖', note: '说明' }],
      notes_for_reviewer: ['给验收员的说明'],
    },
  },
  coordinator: {
    id: 'coordinator', name: '协作跟进', stage: 'exec', kind: '跟进记录', icon: 'coordinator',
    duty: '汇总执行进展，指出谁在等谁、哪里受阻，给出下一步。',
    does: ['逐项列出进展状态和负责人', '写清阻塞点在等谁', '给出带负责人的下一步'],
    doesNot: ['不替负责人做决定', '不修改成果内容'],
    schema: {
      title: '跟进标题', summary: '一句话摘要',
      progress: [{ item: '事项', state: '未开始|进行中|已完成|受阻', owner: '负责人' }],
      blockers: [{ issue: '阻塞', waiting_on: '在等谁', suggestion: '建议' }],
      next_steps: [{ action: '下一步', owner: '负责人', by: '时间' }],
    },
  },
  reviewer: {
    id: 'reviewer', name: '独立验收', stage: 'accept', kind: '验收结论', icon: 'reviewer',
    duty: '只依据原任务单的验收项，逐项核对成果包并给出证据和结论。',
    does: ['任务单里的每个验收项都要有判定', '判定附上来自成果包的证据', '给出总体结论和必须修复的问题'],
    doesNot: ['不参与制作或改写成果', '不新增任务单之外的验收标准', '证据不足时判为无法判断，不猜'],
    schema: {
      title: '验收结论标题', summary: '一句话摘要',
      results: [{ id: 'A1', item: '验收项', verdict: '通过|不通过|无法判断', evidence: '证据' }],
      conclusion: '通过|有条件通过|不通过',
      required_fixes: ['必须修复'], notes: ['其他说明'],
    },
  },
  archivist: {
    id: 'archivist', name: '知识归档', stage: 'accept', kind: '归档摘要', icon: 'archivist',
    duty: '把这次交付沉淀成可检索、可复用的归档摘要。',
    does: ['记录交付了什么、做了哪些决定', '提炼经验和可复用资产', '给出检索标签'],
    doesNot: ['不改写验收结论', '不记录材料里没有的事实'],
    schema: {
      title: '归档标题', summary: '一句话摘要', what_was_delivered: '交付内容',
      decisions: ['关键决定'], lessons: ['经验'],
      reusable_assets: [{ name: '资产', where: '位置', how_to_reuse: '复用方式' }],
      tags: ['标签'],
    },
  },
  orchestrator: {
    id: 'orchestrator', name: '跨项目统筹', stage: 'cross', kind: '统筹报告', icon: 'orchestrator',
    duty: '查看画板上所有项目的依赖和进展，指出风险和下一步。',
    does: ['逐个项目给出健康度', '逐条依赖说明状态', '给出带负责人的下一步'],
    doesNot: ['不进入单个项目替负责人做事', '不改动任何成果'],
    schema: {
      title: '统筹报告标题', summary: '一句话摘要',
      projects: [{ title: '项目', stage: '阶段', state: '状态', health: '正常|关注|风险' }],
      dependencies: [{ from: '上游', to: '下游', state: '已交接|等待上游|可交接', note: '说明' }],
      risks: ['风险'], next_actions: [{ action: '动作', owner: '负责人', project: '项目' }],
    },
  },
};

export const HUMAN_ROLES = {
  pm: { id: 'pm', name: '产品负责人', icon: 'pm' },
  engineer: { id: 'engineer', name: '工程师', icon: 'engineer' },
  designer: { id: 'designer', name: '设计师', icon: 'designer' },
  ops: { id: 'ops', name: '运营', icon: 'ops' },
  approver: { id: 'approver', name: '审阅人', icon: 'approver' },
};

export const STATUS = {
  idle: { name: '未开始' },
  generating: { name: '生成中' },
  pending: { name: '待确认' },
  done: { name: '完成' },
  failed: { name: '失败' },
};

// 输出里各字段的中文名，用于网页渲染。
export const FIELD_LABELS = {
  goal: '目标', in_scope: '范围内', out_of_scope: '不做的事', checklist: '验收项', constraints: '约束',
  open_questions: '待确认问题', milestones: '里程碑', assignments: '分工', decisions_needed: '待拍板的决定',
  risks: '风险', deliverables: '成果', self_check: '自查', notes_for_reviewer: '给验收员的说明',
  progress: '进展', blockers: '阻塞', next_steps: '下一步', results: '逐项结果', conclusion: '结论',
  required_fixes: '必须修复', notes: '说明', what_was_delivered: '交付内容', decisions: '关键决定',
  lessons: '经验', reusable_assets: '可复用资产', tags: '标签', projects: '项目', dependencies: '依赖',
  next_actions: '下一步', item: '事项', method: '检查方法', name: '名称', stage: '阶段', due: '时间',
  task: '任务', owner_type: '负责类型', owner_role: '岗位', deliverable: '交付物', question: '问题',
  options: '选项', recommended: '建议', type: '类型', content: '内容', covers: '覆盖验收项', status: '状态',
  note: '说明', state: '状态', owner: '负责人', issue: '问题', waiting_on: '在等', suggestion: '建议',
  action: '动作', by: '时间', verdict: '判定', evidence: '证据', where: '位置', how_to_reuse: '复用方式',
  from: '上游', to: '下游', health: '健康度', project: '项目', id: '编号', title: '标题',
};
