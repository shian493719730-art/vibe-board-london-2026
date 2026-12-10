// AI 圆桌：不再是一个人对一个模型的聊天框，而是一桌 agent。
// 每个座位是一个岗位，用它自己分到的模型（可能是 GPT、Claude、DeepSeek……），轮流发言、点名回应，最后统筹总结。
import { h, icon, clear, modal, toast } from './ui.js';
import { AI_ROLES } from '../../shared/roles.js';
import { S, emit, item, projects, canEdit } from './store.js';
import { api } from './api.js';
import { buildContext } from './work.js';
import { ROLE_COLOR, modelOf } from './agents-ui.js';
import { t } from './i18n.js';

const SEATS = ['analyst', 'planner', 'maker', 'coordinator', 'reviewer', 'archivist'];
const DEFAULT = ['planner', 'maker', 'reviewer', 'coordinator'];
const TOPICS = ['这份任务单还有什么风险？', '怎么拆分最省时间？', '验收标准够不够严？', '下一步谁来做什么？'];
const STANCE_CLS = { 赞同: 'ok', 补充: 'muted', 反对: 'bad', 提问: 'warn' };

export function openRoundtable(projectId) {
  const pid = projectId || [...S.sel].find((id) => item(id)?.type === 'project') || projects()[0]?.id || null;
  const topic = h('textarea.textarea', { rows: 2, maxlength: 600, 'aria-label': '讨论的问题', placeholder: '想让 AI 团队讨论什么？', value: t(TOPICS[0]), tip: '圆桌要讨论的问题，越具体越好' });
  const proj = h('select.select', { 'aria-label': '围绕哪个项目', tip: '参与者会读取这个项目的说明、已确认成果和收到的交接' },
    h('option', { value: '' }, '不针对具体项目'), projects().map((p) => h('option', { value: p.id, selected: p.id === pid }, p.title)));
  const rounds = h('select.select', { 'aria-label': '轮数', tip: '每位参与者发言几轮；轮数越多讨论越深，花的时间和额度也越多' },
    [1, 2, 3].map((n) => h('option', { value: n, selected: n === 2 }, `${n} 轮`)));
  const seats = SEATS.map((r) => h('label.seat-pick', { tip: `${AI_ROLES[r].name}：${t(AI_ROLES[r].duty)}${modelOf(r) ? `（${modelOf(r)}）` : ''}`, style: { '--rc': ROLE_COLOR[r] } },
    h('input', { type: 'checkbox', value: r, checked: DEFAULT.includes(r) }),
    h('span.agent-face', {}, icon(AI_ROLES[r].icon, 16)), h('span', {}, AI_ROLES[r].name), modelOf(r) ? h('span.agent-model', {}, modelOf(r)) : null));
  modal({
    title: 'AI 圆桌',
    wide: true,
    body: h('div.form', {},
      h('p.muted', {}, '几个 AI 岗位围坐一桌，各用自己分到的模型，轮流发言、点名回应、提出反对。最后由跨项目统筹总结共识、分歧和建议的决定。'),
      h('label.lbl', {}, '讨论的问题'), topic,
      h('div.chips', {}, TOPICS.map((x) => h('button.chip.quick-q', { type: 'button', tip: '用这个问题', onclick: () => { topic.value = t(x); } }, x))),
      h('label.lbl', {}, '谁来参加'), h('div.seat-picks', {}, seats),
      h('div.inline-form', {}, proj, rounds)),
    actions: [{ label: '取消' }, {
      label: '开始讨论', primary: true, tip: '按顺序请每位参与者发言，过程会实时显示',
      onClick: () => {
        const who = seats.map((s) => s.querySelector('input')).filter((i) => i.checked).map((i) => i.value);
        if (who.length < 2) { toast('至少选两位参与者，才有讨论。'); return false; }
        if (!topic.value.trim()) { toast('先写下要讨论的问题。'); return false; }
        run({ topic: topic.value.trim(), who, rounds: Number(rounds.value), pid: proj.value || null });
      },
    }],
  });
}

function seatPos(i, n) {
  const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
  return { left: `${50 + 40 * Math.cos(a)}%`, top: `${50 + 38 * Math.sin(a)}%` };
}

function run({ topic, who, rounds, pid }) {
  const transcript = [];
  let summary = null;
  let speaking = null;
  let status = '';
  let stopped = false;
  const ctx = pid ? (() => { const c = buildContext(pid, 'planner', ''); delete c.instruction; return c; })() : null;
  const table = h('div.rt-table');
  const log = h('ol.rt-log', { 'aria-live': 'polite' });
  const foot = h('div.rt-foot');
  const stop=h('button.btn',{type:'button',tip:'停止后续轮次；当前请求完成后保留已有发言',onclick:()=>{stopped=true;status=t('已停止，已有发言保留');speaking=null;draw();}},'停止讨论');
  const body = h('div.rt', {}, h('div.rt-left', {}, table), h('div.rt-right', {}, h('div.rt-topic', {}, h('span.muted.small', {}, '讨论'), h('strong', {}, topic), stop), log, foot));
  const m = modal({ title: 'AI 圆桌', wide: true, className: 'rt-modal', body, onClose: () => { stopped = true; } });

  const draw = () => {
    const last = speaking ? null : transcript[transcript.length - 1];
    clear(table,
      h('div.rt-board', {}, h('span.rt-center', {}, speaking ? `${AI_ROLES[speaking].name} ${t('正在想…')}` : last ? `${last.name}：${last.text}` : t('准备开始'))),
      who.map((r, i) => {
        const said = [...transcript].reverse().find((x) => x.role === r);
        return h(`div.rt-seat${speaking === r ? '.speaking' : ''}`, { style: { ...seatPos(i, who.length), '--rc': ROLE_COLOR[r] }, tip: `${AI_ROLES[r].name}${said?.providerName ? `（${said.providerName} · ${said.model}）` : modelOf(r) ? `（${modelOf(r)}）` : ''}` },
          h('span.agent-face.lg', {}, icon(AI_ROLES[r].icon, 20)),
          h('span.rt-name', {}, AI_ROLES[r].name),
          h('span.agent-model', {}, said?.model ? `${(said.providerName || '').split(' ')[0]} · ${said.model}`.slice(0, 26) : modelOf(r) || ''),
          said ? h(`span.verdict.${STANCE_CLS[said.stance] || 'muted'}`, {}, said.stance) : null);
      }));
    clear(log, transcript.map((x) => h('li.rt-turn', { style: { '--rc': ROLE_COLOR[x.role] || '#2445d4' } },
      h('div.rt-turn-head', {}, h('span.agent-face', {}, icon(AI_ROLES[x.role]?.icon || 'spark', 13)), h('strong', {}, x.name),
        h(`span.verdict.${STANCE_CLS[x.stance] || 'muted'}`, {}, x.stance), x.to ? h('span.muted.small', {}, `→ ${t(x.to)}`) : null,
        h('span.muted.small.rt-model', {}, x.demo ? t('演示模拟') : `${x.providerName || ''} · ${x.model || ''}`)),
      h('p', {}, x.text))),
    speaking ? h('li.rt-turn.typing', {}, h('i.spinner'), `${AI_ROLES[speaking].name} ${t('正在想…')}`) : null);
    log.scrollTop = log.scrollHeight;
    clear(foot,
      status ? h('p.muted.small', {}, status) : null,
      summary ? h('article.rt-summary', {},
        h('h4', {}, '统筹总结'),
        summary.consensus?.length ? [h('div.field-k', {}, '共识'), h('ul', {}, summary.consensus.map((x) => h('li', {}, x)))] : null,
        summary.disagreements?.length ? [h('div.field-k', {}, '分歧'), h('ul', {}, summary.disagreements.map((x) => h('li', {}, x)))] : null,
        summary.decision ? [h('div.field-k', {}, '建议记录的决定'), h('p', {}, summary.decision)] : null,
        summary.next_steps?.length ? [h('div.field-k', {}, '下一步'), h('ul', {}, summary.next_steps.map((x) => h('li', {}, typeof x === 'string' ? x : `${x.action}（${x.owner}）`)))] : null) : null,
      summary ? h('div.inline-form', {},
        h('button.btn.primary', { type: 'button', tip: '把这场圆桌的总结存进讨论；有建议的决定时记为一条“决定”', onclick: () => save() }, '存到讨论'),
        h('button.btn', { type: 'button', tip: '同一批参与者再讨论一轮，会看到之前所有发言', onclick: () => { summary = null; go(1); } }, '再来一轮')) : null);
  };

  const save = async () => {
    const body1 = [`${t('AI 圆桌')}：${topic}`, summary.consensus?.length ? `${t('共识')}：${summary.consensus.join('；')}` : '', summary.disagreements?.length ? `${t('分歧')}：${summary.disagreements.join('；')}` : '',
      `${t('参与')}：${who.map((r) => AI_ROLES[r].name).join('、')}`].filter(Boolean).join('\n');
    try {
      const recs = [await S.repo.postDiscussion(S.board.id, { project_item: pid, kind: 'comment', body: body1.slice(0, 4000) })];
      if (summary.decision) recs.push(await S.repo.postDiscussion(S.board.id, { project_item: pid, kind: 'decision', body: `${t('（AI 圆桌建议）')}${summary.decision}`.slice(0, 4000) }));
      for (const r of recs) if (!S.discussions.find((d) => d.id === r.id)) S.discussions.push(r);
      emit('discussions');
      toast('已存到讨论', 'ok');
      m.close();
    } catch (e) { toast(e.message, 'error'); }
  };

  const go = async (n) => {
    for (let round = 1; round <= n && !stopped; round++) {
      for (const r of who) {
        if (stopped) return;
        speaking = r;
        status = `${t('第')} ${round}/${n} ${t('轮')}`;
        draw();
        try {
          const res = await api.rtTurn({ role: r, topic, context: ctx, transcript, round, rounds: n });
          transcript.push(res);if(stopped){draw();return;}
        } catch (e) {
          transcript.push({ role: r, name: AI_ROLES[r].name, stance: '提问', text: `${t('（这次没能发言）')}${e.message}`, failed: true });
        }
      }
    }
    if (stopped) return;
    speaking = null;
    status = t('统筹正在总结…');
    draw();
    try { summary = await api.rtSummary({ topic, transcript }); status = ''; } catch (e) { status = `${t('总结失败：')}${e.message}`; }
    draw();
  };
  draw();
  if (!canEdit()) status = t('审阅者也可以开圆桌；存到讨论会以你的名义发出。');
  go(rounds);
}
