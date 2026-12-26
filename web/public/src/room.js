import {projectPassport} from './company-knowledge.js';
import {processDetails} from './runtime-settings.js';
import { h, icon, clear, modal, toast, fmtTime, fmtBytes, uid, confirmDialog, keepFields } from './ui.js';
import { AI_ROLES, HUMAN_ROLES, STAGES, STATUS } from '../../shared/roles.js';
import { S, on, commit, item, canEdit, linksFrom, handoffsTo, handoffsFrom } from './store.js';
import { runAgent, retry, setOutputStatus, editOutput, renderData, receivedFor } from './work.js';
import { roleBadge, STATUS_TIPS, markSeen } from './board.js';
import { timelinePane, openRetro } from './journal.js';
import {effectiveRoute} from './model-badges.js';
import {mt,openModelLibrary,verificationPill} from './model-team.js';
import { modelLabel } from './models.js';
import { t } from './i18n.js';
import { discussionList, discussionComposer } from './views.js';
import { openHandoff } from './handoff.js';
import { openSessionImport } from './views.js';

let current = null; // {id, tab, close, el}

export function openRoom(id, tab = 'conversation') {
  if (current) current.close();
  const body = h('div.room');
  const m = modal({ title: '项目房间', body, wide: true, className: 'room-modal', onClose: () => { off(); current = null; } });
  current = { id, tab, close: m.close, el: body };
  const off = on((reason) => { if (reason === 'doc' || reason === 'handoffs' || reason === 'discussions' || reason === 'sel') render(); });
  render();
}

export function closeRoom() { current?.close(); }

function render() {
  if (!current) return;
  const p = item(current.id);
  if (!p) { current.close(); toast('这个项目已不在画板上。'); return; }
  const edit = canEdit();
  const st = S.running.has(p.id) ? 'generating' : p.status || 'idle';

  const head = h('div.room-head', {},
    h('span.badge.ai.lg', { tip: AI_ROLES[p.ownerRole] ? `负责岗位：${AI_ROLES[p.ownerRole].name}。${AI_ROLES[p.ownerRole].duty}` : '还没有指定负责岗位' }, icon(AI_ROLES[p.ownerRole]?.icon || 'project', 20)),
    edit ? h('input.room-title', { value: p.title, 'aria-label': '项目名称', 'data-keep': 'title', tip: '项目名称，点击直接修改，离开输入框后保存', onchange: (e) => commit(() => { item(p.id).title = e.target.value.trim() || '未命名项目'; }) })
      : h('h3.room-title', {}, p.title),
    h('select.select', { 'aria-label': '阶段', disabled: !edit, tip: '项目所处阶段：需求与决策产出任务单，执行与协作产出成果包，验收与归档按任务单逐项检查', onchange: (e) => commit(() => { item(p.id).stage = e.target.value; }) },
      STAGES.map((s) => h('option', { value: s.id, selected: p.stage === s.id }, s.name))),
    h('select.select', { 'aria-label': '负责岗位', disabled: !edit, tip: '这个项目的主负责 AI 岗位，显示在项目卡上，也是运行时的默认岗位', onchange: (e) => commit(() => { item(p.id).ownerRole = e.target.value; }) },
      Object.values(AI_ROLES).filter((r) => r.id !== 'orchestrator').map((r) => h('option', { value: r.id, selected: p.ownerRole === r.id }, `负责：${r.name}`))),
    h('label.due-field', { tip: '截止日期：时间轴和本周跨页会用到' }, '截止', h('input.input.date', { type: 'date', value: p.due || '', disabled: !edit, 'aria-label': '截止日期', onchange: (e) => commit(() => { item(p.id).due = e.target.value || undefined; }) })),
    h(`span.pill.st-${st}`, { tip: STATUS_TIPS[st] }, st === 'generating' ? h('i.spinner') : null, STATUS[st].name),
    edit && p.stage === 'accept' ? h('button.btn', { type: 'button', tip: p.retro ? '修改收尾回顾的回答' : '回答三个回顾问题，知识归档岗位整理归档摘要时会参考', onclick: () => openRetro(p.id) }, p.retro ? '修改回顾' : '收尾回顾') : null,
    edit && linksFrom(p.id).length ? h('button.btn.primary', { type: 'button', tip: '沿连线把确认过的成果、摘要和附件交给下游项目，交接前可以预览', onclick: () => pickDownstream(p) }, icon('baton', 16), '交给下游') : null);

  const left = h('div.room-left', {},
    h('button.btn',{type:'button',onclick:()=>{closeRoom();S.projectTab='linked';S.navigate('project',p.id);}},icon('chat',16),S.lang==='en'?'Linked conversations':'关联会话'),
    h('label.lbl', { for: 'brief' }, '项目说明'),
    h('textarea.textarea', { id: 'brief', rows: 7, 'data-keep': 'brief', readOnly: !edit, tip: '需求、背景和约束。AI 岗位运行时会读取这里，离开输入框后保存', placeholder: '写下需求、背景、约束。AI 岗位会读取这里。', value: p.brief || '',
      onchange: (e) => commit(() => { item(p.id).brief = e.target.value; }) }),
    edit ? runPanel(p, st) : h('p.muted', {}, '你是审阅者：可以查看材料、留言和记录决定，不能运行 AI 或修改项目。'),
    p.status === 'failed' && p.error ? h('div.alert.bad', {}, h('strong', {}, '上次生成失败'), h('p', {}, p.error),
      edit && p.lastRun ? h('button.btn.sm', { type: 'button', tip: '用上次的岗位和指令再运行一次', onclick: () => retry(p.id) }, icon('retry', 15), `重试${AI_ROLES[p.lastRun.roleId]?.name || ''}`) : null) : null);

  const tabs = [
    ['timeline', '时间线', 0, '像日记一样按时间看这个项目发生的所有事：产出、确认、交接、决定'],
    ['conversation', '对话', (p.conversation || []).length, '给 AI 岗位的指令、AI 的回复摘要，以及导入的外部会话'],
    ['outputs', '成果', (p.outputs || []).filter((o) => o.status !== 'rejected').length, 'AI 和真人产出的任务单、成果包、验收结论和草稿，在这里确认或退回'],
    ['handoffs', '交接记录', handoffsTo(p.id).length + handoffsFrom(p.id).length, '这个项目收到和交出的交接：摘要、成果和附件，确认后不可修改'],
    ['members', '成员', (p.members || []).length, '参与这个项目的真人和 AI 岗位，以及各自的分工'],
    ['files', '附件', (p.attachments || []).length, '项目附件和交接收到的附件'],
    ['discuss', '讨论', S.discussions.filter((d) => d.project_item === p.id).length, '只看这个项目的留言和决定'],
  ];
  const tabBar = h('div.tabs', { role: 'tablist' }, tabs.map(([k, name, n, tip]) => h(`button.tab${current.tab === k ? '.on' : ''}`, {
    type: 'button', role: 'tab', tip, 'aria-selected': current.tab === k ? 'true' : 'false', onclick: () => { current.tab = k; render(); },
  }, name, n ? h('span.count', {}, n) : null)));
  if (current.tab === 'discuss') markSeen(p.id);
  const pane = h('div.tab-pane', { role: 'tabpanel' }, ({
    timeline: () => timelinePane(p.id), conversation: convPane, outputs: outputsPane, handoffs: handoffPane, members: membersPane, files: filesPane, discuss: discussPane,
  })[current.tab](p, edit));

  keepFields(current.el, () => clear(current.el, head, h('div.room-cols', {}, left, h('div.room-right', {}, tabBar, pane))));
}

function runPanel(p, st) {
  const aiMembers = (p.members || []).filter((m) => m.kind === 'ai').map((m) => m.role);
  const roles = Object.values(AI_ROLES).filter((r) => r.id !== 'orchestrator');
  const ordered = [...roles.filter((r) => aiMembers.includes(r.id)), ...roles.filter((r) => !aiMembers.includes(r.id))];
  const sel = h('select.select', { 'aria-label': '选择 AI 岗位', 'data-keep': 'role', tip: '选择这次让哪个 AI 岗位工作。七个岗位共用同一个模型接入，各有职责和输出格式' }, ordered.map((r) => h('option', { value: r.id, selected: r.id === p.ownerRole }, `${r.name}　产出${r.kind}`)));
  const ins = h('textarea.textarea', { rows: 3, placeholder: '本次指令（可选），例如：重点检查通知时效', 'data-keep': 'instruction', tip: '给这次运行的额外要求，可以不填' });
  const fail = S.demo ? h('label.check', { tip: '演示页专用：让这次运行故意失败，用来体验失败提示和重试' }, h('input', { type: 'checkbox' }), '模拟一次失败（演示重试）') : null;
  const duty = h('p.muted.small');
  const showDuty = () => { const r = AI_ROLES[sel.value]; duty.textContent = t(r.duty); };
  sel.addEventListener('change', showDuty);
  showDuty();
  return h('div.run-panel', {},
    h('label.lbl', {}, '让 AI 岗位工作'),
    sel, duty, ins, fail,
    h('button.btn.primary', {
      type: 'button', disabled: st === 'generating', tip: '让选中的 AI 岗位读取项目说明、已确认成果和收到的交接材料开始工作，结果会进入“待确认”',
      onclick: () => runAgent(p.id, sel.value, ins.value.trim(), { simulateFailure: fail?.querySelector('input').checked }),
    }, st === 'generating' ? '生成中…' : '运行'));
}

function convPane(p, edit) {
  const list = (p.conversation || []);
  return h('div', {},
    edit ? h('div.pane-actions', {}, h('button.btn.sm', { type: 'button', tip: '粘贴或上传其他 AI 工具的会话记录，自己勾选要导入哪些内容', onclick: () => openSessionImport(p.id) }, icon('import', 15), '接续外部会话')) : null,
    list.length ? h('ol.conv', {}, list.map((c) => {
      const role = AI_ROLES[c.from];
      const who = c.from === 'user' ? (c.author || '真人') : c.from === 'import' ? `导入：${c.author || '外部会话'}` : role?.name || c.from;
      return h(`li.msg${c.from === 'user' || c.from === 'import' ? '.human' : '.ai'}${c.failed ? '.failed' : ''}`, {},
        h('div.msg-meta', {}, c.from === 'user' || c.from === 'import' ? h('span.badge.human', {}, icon('person', 13)) : h('span.badge.ai', {}, icon(role?.icon || 'spark', 13)),
          h('strong', {}, who), c.to ? h('span.muted', {}, `对 ${AI_ROLES[c.to]?.name || c.to}`) : null, h('time.muted', {}, fmtTime(c.at))),
        h('div.msg-text.pre', {'data-user-content':'1'}, c.text),
        c.outputId ? h('button.link-btn', { type: 'button', tip: '切换到成果标签查看这份成果', onclick: () => { current.tab = 'outputs'; render(); } }, '查看成果') : null);
    })) : h('p.empty', {}, '还没有对话。在左侧选择 AI 岗位并运行，或接续一段外部会话。'));
}

function outputsPane(p, edit) {
  const outs = [...(p.outputs || [])].reverse();
  if (!outs.length) return h('p.empty', {}, '还没有成果。AI 岗位生成后会出现在这里，等你确认。');
  return h('div.outputs', {}, outs.map((o) => {
    const role = AI_ROLES[o.role];
    const stName = { pending: '待确认', confirmed: '已确认', rejected: '已退回' }[o.status];
    return h(`article.output.o-${o.status}`, {},
      h('header.output-head', {},
        h('span.badge.ai', {}, icon(role?.icon || 'note', 14)),
        h('div', {}, h('div.output-kind', {}, `${o.kind}`, h('span.muted', {}, `　${role?.name || '真人'}　${fmtTime(o.at)}`)),
          h('div.output-title', {'data-user-content':'1'}, o.data?.title || o.kind)),
        h(`span.pill.o-${o.status}`, { tip: { pending: '待确认：确认后才会算完成，也才能交接给下游', confirmed: '已确认：可以随交接传给下游', rejected: '已退回：不会被交接，也不会被 AI 读取' }[o.status] }, stName)),
      h('button.btn.sm',{type:'button',onclick:()=>projectPassport(p)},S.lang==='en'?'Project passport':'项目名片'),
      o.data?.summary ? h('p.output-summary', {'data-user-content':'1'}, o.data.summary) : null,
      o.demo || o.model ? h('p.muted.small', {}, modelLabel(o)) : null,
      o.meterRunId?h('button.btn.sm',{type:'button',onclick:()=>processDetails(o)},S.lang==='en'?'View process / why this model':'查看过程 / 为什么是这个模型'):null,
      h('details', { open: o.status === 'pending' }, h('summary', { tip: '展开或收起这份成果的完整内容' }, '展开全文'), o.kind === '草稿' && o.data?.content ? h('div.pre.draft', {}, o.data.content) : renderData(o.data)),
      edit && o.status === 'pending' ? h('div.output-actions', {},
        h('button.btn.sm',{type:'button',onclick:()=>editOutput(p.id,o.id)},S.lang==='en'?'Edit draft':'编辑草稿'),
        h('button.btn.primary.sm', { type: 'button', tip: '确认这份成果。确认后项目才算完成，也可以交接给下游', onclick: () => setOutputStatus(p.id, o.id, 'confirmed') }, icon('check', 15), '确认成果'),
        h('button.btn.sm', { type: 'button', tip: '不采用这份成果。退回的成果不会被交接，也不会被 AI 读取', onclick: () => setOutputStatus(p.id, o.id, 'rejected') }, '退回'),
        o.role !== 'user' ? h('button.btn.sm', { type: 'button', tip: '让同一个 AI 岗位再生成一版，旧版保留', onclick: () => runAgent(p.id, o.role, '请根据上一版重新生成') }, icon('retry', 15), '重新生成') : null) : null,
      o.decidedBy ? h('p.muted.small', {}, `${stName}：${o.decidedBy}　${fmtTime(o.decidedAt)}`) : null);
  }));
}

function handoffCard(hd, dir) {
  const other = dir === 'in' ? (hd.payload?.fromTitle || item(hd.from_item)?.title) : (hd.payload?.toTitle || item(hd.to_item)?.title);
  return h('article.handoff', {},
    h('header', {}, h('strong', {}, dir === 'in' ? `收到：来自「${other}」` : `交出：给「${other}」`), h('span.muted', {}, `${hd.created_by_name || ''}　${fmtTime(hd.created_at)}`)),
    h('p', {}, hd.summary || '（无摘要）'),
    h('div.chips', {},
      (hd.payload?.outputs || []).map((o) => h('span.chip', {}, `${o.kind}：${o.data?.title || ''}`)),
      (hd.payload?.attachments || []).map((a) => h('span.chip.file', {}, icon('attach', 12), a.name))));
}

function handoffPane(p, edit) {
  const inc = handoffsTo(p.id), out = handoffsFrom(p.id);
  return h('div', {},
    h('h4.sub', {}, `收到的交接（${inc.length}）`),
    inc.length ? inc.map((x) => handoffCard(x, 'in')) : h('p.empty', {}, '还没有上游交接给这个项目。AI 岗位只会读取这里确认过的材料。'),
    h('h4.sub', {}, `交出的交接（${out.length}）`),
    out.length ? out.map((x) => handoffCard(x, 'out')) : h('p.empty', {}, edit && linksFrom(p.id).length ? '还没有交出。点右上角“交给下游”。' : '还没有交出。'));
}

function membersPane(p, edit) {
  const list = p.members || [];
  const kind = h('select.select', { 'aria-label': '成员类型', tip: '要添加真人成员还是 AI 岗位' }, h('option', { value: 'human' }, '真人'), h('option', { value: 'ai' }, 'AI 岗位'));
  const role = h('select.select', { 'aria-label': '岗位', tip: '这个成员负责的岗位，会用对应的图标显示' });
  const person=h('select.select',{'aria-label':S.lang==='en'?'Team account':'团队账号',onchange:()=>{const member=S.members.find(m=>m.user_id===person.value);if(member)name.value=member.display_name||member.email||member.user_id;}},h('option',{value:''},S.lang==='en'?'Unlinked display name':'仅姓名展示'),S.members.map(m=>h('option',{value:m.user_id},m.display_name||m.email||m.user_id)));
  const name = h('input.input', { placeholder: '姓名，例如 林夏', 'aria-label': '姓名', tip: '真人成员的姓名' });
  const fillRoles = () => {
    const defs = kind.value === 'ai' ? Object.values(AI_ROLES).filter((r) => r.id !== 'orchestrator') : Object.values(HUMAN_ROLES);
    clear(role, defs.map((r) => h('option', { value: r.id }, r.name)));
    name.hidden = kind.value === 'ai';person.hidden=kind.value==='ai';
  };
  kind.addEventListener('change', fillRoles);
  fillRoles();
  return h('div', {},
    h('ul.members', {}, list.map((m) => {
      const def = m.kind === 'ai' ? AI_ROLES[m.role] : HUMAN_ROLES[m.role];
      return h('li', {}, roleBadge(m, 16,p), h('div', {}, h('div.member-name', {}, m.name), h('div.muted.small', {}, `${m.kind === 'ai' ? 'AI' : '真人'}　${def?.name || m.role}${m.kind === 'ai' ? `　${t(def?.duty || '')}` : ''}`)),
        m.kind==='ai'?h('div.member-model',{},h('span.mono',{'data-user-content':'1'},effectiveRoute(m.role,p)?.model||mt('Automatic','自动')),verificationPill(effectiveRoute(m.role,p)),edit?h('button.btn.sm',{type:'button',onclick:e=>openModelLibrary(e.currentTarget,{projectId:p.id,role:m.role})},mt('Change model','更换模型')):null):null,
        edit ? h('button.icon-btn', { type: 'button', 'aria-label': `移除 ${m.name}`, tip: '从项目成员里移除（不影响团队权限）', onclick: () => commit(() => { const x = item(p.id); x.members = x.members.filter((y) => y.id !== m.id); if(m.kind==='ai'&&!x.members.some(y=>y.kind==='ai'&&y.role===m.role)&&x.modelRoutes)delete x.modelRoutes[m.role]; }) }, icon('close', 15)) : null);
    })),
    edit ? h('div.inline-form', {}, kind, role, person,name, h('button.btn.sm', {
      type: 'button', tip: '把这个成员加到项目里',
      onclick: () => {
        const ai = kind.value === 'ai';
        const def = ai ? AI_ROLES[role.value] : HUMAN_ROLES[role.value];
        const nm = ai ? def.name : name.value.trim();
        if (!nm) { toast('请填写真人成员的姓名。'); return; }
        commit(() => { const x = item(p.id); x.members = [...(x.members || []), { id: uid('m_'), kind: ai ? 'ai' : 'human', role: role.value, name: nm,...(!ai&&person.value?{user_id:person.value}:{} ) }]; });
      },
    }, '添加成员')) : null,
    h('p.muted.small', {}, '项目成员用于分工展示；登录后的团队权限在右上角“团队”里管理。'));
}

function filesPane(p, edit) {
  const input = h('input', { type: 'file', multiple: true, hidden: true, onchange: async () => {
    for (const f of [...input.files]) {
      try {
        const att = await S.repo.uploadFile(S.board.id, f);
        commit(() => { const x = item(p.id); x.attachments = [...(x.attachments || []), att]; });
      } catch (e) { toast(`附件没有上传：${e.message}`, 'error', 6000); }
    }
    input.value = '';
  } });
  const own = p.attachments || [];
  const rec = receivedFor(p.id).flatMap((r) => r.attachments.map((a) => ({ ...a, via: r.fromTitle })));
  const row = (a) => h('li', {}, icon('file', 16), h('div', {}, h('div', {}, a.name), h('div.muted.small', {}, fmtBytes(a.size), a.via ? `　交接自「${a.via}」` : '')),
    h('button.btn.sm', { type: 'button', tip: S.repo?.kind === 'cloud' ? '用 5 分钟有效的私有链接打开这个文件' : '预览或下载这个文件', onclick: () => openAttachment(a) }, '打开'),
    edit && !a.via ? h('button.icon-btn', { type: 'button', 'aria-label': `移除 ${a.name}`, tip: '从项目里移除这个附件', onclick: async () => {
      if (await confirmDialog({ title: '移除附件', message: `从项目中移除「${a.name}」？已交接出去的记录不受影响。`, confirm: '移除', danger: true })) {
        commit(() => { const x = item(p.id); x.attachments = x.attachments.filter((y) => y.id !== a.id); });
      }
    } }, icon('trash', 15)) : null);
  return h('div', {},
    edit ? h('div.pane-actions', {}, input, h('button.btn.sm', { type: 'button', tip: S.repo?.kind === 'cloud' ? '上传到私有存储，只有画板成员能读取' : '保存在这台设备的浏览器里（1.5 MB 以内）', onclick: () => input.click() }, icon('upload', 15), '上传附件')) : null,
    own.length ? h('ul.files', {}, own.map(row)) : h('p.empty', {}, '项目还没有附件。'),
    rec.length ? [h('h4.sub', {}, '交接收到的附件'), h('ul.files', {}, rec.map(row))] : null,
    S.repo?.kind === 'cloud' ? h('p.muted.small', {}, '附件存放在私有存储中，只有画板成员能通过 5 分钟有效的链接打开。') : null);
}

export async function openAttachment(a) {
  try {
    const url = await S.repo.fileUrl(S.board.id, a);
    if (!url) throw new Error('找不到文件内容');
    if (url.startsWith('data:')) { previewLocal(a, url); return; }
    const link = h('a', { href: url, target: '_blank', rel: 'noopener', download: a.name });
    document.body.append(link);
    link.click();
    link.remove();
  } catch (e) {
    toast(`无法打开附件：${e.message}`, 'error', 6000);
  }
}

// 本机模式的附件直接在页面里预览（嵌入式页面里下载链接可能不可用）
function previewLocal(a, url) {
  const mime = a.mime || url.slice(5, url.indexOf(';'));
  let body;
  if (mime.startsWith('image/')) body = h('img', { src: url, alt: a.name, style: { maxWidth: '100%' } });
  else if (mime.startsWith('text/') || /\.(md|txt|csv|json)$/i.test(a.name)) {
    const bytes = Uint8Array.from(atob(url.split(',')[1] || ''), (c) => c.charCodeAt(0));
    body = h('pre.body-text', {}, new TextDecoder().decode(bytes));
  } else body = h('p.muted', {}, '这种文件不能在页面里预览。');
  modal({ title: a.name, wide: true, body: h('div', {}, body, h('p.muted.small', {}, `${fmtBytes(a.size)}　保存在这台设备的浏览器里`), h('a.btn.sm', { href: url, download: a.name, tip: '把文件下载到电脑（嵌入在其他页面里时可能不可用）' }, '下载')) });
}

function discussPane(p) {
  return h('div.discuss-in-room', {}, discussionList(p.id), discussionComposer(p.id));
}

function pickDownstream(p) {
  const links = linksFrom(p.id).filter((l) => item(l.to)?.type === 'project');
  if (links.length === 1) { openHandoff(links[0].id); return; }
  modal({
    title: '交给哪个下游？',
    body: h('div.pick-list', {}, links.map((l) => h('button.btn', { type: 'button', tip: `交给「${item(l.to).title}」`, onclick: (e) => { e.target.closest('.modal-wrap').remove(); openHandoff(l.id); } }, item(l.to).title))),
  });
}
