export const ROUND_TABLE_ROLES = ['analyst', 'planner', 'maker', 'coordinator', 'reviewer', 'archivist'];
const SIGNALS = [
  [/需求|任务单|范围|用户|目标|requirement|brief|task.?sheet|scope|audience|user need/i, {analyst: 8, planner: 3}, 'requirements'],
  [/风险|隐患|假设|risk|assumption/i, {planner: 7, reviewer: 6, analyst: 4}, 'risk'],
  [/计划|拆分|排期|时间|里程碑|分工|plan|schedule|milestone|deadline|break.?down|split|priorit/i, {planner: 8, coordinator: 4, maker: 3}, 'planning'],
  [/制作|实现|代码|页面|设计|文案|交付|implement|code|build|design|copywrit|deliverable/i, {maker: 8, reviewer: 4, planner: 3}, 'production'],
  [/验收|检查|核对|证据|标准|测试|acceptance|review|check|evidence|criteria|test/i, {reviewer: 9, analyst: 4, maker: 3}, 'acceptance'],
  [/进度|阻塞|依赖|下一步|谁来|跟进|progress|blocker|dependenc|next step|who.*do|follow.?up/i, {coordinator: 8, planner: 5}, 'coordination'],
  [/归档|复盘|经验|知识|总结|archive|retro|lesson|knowledge|summar/i, {archivist: 9, reviewer: 3, coordinator: 3}, 'archive'],
];
export function matchParticipants({topic = '', project, available = ROUND_TABLE_ROLES} = {}) {
  const pool = ROUND_TABLE_ROLES.filter(r => available.includes(r));
  const scores = Object.fromEntries(pool.map(r => [r, 0]));
  const reasons = Object.fromEntries(pool.map(r => [r, []]));
  const add = (role, score, reason) => { if (!(role in scores)) return; scores[role] += score; if (reason && !reasons[role].includes(reason)) reasons[role].push(reason); };
  for (const [pattern, weights, reason] of SIGNALS) if (pattern.test(topic)) for (const [r, n] of Object.entries(weights)) add(r, n, reason);
  const context = `${project?.title || ''} ${project?.brief || ''}`;
  const relevance = {};
  for (const [pattern, weights] of SIGNALS) if (pattern.test(context)) for (const [r, n] of Object.entries(weights)) relevance[r] = (relevance[r] || 0) + n / 8;
  // A long project brief must not overwhelm the user's current question.
  for (const [r, n] of Object.entries(relevance)) add(r, Math.min(.75, n), 'context');
  add(project?.ownerRole, 1, 'responsibility');
  const stageRoles = {req: ['analyst', 'planner'], exec: ['maker', 'coordinator'], accept: ['reviewer', 'archivist']};
  for (const r of stageRoles[project?.stage] || []) add(r, 1, 'stage');
  if ((project?.outputs || []).some(o => o.status === 'confirmed' && o.role === 'maker')) add('reviewer', 1, 'evidence');
  const explicitAll = /全员|所有.*(?:AI|岗位)|all (?:roles|agents|participants)/i.test(topic);
  const sorted = [...pool].sort((a, b) => scores[b] - scores[a] || pool.indexOf(a) - pool.indexOf(b));
  let roles = explicitAll ? sorted : sorted.filter(r => scores[r] >= 3).slice(0, 4);
  if (roles.length < Math.min(2, pool.length)) {
    if (!roles.length && !project) { add('analyst', 1, 'clarify'); add('planner', 1, 'planning'); }
    for (const r of [...pool].sort((a, b) => scores[b] - scores[a] || pool.indexOf(a) - pool.indexOf(b))) {
      if (roles.length >= Math.min(2, pool.length)) break;
      if (!roles.includes(r)) { roles.push(r); if (!reasons[r].length) reasons[r].push('complement'); }
    }
  }
  return {roles, reasons, scores};
}
export function nextSpeaker({pending, topic, project, transcript = []}) {
  const last = transcript.filter(x => !x.failed).at(-1);
  if (last?.nextRole && pending.includes(last.nextRole)) return {role: last.nextRole, reason: 'handoff'};
  const plan = matchParticipants({topic: `${topic} ${last?.text || ''}`, project, available: pending});
  return {role: plan.roles[0] || pending[0], reason: last ? 'response' : 'topic'};
}
export function discussionAccess({demo, hosted, user, cloudBoard, paired, scopes = []}) {
  if (demo) return null;
  if (hosted && !user) return 'login';
  if (hosted && !cloudBoard) return 'cloud';
  if (!paired || !scopes.some(s => (typeof s === 'string' ? s : s.id) === 'model:invoke')) return 'authorize';
  return null;
}
export const blocksDiscussion = error => [401, 403, 429].includes(error?.status) || ['relay_unpaired', 'relay_scope'].includes(error?.code);

// Every selected role speaks at most once per round; a nomination cannot create a loop or expand the roster.
export async function conductDiscussion({topic, who, rounds = 1, auto = true, project, transcript = [], turn, summarize, stopped = () => false, onUpdate = () => {}}) {
  const unavailable = new Set();
  rounds=Math.max(1,Math.min(3,rounds));
  const update = state => onUpdate({...state, transcript});
  for (let round = 1; round <= rounds; round++) {
    const pending = [...new Set(who)].filter(r => ROUND_TABLE_ROLES.includes(r) && !unavailable.has(r));
    while (pending.length && !stopped()) {
      const selected = auto ? nextSpeaker({pending, topic, project, transcript}) : {role: pending[0], reason: 'manual'};
      const role = selected.role;
      pending.splice(pending.indexOf(role), 1);
      update({status: 'speaking', speaking: role, round, reason: selected.reason});
      try { const contribution=await turn({role, round, rounds, transcript: transcript.filter(x => !x.failed)});transcript.push({...contribution,round});update({status:'contributed',round}); }
      catch (error) {
        transcript.push({role, text: error.message, failed: true});
        unavailable.add(role);
        if (blocksDiscussion(error)) { update({status: 'blocked', error}); return {transcript, error}; }
      }
    }
    if (stopped()) { update({status: 'stopped'}); return {transcript, stopped: true}; }
    const current=transcript.filter(x=>x.round===round&&!x.failed);if(current.length>=2&&current.slice(-2).every(x=>x.settled||x.noAddition)){update({status:'settled',round});break;}
  }
  const successful = transcript.filter(x => !x.failed);
  if (!successful.length) { update({status: 'empty'}); return {transcript}; }
  update({status: 'summarizing'});
  try {
    const summary = await summarize(successful);
    if (stopped()) { update({status: 'stopped'}); return {transcript, stopped: true}; }
    update({status: 'done', summary}); return {transcript, summary};
  } catch (error) { update({status: blocksDiscussion(error) ? 'blocked' : 'failed', error}); return {transcript, error}; }
}
