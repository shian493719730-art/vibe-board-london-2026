import {previewRuns} from './runtime-settings.js';
import {learn} from './first-steps.js';
// AI 圆桌：不再是一个人对一个模型的聊天框，而是一桌 agent。
// 每个座位是一个岗位，用它自己分到的模型（可能是 GPT、Claude、DeepSeek……），轮流发言、点名回应，最后统筹总结。
import {watchRoundtableDirections,startActivity,logActivity,finishActivity,openActivity} from './activity.js';
import { h, icon, clear, modal, toast } from './ui.js';
import { AI_ROLES } from '../../shared/roles.js';
import { S, emit, item, projects, canEdit } from './store.js';
import { api,routeFor } from './api.js';
import { buildContext } from './work.js';
import { ROLE_COLOR, modelOf } from './agents-ui.js';
import { t } from './i18n.js';
import {mt,modelMeta} from './model-team.js';
import {effectiveRoute,modelBadge,modelGlyph} from './model-badges.js';
import {openLogin,go as navigate} from './views.js';
import {ROUND_TABLE_ROLES,matchParticipants,discussionAccess,conductDiscussion} from '../../shared/roundtable.js';

const SEATS = ROUND_TABLE_ROLES;
const DEFAULT = ['planner', 'maker', 'reviewer', 'coordinator'];
const TOPICS = ['这份任务单还有什么风险？', '怎么拆分最省时间？', '验收标准够不够严？', '下一步谁来做什么？'];
const STANCE_CLS = { 赞同: 'ok', 补充: 'muted', 反对: 'bad', 提问: 'warn' };
const WHY = {
 requirements:['Clarify requirements and scope','澄清需求与范围'],risk:['Examine risks and assumptions','检查风险与假设'],planning:['Plan work and responsibilities','规划工作与分工'],
 production:['Assess how to produce the deliverable','判断如何产出成果'],acceptance:['Check criteria and evidence','核对验收标准与证据'],coordination:['Resolve dependencies and next steps','梳理依赖与下一步'],
 archive:['Capture lessons and reusable knowledge','整理经验与可复用知识'],context:['Relevant to project materials','与项目材料相关'],responsibility:['Responsible for this project','负责当前项目'],
 stage:['Relevant to the current stage','适合当前阶段'],evidence:['Review the confirmed deliverable','检查已确认的成果'],clarify:['Clarify the question first','先澄清问题'],complement:['Add a complementary perspective','补充另一种岗位视角'],
};
function availableRoles(project,manual=false){
 if(S.demo)return SEATS;
 return SEATS.filter(role=>{const route=effectiveRoute(role,project),p=S.modelProviders?.find(p=>p.id===route?.provider),m=modelMeta(route);return p?.status==='ok'&&m?.textOutput!==false&&!!m&&(manual||m.verification?.state!=='failed');});
}
function accessState(){return {demo:S.demo,hosted:S.config.hosted,user:S.user,cloudBoard:S.repo?.kind==='cloud'&&!!S.board};}
async function accessIssue(){
 const state=accessState(),early=discussionAccess({...state,paired:true,scopes:['model:invoke']});
 if(early||S.demo)return early;
 const status=await api.relayStatus();return discussionAccess({...state,paired:status.paired,scopes:status.scopes});
}
function gateMessage(kind){
 return kind==='login'?mt('Sign in to your team space before starting a discussion.','请先登录团队空间，再开始讨论。'):
 kind==='cloud'?mt('Open a cloud team board before starting a discussion.','请先打开云端团队画板，再开始讨论。'):
 mt('Enable model access on the Access page before starting a discussion.','请先到授权页启用模型调用，再开始讨论。');
}
function gateNotice(kind,close){
 return h('div.alert.warn',{},h('p',{},gateMessage(kind)),h('button.btn.sm',{type:'button',onclick:()=>{if(kind==='login')openLogin();else{close?.();navigate(kind==='cloud'?'board':'auth');}}},kind==='login'?mt('Sign in','登录'):kind==='cloud'?mt('Open board','打开画板'):mt('Enable model access','启用模型调用')));
}

export function openRoundtable(projectId, options={}) {
 const pid=projectId||[...S.sel].find(id=>item(id)?.type==='project')||projects()[0]?.id||null;
 const topic=h('textarea.textarea',{rows:2,maxlength:600,'aria-label':'讨论的问题',placeholder:'想让 AI 团队讨论什么？',value:options.topic||t(TOPICS[0]),tip:'圆桌要讨论的问题，越具体越好'});
 const proj=h('select.select',{'aria-label':'围绕哪个项目'},h('option',{value:''},'不针对具体项目'),projects().map(p=>h('option',{value:p.id,selected:p.id===pid},p.title)));
 const rounds=h('select.select',{'aria-label':'轮数'},(options.small?[1,2]:[1,2,3]).map(n=>h('option',{value:n,selected:n===1},`${n} 轮`)));
 const auto=h('input',{type:'checkbox',checked:true,'aria-label':mt('Auto-match speakers','自动匹配发言 AI')});
 const seats=h('div.seat-picks'),why=h('div.rt-match-reasons'),notice=h('div',{role:'status'});
 let manual=[...(options.small?DEFAULT.slice(0,3):DEFAULT)],plan,setup;
 const render=()=>{
  const project=item(proj.value),available=availableRoles(project),manualAvailable=availableRoles(project,true);
  plan=matchParticipants({topic:topic.value,project,available});
  if(options.small)plan.roles=plan.roles.slice(0,3);
  const selected=auto.checked?plan.roles:manual;
  clear(seats,SEATS.map(r=>{
   const ready=manualAvailable.includes(r);
   return h('label.seat-pick',{style:{'--rc':ROLE_COLOR[r]},tip:modelOf(r,project)||mt('No text-model route','尚无文字模型线路')},
    h('input',{type:'checkbox',value:r,checked:selected.includes(r),disabled:!ready,'aria-label':AI_ROLES[r].name,onchange:e=>{manual=selected.filter(x=>x!==r);if(e.target.checked)manual.push(r);auto.checked=false;render();}}),
    h('span.agent-face',{},icon(AI_ROLES[r].icon,16),modelBadge(r,project)),h('span',{},AI_ROLES[r].name),h('span.agent-model',{},modelOf(r,project)||mt('No route','未配置')));
  }));
  clear(why,h('strong',{},auto.checked?mt('Matched to your question','已按问题匹配'):mt('Manual participants','手动选择参与者')),
   h('ul',{},selected.map(r=>h('li',{},h('strong',{},AI_ROLES[r].name),' · ',auto.checked?(plan.reasons[r]||['complement']).slice(0,2).map(k=>mt(...WHY[k])).join(mt('; ','；')):mt('Selected by you','由你指定')))),
   !selected.length?h('p.warn-text',{},mt('No eligible text-model routes. Configure a model or change a failed project binding.','没有可用的文字模型线路，请配置模型或更换项目中失败的绑定。')):null,
   h('p.muted.small',{},mt('Matching uses topic signals, project stage and confirmed materials. It sends no API request. You can adjust the participants.','匹配依据问题线索、项目阶段和已确认材料，不发送 API 请求。你仍可调整参与者。')));
 };
 topic.addEventListener('input',render);proj.addEventListener('change',render);auto.addEventListener('change',render);render();
 setup=modal({title:'AI 圆桌',wide:true,body:h('div.form',{},
  h('p.muted',{},mt('Ask a question. Relevant AI roles join with their assigned models; a coordinator summarizes after the discussion.','提出问题，相关 AI 岗位使用各自分配的模型参加，讨论结束后由统筹总结。')),
  h('label.lbl',{},'讨论的问题'),topic,h('div.chips',{},TOPICS.map(x=>h('button.chip.quick-q',{type:'button',onclick:()=>{topic.value=t(x);render();}},x))),
  h('div.inline-form',{},proj,rounds),h('label.check',{},auto,mt('Auto-match speakers','自动匹配发言 AI')),seats,why,notice),
  actions:[{label:'取消'},{label:'开始讨论',primary:true,onClick:async e=>{
   if(!topic.value.trim()){toast('先写下要讨论的问题。');return false;}
   const busyButton=e.currentTarget;busyButton.disabled=true;
   try{
    const issue=await accessIssue();if(issue){clear(notice,gateNotice(issue,()=>setup.close()));return false;}
    const who=auto.checked?plan.roles:manual.filter(r=>availableRoles(item(proj.value),true).includes(r));
    if(options.small&&who.length>3){toast(mt('A small roundtable uses at most three roles.','小型圆桌最多三位岗位。'));return false;}
    if(!who.length){clear(notice,h('p.alert.bad',{},mt('Select at least one configured AI role.','请至少选择一位已配置模型的 AI 岗位。')));return false;}
    const count=Number(rounds.value);const jobs=Array.from({length:count},()=>who.map(role=>({role,context:proj.value?buildContext(proj.value,role,topic.value):{},route:item(proj.value)?.modelRoutes?.[role]||routeFor(role),pendingInputs:true}))).flat();jobs.push({role:'orchestrator',context:{},pendingInputs:true});if(!await previewRuns(jobs))return false;
    run({topic:topic.value.trim(),who,rounds:Number(rounds.value),pid:proj.value||null,auto:auto.checked,onUpdate:options.onUpdate,privateActivity:!!options.privateActivity});
   }catch(err){clear(notice,h('p.alert.bad',{},err.message));return false;}finally{busyButton.disabled=false;}
  }}]});
 if(!S.modelProviders&&!S.demo)api.models().then(d=>{S.modelProviders=d.providers;S.assignment=d.assignment;render();}).catch(e=>clear(notice,h('p.alert.bad',{},e.message)));
}

function seatPos(i, n) {
  const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
  return { left: `${50 + 40 * Math.cos(a)}%`, top: `${50 + 38 * Math.sin(a)}%` };
}

function run({ topic, who, rounds, pid, auto, onUpdate, privateActivity=false }) {
  const boardId=S.board?.id;
  const transcript = [];
  let summary = null;
  let speaking = null;
  let status = '';
  let stopped = false;
  const project=pid?item(pid):null;
  let failure=null,selectionReason='',executionRunId=null,unwatchDirections=()=>{};
  const table = h('div.rt-table');
  const log = h('ol.rt-log', { 'aria-live': 'polite' });
  const foot = h('div.rt-foot');
  const stop=h('button.btn',{type:'button',tip:'停止后续轮次；当前请求完成后保留已有发言',onclick:()=>{stopped=true;stop.disabled=true;status=t('已停止，已有发言保留');speaking=null;draw();}},'停止讨论');
  const intervention=h('input.input',{maxlength:1200,'aria-label':mt('Intervene in the discussion','在圆桌插话'),placeholder:mt('Add a constraint or ask two roles to debate…','补充约束，或指定两位岗位辩论……')});
  const intervene=()=>{if(!intervention.value.trim())return;const text=intervention.value.trim();transcript.push({role:'human',name:S.user?.user_metadata?.display_name||mt('You','你'),stance:mt('Human direction','真人指示'),text});intervention.value='';logActivity(executionRunId,'roundtable.intervention',mt('Human direction added','已加入真人指示'),{text});draw();};
  const body = h('div.rt', {}, h('div.rt-left', {}, table), h('div.rt-right', {}, h('div.rt-topic', {}, h('span.muted.small', {}, '讨论'), h('strong', {}, topic),h('button.btn.sm',{type:'button',onclick:()=>openActivity(executionRunId)},mt('Execution details','执行详情')), stop,h('div.inline-form',{},intervention,h('button.btn.sm',{type:'button',onclick:intervene},mt('Add direction','加入指示')))), log, foot));
  const m = modal({ title: 'AI 圆桌', wide: true, className: 'rt-modal', body, onClose: () => { stopped = true;unwatchDirections(); } });

  const draw = () => {
    const last = speaking ? null : transcript.filter(x=>!x.failed).at(-1);
    clear(table,
      h('div.rt-board', {}, h('span.rt-center', {}, speaking ? `${AI_ROLES[speaking].name} ${t('正在想…')}` : last ? `${last.name}：${last.text}` : t('准备开始'))),
      who.map((r, i) => {
        const said = [...transcript].reverse().find((x) => x.role === r);
        return h(`div.rt-seat${speaking === r ? '.speaking' : ''}`, { style: { ...seatPos(i, who.length), '--rc': ROLE_COLOR[r] }, tip: `${AI_ROLES[r].name}${said?.providerName ? `（${said.providerName} · ${said.model}）` : modelOf(r,project) ? `（${modelOf(r,project)}）` : ''}` },
          h('span.agent-face.lg', {}, icon(AI_ROLES[r].icon, 20),said?.model?modelGlyph({provider:said.provider,model:said.model},'vb-model-badge'):modelBadge(r,project)),
          h('span.rt-name', {}, AI_ROLES[r].name),
          h('span.agent-model', {}, said?.model ? `${(said.providerName || '').split(' ')[0]} · ${said.model}`.slice(0, 26) : modelOf(r,project) || ''),
          said ? h(`span.verdict.${said.failed?'bad':STANCE_CLS[said.stance] || 'muted'}`, {}, said.failed?mt('Failed','失败'):said.stance) : null);
      }));
    clear(log, transcript.filter(x=>!x.noAddition).map((x) => h('li.rt-turn', { style: { '--rc': ROLE_COLOR[x.role] || '#2445d4' } },
      h('div.rt-turn-head', {}, h('span.agent-face', {}, icon(AI_ROLES[x.role]?.icon || 'spark', 13)), h('strong', {}, x.name||AI_ROLES[x.role]?.name),
        h(`span.verdict.${x.failed?'bad':STANCE_CLS[x.stance] || 'muted'}`, {}, x.failed?mt('Failed','失败'):x.stance), x.to ? h('span.muted.small', {}, `→ ${t(x.to)}`) : null,
        h('span.muted.small.rt-model', {}, x.demo ? t('演示模拟') : `${x.providerName || ''} · ${x.model || ''}`)),
      h('p', {}, x.text))),
    speaking ? h('li.rt-turn.typing', {}, h('i.spinner'), `${AI_ROLES[speaking].name} ${t('正在想…')}`) : null);
    log.scrollTop = log.scrollHeight;
    clear(foot,
      status ? h('p.muted.small', {}, status) : null,
      speaking&&auto?h('p.muted.small',{},selectionReason):null,
      failure&&[401,403].includes(failure.status)?gateNotice(failure.status===401?'login':'authorize',()=>m.close()):null,
      summary ? h('article.rt-summary', {},
        h('h4', {}, '统筹总结'),
        summary.consensus?.length ? [h('div.field-k', {}, '共识'), h('ul', {}, summary.consensus.map((x) => h('li', {}, x)))] : null,
        summary.disagreements?.length ? [h('div.field-k', {}, '分歧'), h('ul', {}, summary.disagreements.map((x) => h('li', {}, x)))] : null,
        summary.decision ? [h('div.field-k', {}, '建议记录的决定'), h('p', {}, summary.decision)] : null,
        summary.next_steps?.length ? [h('div.field-k', {}, '下一步'), h('ul', {}, summary.next_steps.map((x) => h('li', {}, typeof x === 'string' ? x : `${x.action}（${x.owner}）`)))] : null) : null,
      summary ? h('div.inline-form', {},
        h('button.btn.primary', { type: 'button', tip: '把这场圆桌的总结存进讨论；有建议的决定时记为一条“决定”', onclick: () => save() }, '存到讨论'),
        h('button.btn', { type: 'button', tip: '同一批参与者再讨论一轮，会看到之前所有发言', onclick: () => { summary = null; stopped=false; go(1); } }, '再来一轮')) : null);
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
    try{const issue=await accessIssue();if(issue){failure={status:issue==='login'?401:403};status=gateMessage(issue);draw();return;}}catch(e){status=e.message;draw();return;}
    if(stopped)return;
    failure=null;
    unwatchDirections();executionRunId=await startActivity('roundtable',topic,pid,{localOnly:privateActivity});if(!privateActivity)unwatchDirections=await watchRoundtableDirections(executionRunId,turn=>{transcript.push(turn);draw();});await logActivity(executionRunId,'participants.matched',mt('Participants selected','已选择参与岗位'),{who,auto,rounds:n,project:project?.title});
    await conductDiscussion({topic,who,rounds:n,auto,project,transcript,stopped:()=>stopped||S.board?.id!==boardId,
      turn:({role,round,rounds,transcript})=>{
        const context=pid?buildContext(pid,role,''):null;
        if(context)delete context.instruction;
        return api.rtTurn({role,topic,context,transcript,round,rounds,participants:who,executionRunId});
      },
      summarize:transcript=>api.rtSummary({topic,transcript,route:project?.modelRoutes?.orchestrator||routeFor('orchestrator'),executionRunId}),
      onUpdate:s=>{
        speaking=s.speaking||null;failure=s.error||null;
        if(s.summary){summary=s.summary;learn('roundtable');}
        selectionReason=s.reason==='handoff'?mt('The previous speaker nominated this role to respond.','上一位发言者建议由此岗位接棒。'):mt('Matched from the question and the latest discussion.','根据问题和最新讨论匹配发言岗位。');
        status=s.status==='speaking'?`${t('第')} ${s.round}/${n} ${t('轮')}`:s.status==='summarizing'?t('统筹正在总结…'):s.status==='stopped'?t('已停止，已有发言保留'):s.status==='empty'?mt('No successful contributions. Change a model and try again.','尚无成功发言，请更换模型后重试。'):s.error?s.error.message:'';
        if(s.speaking)logActivity(executionRunId,'speaker.selected',selectionReason,{role:s.speaking,reason:s.reason,round:s.round});
        if(['done','blocked','empty','failed','stopped'].includes(s.status))finishActivity(executionRunId,s.status==='done'?'completed':s.status==='stopped'?'stopped':'failed');
        stop.disabled=['done','blocked','empty','failed','stopped'].includes(s.status);if(stop.disabled)unwatchDirections();draw();
        onUpdate?.({topic,turns:transcript,summary,status:s.status,executionRunId});
      }});
  };
  draw();
  if (!canEdit()) status = t('审阅者也可以开圆桌；存到讨论会以你的名义发出。');
  go(rounds);
}
