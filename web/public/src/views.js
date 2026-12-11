import { h, icon, clear, modal, toast, fmtTime, confirmDialog } from './ui.js';
import { AI_ROLES } from '../../shared/roles.js';
import { parseSession, parseExport } from '../../shared/logic.js';
import { S, emit, commit, item, projects, canEdit, isOwner, newProject } from './store.js';
import { api } from './api.js';
import { addDraft } from './work.js';
import { t } from './i18n.js';
import {mt} from './model-team.js';

const ROLE_NAME = { owner: '所有者', editor: '编辑者', reviewer: '审阅者' };
export const roleName = (r) => (S.lang==='en'?{owner:'Owner',editor:'Editor',reviewer:'Reviewer'}[r]:ROLE_NAME[r]) || r;

// ---------- 讨论 ----------
export function discussionList(projectId, scope) {
  const list = S.discussions.filter((d) => {
    if (projectId) return d.project_item === projectId;
    if (scope === 'board') return !d.project_item;
    if (scope && scope !== 'all') return d.project_item === scope;
    return true;
  });
  if (!list.length) return h('p.empty', {}, projectId ? '这个项目还没有留言或决定。' : '还没有讨论。留言或记录一个决定。');
  return h('ol.discussions', {}, list.map((d) => {
    const p = d.project_item ? item(d.project_item) : null;
    return h(`li.disc.${d.kind}`, {},
      h('div.disc-meta', {}, h(`span.kind-tag.${d.kind}`, {}, d.kind === 'decision' ? '决定' : '留言'), h('strong', {}, d.author_name || '成员'),
        h('time.muted', { datetime: d.created_at }, fmtTime(d.created_at)),
        !projectId ? h('span.muted', {}, p ? `项目：${p.title}` : d.project_item ? '项目已移除' : '画板') : null),
      h('div.pre', {}, d.body));
  }));
}

export function discussionComposer(fixedProject) {
  let kind = 'comment';
  const ta = h('textarea.textarea', { rows: 3, maxlength: 4000, placeholder: '写留言，或记录一个决定（谁、决定了什么、为什么）', 'aria-label': '讨论内容', 'data-keep': `disc-${fixedProject || 'board'}`, tip: '留言或决定的内容。Ctrl+Enter 发送' });
  const proj = fixedProject ? null : h('select.select', { 'aria-label': '所属项目', 'data-keep': 'disc-proj', tip: '这条留言属于哪个项目；选“整个画板”表示和具体项目无关' },
    h('option', { value: '' }, '整个画板'), projects().map((p) => h('option', { value: p.id }, p.title)));
  const segTips = { comment: '留言：普通讨论、提问或反馈', decision: '决定：记录一个拍板的结论，会被单独标出，统筹 AI 也会参考' };
  const seg = h('div.seg', { role: 'radiogroup', 'aria-label': '类型' }, [['comment', '留言'], ['decision', '决定']].map(([k, n]) =>
    h(`button.seg-btn${k === kind ? '.on' : ''}`, { type: 'button', role: 'radio', tip: segTips[k], 'aria-checked': k === kind ? 'true' : 'false', onclick: (e) => {
      kind = k;
      seg.querySelectorAll('.seg-btn').forEach((b) => { b.classList.toggle('on', b === e.currentTarget); b.setAttribute('aria-checked', b === e.currentTarget ? 'true' : 'false'); });
    } }, n)));
  const send = async () => {
    const body = ta.value.trim();
    if (!body) return;
    try {
      const rec = await S.repo.postDiscussion(S.board.id, { project_item: fixedProject || proj?.value || null, kind, body });
      if (!S.discussions.find((d) => d.id === rec.id)) S.discussions.push(rec);
      ta.value = '';
      emit('discussions');
    } catch (e) { toast(`没有发出：${e.message}`, 'error', 6000); }
  };
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send(); });
  return h('div.composer', {}, h('div.composer-row', {}, seg, proj), ta, h('div.composer-row', {}, h('span.muted.small', {}, 'Ctrl+Enter 发送'), h('button.btn.primary.sm', { type: 'button', tip: '发出留言或决定，会带上你的名字和时间，团队成员实时看到', onclick: send }, '发送')));
}

export function discussDrawer() {
  const scopeSel = h('select.select', { 'aria-label': '查看范围', tip: '筛选讨论：看全部、只看画板级，或只看某个项目' },
    h('option', { value: 'all' }, '全部讨论'), h('option', { value: 'board' }, '只看画板级'),
    projects().map((p) => h('option', { value: p.id }, `项目：${p.title}`)));
  scopeSel.value = S.discussScope || 'all';
  const listBox = h('div', {}, discussionList(null, scopeSel.value));
  scopeSel.addEventListener('change', () => { S.discussScope = scopeSel.value; clear(listBox, discussionList(null, scopeSel.value)); });
  return h('div.drawer-body', {},
    scopeSel,
    S.repo?.kind === 'cloud' ? h('p.muted.small', {}, '留言和决定会实时同步给画板成员。') : h('p.muted.small', {}, '本机模式：讨论只保存在这台设备上，登录后可与团队实时同步。'),
    listBox,
    discussionComposer());
}

// ---------- 团队 ----------
export function teamDrawer(refresh) {
  const box = h('div.drawer-body');
  if (S.repo?.kind !== 'cloud') {
    if (S.demo) {
      box.append(h('p', {}, '这是公开演示页，画板只保存在你这台设备的浏览器里，不连接团队空间。'),
        h('p.muted', {}, '在本机运行 Vibe Board 并配置 Supabase 后，这里可以邀请编辑者或审阅者、管理权限、撤回访问和查看版本记录。'));
      return box;
    }
    box.append(h('p', {}, '现在是本机模式，画板只在这台设备上。'), h('p.muted', {}, '登录团队空间后，可以邀请编辑者或审阅者、发布画板版本、实时同步讨论。'),
      S.config.supabaseUrl ? h('button.btn.primary', { type: 'button', tip: '用邮箱和密码登录或注册', onclick: () => openLogin() }, '登录团队空间') : h('p.muted.small', {}, '本机服务还没有配置 Supabase，请在 .env 中填写 SUPABASE_URL 和 SUPABASE_ANON_KEY。'));
    return box;
  }
  const role = S.board?.role;
  box.append(h('div.my-role', {}, h('span.muted', {}, '你在这张画板的权限'), h('strong', {}, roleName(role))));
  const memList = h('ul.members', {}, h('li.muted', {}, '正在读取成员…'));
  const invBox = h('div');
  const verBox = h('div');
  box.append(h('h4.sub', {}, '成员与权限'), memList);

  S.repo.members(S.board.id).then((ms) => {
    S.members = ms;
    clear(memList, ms.map((m) => h('li', {},
      h('span.badge.human', {}, icon('person', 15)),
      h('div', {}, h('div.member-name', {}, m.display_name || m.email, m.user_id === S.user?.id ? '（我）' : ''), h('div.muted.small', {}, m.email || '')),
      isOwner() && m.role !== 'owner'
        ? h('select.select.sm', { 'aria-label': '权限', tip: '修改这个成员的权限：编辑者可以修改和发布，审阅者只能查看、留言和记录决定', onchange: async (e) => {
          try { await S.repo.setRole(S.board.id, m.user_id, e.target.value); toast('权限已更新', 'ok'); refresh(); } catch (err) { toast(err.message, 'error'); }
        } }, ['editor', 'reviewer'].map((r) => h('option', { value: r, selected: m.role === r }, roleName(r))))
        : h('span.role-tag', { tip: { owner: '所有者：可以邀请、改权限、撤回访问和删除画板', editor: '编辑者：可以修改画板、运行 AI、交接和发布', reviewer: '审阅者：可以查看材料、留言和记录决定' }[m.role] }, roleName(m.role)),
      isOwner() && m.role !== 'owner' ? h('button.btn.sm.danger', { type: 'button', tip: '立即撤回这个成员对画板、讨论和附件的访问', onclick: async () => {
        if (!(await confirmDialog({ title: '撤回访问', message: `撤回 ${m.display_name || m.email} 对这张画板的访问？对方将立即无法读取画板、讨论和附件。`, confirm: '撤回', danger: true }))) return;
        try { await S.repo.revokeMember(S.board.id, m.user_id); toast('已撤回访问', 'ok'); refresh(); } catch (err) { toast(err.message, 'error'); }
      } }, '撤回') : null)));
  }).catch((e) => clear(memList, h('li.warn-text', {}, e.message)));

  if (isOwner()) {
    const roleSel = h('select.select', { 'aria-label': '邀请的权限', tip: '受邀者接受邀请后得到的权限' }, h('option', { value: 'reviewer' }, '审阅者：查看材料、留言、记录决定'), h('option', { value: 'editor' }, '编辑者：还可以修改并发布画板'));
    const mentor=h('select.select',{'aria-label':S.lang==='en'?'Human mentor':'真人导师'},S.members.filter(m=>['owner','editor'].includes(m.role)).map(m=>h('option',{value:m.user_id},m.display_name||m.email))),assignment=h('input.input',{maxlength:300,'aria-label':S.lang==='en'?'New teammate responsibility':'新成员负责什么',placeholder:S.lang==='en'?'Their first responsibility':'新成员首先负责什么'});
    const out = h('div');
    box.append(h('h4.sub', {}, '邀请成员'),h('label',{},S.lang==='en'?'Human mentor':'真人导师',mentor),assignment, h('div.inline-form', {}, roleSel, h('button.btn.primary.sm', { type: 'button', tip: '生成一次性邀请链接，24 小时内有效，只能使用一次', onclick: async () => {
      try {
        const inv = await S.repo.createInvite(S.board.id, roleSel.value,mentor.value,assignment.value);
        const link = `${location.origin}${location.pathname}#invite=${inv.token}`;
        const input = h('input.input.mono', { value: link, readOnly: true, tip: '把这个链接发给要邀请的人', onfocus: (e) => e.target.select() });
        clear(out, h('div.alert', {}, h('p', {}, `${roleName(inv.role)}邀请链接，只能使用一次，${fmtTime(inv.expires_at)} 前有效。这个链接只显示这一次。`), input,
          h('button.btn.sm', { type: 'button', tip: '复制邀请链接', onclick: async () => { try { await navigator.clipboard.writeText(link); toast('已复制', 'ok'); } catch { input.select(); toast('请手动复制选中的链接'); } } }, '复制链接')));
        loadInvites();
      } catch (e) { toast(e.message, 'error'); }
    } }, '生成邀请链接')), out, h('h4.sub', {}, '邀请记录'), invBox,
    h('button.btn.danger', { type: 'button', tip: '移除除你以外的所有成员，并作废所有未使用的邀请', onclick: async () => {
      if (!(await confirmDialog({ title: '撤回全部团队访问', message: '移除除你以外的所有成员，并作废所有未使用的邀请。画板内容保留。', confirm: '全部撤回', danger: true }))) return;
      try { const n = await S.repo.revokeAll(S.board.id); toast(`已移除 ${n} 位成员`, 'ok'); refresh(); } catch (e) { toast(e.message, 'error'); }
    } }, '撤回全部团队访问'));
    const loadInvites = () => S.repo.invites(S.board.id).then((list) => clear(invBox, list.length ? h('ul.invites', {}, list.slice(0, 12).map((i) => {
      const state = i.revoked_at ? '已撤回' : i.used_at ? `已使用 ${fmtTime(i.used_at)}` : new Date(i.expires_at) < new Date() ? '已过期' : `有效至 ${fmtTime(i.expires_at)}`;
      return h('li', {}, h('span', {}, roleName(i.role)), h('span.muted.small', {}, state),
        !i.revoked_at && !i.used_at && new Date(i.expires_at) > new Date() ? h('button.btn.sm', { type: 'button', tip: '让这个还没使用的邀请链接立即失效', onclick: async () => { await S.repo.revokeInvite(i.id); loadInvites(); } }, '作废') : null);
    })) : h('p.empty', {}, '还没有邀请。'))).catch((e) => clear(invBox, h('p.warn-text', {}, e.message)));
    loadInvites();
  }
  box.append(h('h4.sub', {}, '版本记录'), verBox);
  S.repo.versions(S.board.id).then((vs) => clear(verBox, h('ul.versions', {}, vs.map((v) => h('li', {}, h('strong', {}, `v${v.version}`), h('span', {}, v.by), h('span.muted.small', {}, fmtTime(v.created_at)), v.note ? h('span.muted.small', {}, v.note) : null)))))
    .catch((e) => clear(verBox, h('p.warn-text', {}, e.message)));
  return box;
}

// ---------- 登录 ----------
export function openLogin(onDone) {
 if(!S.config.supabaseUrl){toast('本机服务没有配置 Supabase，请在 .env 中填写后重启。','error');return;}
 let mode='email',sentTo='',phoneSentTo='',login;
 const phone=h('input.input',{type:'tel',autocomplete:'tel',placeholder:'+44…','aria-label':mt('Phone number','手机号码'),hidden:true});
 const sms=h('input.input',{inputmode:'numeric',autocomplete:'one-time-code',maxlength:10,'aria-label':mt('SMS code','短信验证码'),hidden:true});
 const email=h('input.input',{type:'email',autocomplete:'email',placeholder:'name@example.com','aria-label':'邮箱',autofocus:true});
 const pass=h('input.input',{type:'password',autocomplete:'current-password',placeholder:'至少 6 位','aria-label':'密码',hidden:true});
 const code=h('input.input.mono',{inputmode:'numeric',autocomplete:'one-time-code',maxlength:10,placeholder:mt('Email sign-in','邮箱登录'),'aria-label':mt('Email sign-in','邮箱登录'),hidden:true});
 const name=h('input.input',{placeholder:mt('Display name','显示名称'),'aria-label':'显示名称',hidden:true});
 const msg=h('p',{role:'status'});
 const modes=h('div.inline-form',{},[['phone',mt('Phone / SMS','手机 / 短信')],['email',mt('Email sign-in','邮箱登录')],['password',mt('Password','密码')],['signup',mt('Create with password','密码注册')]].map(([value,label])=>h('button.btn.sm',{type:'button',onclick:()=>{if(value==='phone'&&!S.config.authSettings?.phone){clear(msg,mt('Phone sign-in is not enabled in this Supabase project. Use email.','此 Supabase 项目尚未启用短信登录，请使用邮箱。'));return;}mode=value;email.hidden=value==='phone';phone.hidden=value!=='phone';sms.hidden=value!=='phone'||!phoneSentTo;pass.hidden=['email','phone'].includes(value);code.hidden=value!=='email'||!sentTo;name.hidden=value!=='signup';clear(msg);}},label)));
 const send=h('button.btn',{type:'button',onclick:async e=>{
  if(!email.validity.valid||!email.value.trim()){clear(msg,mt('Enter a valid email address.','请输入有效邮箱。'));return;}
  const busyButton=e.currentTarget;busyButton.disabled=true;
  try{await (await import('./cloud.js')).sendEmailCode(email.value.trim());sentTo=email.value.trim();code.hidden=false;clear(msg,mt('Check your inbox for the code or sign-in link.','请到邮箱查看验证码或登录链接。'));code.focus();}
  catch(err){clear(msg,h('span.warn-text',{},err.message));}finally{busyButton.disabled=false;}
 }},mt('Send sign-in email','发送登录邮件'));
 login=modal({title:'登录团队空间',body:h('div.form',{},modes,email,phone,send,pass,code,sms,name,msg,h('div.inline-form',{},...(S.config.authSettings?.providers||[]).map(p=>h('button.btn',{type:'button',disabled:!p.enabled,onclick:async()=>{const c=(await import('./cloud.js')).client();const r=await c.auth.signInWithOAuth({provider:p.id,options:{redirectTo:location.origin+location.pathname}});if(r.error)clear(msg,r.error.message);}},p.label))),h('p.muted.small',{},mt('Feishu / DingTalk use a configured Supabase custom OAuth/OIDC provider. Enterprise SSO requires your organization’s enabled provider; this workspace currently uses email sign-in.','飞书 / 钉钉通过 Supabase 已配置的自定义 OAuth/OIDC 接入。企业登录需组织启用对应提供商，本工作空间当前使用邮箱登录。'))),actions:[{label:'取消'},{label:'继续',primary:true,keepOpen:true,onClick:async(e,close)=>{
  const busyButton=e.currentTarget;busyButton.disabled=true;
  try{
   const cloud=await import('./cloud.js');
   if(mode==='phone'){if(!S.config.authSettings?.phone)throw Error('Phone sign-in is not enabled.');if(!/^\+[1-9]\d{7,14}$/.test(phone.value.trim()))throw Error('Use an E.164 phone number, for example +44…');const c=cloud.client();if(phoneSentTo!==phone.value.trim()){const r=await c.auth.signInWithOtp({phone:phone.value.trim()});if(r.error)throw r.error;phoneSentTo=phone.value.trim();sms.hidden=false;clear(msg,mt('Enter the SMS code.','请输入短信验证码。'));return;}const r=await c.auth.verifyOtp({phone:phoneSentTo,token:sms.value.trim(),type:'sms'});if(r.error)throw r.error;}else if(mode==='email'){
    if(!sentTo){await cloud.sendEmailCode(email.value.trim());sentTo=email.value.trim();code.hidden=false;clear(msg,mt('Open the sign-in link in your inbox. If the email includes a code, enter it here.','请打开邮件中的登录链接；如果邮件包含验证码，也可以在这里输入。'));return;}
    if(email.value.trim()!==sentTo){clear(msg,mt('Email changed. Send a new code first.','邮箱已修改，请先重新发送验证码。'));return;}
    await cloud.verifyEmailCode(sentTo,code.value.trim());
   }else if(mode==='password')await cloud.signIn(email.value.trim(),pass.value);
   else{const r=await cloud.signUp(email.value.trim(),pass.value,name.value.trim());if(r.needsConfirm){clear(msg,mt('Check your inbox to confirm the account.','请到邮箱确认账号后登录。'));return;}}
   close();onDone?.();
  }catch(err){clear(msg,h('span.warn-text',{},err.message));}finally{busyButton.disabled=false;}
 }}]});
 const hideSend=()=>{send.hidden=mode!=='email';};modes.addEventListener('click',hideSend);hideSend();
}

// ---------- Prompt 优化 ----------
export function promptView() {
  const ps = projects();
  const proj = h('select.select', { 'aria-label': '所属项目', tip: '关联一个项目后，会把项目名称和说明作为背景，帮助判断意图和选方法' }, h('option', { value: '' }, '不关联项目'), ps.map((p) => h('option', { value: p.id }, p.title)));
  const input = h('textarea.textarea.big', { rows: 8, placeholder: '粘贴要优化的 Prompt，例如：帮我写一份图书角预约功能的需求说明', 'aria-label': '原始 Prompt', value: S.promptDraft || '', tip: '要优化的原始 Prompt，原意会被保留' });
  input.addEventListener('input', () => { S.promptDraft = input.value; });
  const out = h('div.prompt-out');
  const btn = h('button.btn.primary', { type: 'button', tip: '依次识别任务意图、从能力库选方法、读取方法正文、生成优化稿' }, icon('wand', 16), '优化');
  btn.addEventListener('click', async () => {
    if (!input.value.trim()) { toast('先填写要优化的 Prompt。'); return; }
    const p = proj.value ? item(proj.value) : null;
    btn.disabled = true;
    clear(out, h('ol.steps', {}, ['识别任务意图', '选择适用的 Skill', '读取 Skill 正文', '生成优化稿'].map((s, i) => h('li.step.wait', {}, h('span.step-n', {}, i + 1), s, i === 0 ? h('i.spinner') : null))));
    try {
      const r = await api.optimize({ prompt: input.value, goal: p ? `${p.title} ${p.brief || ''}`.slice(0, 600) : '', projectTitle: p?.title || '' });
      S.lastPrompt = { r, projectId: proj.value };
      renderPromptResult(out, r, proj.value);
    } catch (e) {
      clear(out, h('div.alert.bad', {}, h('strong', {}, '优化没有完成'), h('p', {}, e.message), e.code === 'relay_unpaired' ? h('button.btn.sm', { type: 'button', tip: '到「连接与授权」输入终端里的配对码', onclick: () => go('auth') }, '去配对') : null));
    } finally { btn.disabled = false; }
  });
  if (S.lastPrompt) renderPromptResult(out, S.lastPrompt.r, S.lastPrompt.projectId);
  return h('section.page', {},
    h('header.page-head', {}, h('h2', {}, 'Prompt 优化'), h('p.muted', {}, '先识别任务意图，再从能力库选出适用的方法，读取正文后生成优化稿。结果先给你看，由你决定是否放进项目草稿。')),
    h('div.page-grid', {},
      h('div.card-pane', {}, h('label.lbl', {}, '原始 Prompt'), input, h('div.inline-form', {}, proj, btn)),
      out));
}

function renderPromptResult(out, r, projectId) {
  const it = r.intent || {};
  const optimized = h('textarea.textarea.big', { rows: 12, value: r.result?.optimized_prompt || '', 'aria-label': '优化稿', tip: '优化后的 Prompt，可以直接修改。【待确认】处需要你补充' });
  const target = h('select.select', { 'aria-label': '放入哪个项目', tip: '选择要放入草稿的项目' }, projects().map((p) => h('option', { value: p.id, selected: p.id === projectId }, p.title)));
  clear(out,
    r.demo ? h('p.alert', {}, '演示页：以下由固定规则生成，没有调用模型。在本机运行 Vibe Board 后会走真实模型。') : null,
    h('ol.steps', {},
      h('li.step.done', {}, h('span.step-n', {}, '1'), h('div', {}, h('strong', {}, '任务意图'), h('p', {}, `${it.category || ''}：${it.intent || ''}`),
        h('p.muted.small', {}, `产出：${it.deliverable || '待确认'}　给谁：${it.audience || '待确认'}`))),
      h('li.step.done', {}, h('span.step-n', {}, '2'), h('div', {}, h('strong', {}, '采用的 Skill'),
        h('ul.skill-used', {}, (r.skills || []).map((s) => h('li', {}, h('strong', {}, s.name), h('span.muted.small', {}, `　${s.id}　${s.license || ''}`), h('p.small', {}, s.reason),
          h('p.muted.small', {}, `已读取正文 ${s.bytes} 字节${s.sha256 && s.sha256 !== '演示' ? `，指纹 ${s.sha256}` : ''}${s.truncated ? '，超长部分已截断' : ''}`),
          s.url ? h('a.small', { href: s.url, target: '_blank', rel: 'noopener', tip: '在新窗口打开这份指南的开源仓库页面' }, '查看开源来源') : null))))),
      h('li.step.done', {}, h('span.step-n', {}, '3'), h('div', {}, h('strong', {}, '采用的方法'),
        h('ul', {}, (r.result?.methods || []).map((m) => h('li', {}, `${m.method}：${m.applied_as}`)))))),
    h('label.lbl', {}, '优化稿（可直接修改）'), optimized,
    (r.result?.open_questions || []).length ? h('div.alert.warn', {}, h('strong', {}, '还待确认'), h('ul', {}, r.result.open_questions.map((q) => h('li', {}, q)))) : null,
    (r.result?.assumptions || []).length ? h('details', {}, h('summary', { tip: '优化时替你做的假设，不对的话请在优化稿里改掉' }, '做出的假设'), h('ul', {}, r.result.assumptions.map((q) => h('li', {}, q)))) : null,
    (r.result?.changes || []).length ? h('details', {}, h('summary', { tip: '和原稿相比改了哪些地方' }, '主要改动'), h('ul', {}, r.result.changes.map((q) => h('li', {}, q)))) : null,
    h('div.inline-form', {},
      h('button.btn', { type: 'button', tip: '复制优化稿', onclick: async () => { try { await navigator.clipboard.writeText(optimized.value); toast('已复制', 'ok'); } catch { optimized.select(); } } }, '复制'),
      projects().length && canEdit() ? [target, h('button.btn.primary', { type: 'button', tip: '放进所选项目的成果里，状态为待确认，由你决定是否采用', onclick: () => {
        addDraft(target.value, 'Prompt 优化稿', optimized.value, { summary: `采用 ${(r.skills || []).map((s) => s.name).join('、')}`, data: { open_questions: r.result?.open_questions || [] } });
        toast(`已放入「${item(target.value)?.title}」的草稿，等待确认`, 'ok');
      } }, '放入项目草稿')] : h('span.muted.small', {}, canEdit() ? '画板上还没有项目。' : '审阅者不能修改项目草稿。')));
}

// ---------- 能力库 ----------
export function libraryView() {
  const q = h('input.input', { type: 'search', placeholder: '搜索：验收、任务单、frontend…', 'aria-label': '搜索能力库', value: S.libQ || '', tip: '按名称或说明筛选指南' });
  const proj = h('select.select', { 'aria-label': '按项目目标推荐', tip: '选择一个项目，按它的名称和说明给指南排序，最相关的排在前面' }, h('option', { value: '' }, '按项目目标推荐…'), projects().map((p) => h('option', { value: p.id }, p.title)));
  const list = h('div.skill-list', {}, h('p.muted', {}, '正在读取能力库…'));
  const meta = h('div.muted.small');
  const load = async () => {
    const p = proj.value ? item(proj.value) : null;
    S.libQ = q.value;
    try {
      const r = await api.skills(q.value.trim(), p ? `${p.title} ${p.brief || ''}` : '');
      meta.textContent = t(`共 ${r.skills.length} 条　来源 ${r.sources.length} 个　目录更新于 ${r.updatedAt ? fmtTime(r.updatedAt) : '从未'}`);
      const rows = r.results;
      clear(list, rows.length ? rows.map((s) => {
        const src = r.sources.find((x) => x.id === s.sourceId);
        return h('article.skill', {},
          h('header', {}, h('strong', {}, (S.lang === 'en' && s.titleEn) || s.title || s.name), s.score ? h('span.score', { tip: '和搜索词或项目目标的匹配分，越高越相关' }, s.score) : null),
          h('p.small', {}, (S.lang === 'en' && s.descriptionEn) || s.description),
          h('div.skill-meta', {}, h('span.chip', { tip: '这份指南来自哪里' }, (S.lang === 'en' && src?.nameEn) || src?.name || s.sourceId), h('span.chip', { tip: '这份指南的许可证' }, s.license || '许可证未知'),
            s.url ? h('a.small', { href: s.url, target: '_blank', rel: 'noopener', tip: '在新窗口打开开源仓库里的原始页面' }, '开源来源') : h('span.muted.small', { tip: '随 Vibe Board 提供的内置指南' }, s.path),
            h('button.btn.sm', { type: 'button', tip: '读取并显示这份指南的完整正文', onclick: () => showBody(s) }, '读取正文')));
      }) : h('p.empty', {}, '没有匹配的条目，换个关键词试试。'));
    } catch (e) { clear(list, h('div.alert.bad', {}, e.message)); }
  };
  let searchTimer;
  q.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(load, 250); });
  proj.addEventListener('change', load);
  load();
  return h('section.page', {},
    h('header.page-head', {}, h('h2', {}, '能力库'), h('p.muted', {}, '可复用的方法指南。内置条目随 Vibe Board 提供；开源来源只收录带开源许可证的指南，并保留原始链接。')),
    h('div.inline-form', {}, q, proj, h('button.btn', { type: 'button', tip: '从开源来源下载最新指南并更新本机目录，执行前需要你确认', onclick: refreshCatalog }, icon('retry', 15), '更新目录')),
    meta, list);
}

async function showBody(s) {
  const pre = h('pre.body-text', {}, '正在读取…');
  modal({ title: s.title || s.name, wide: true, body: h('div', {}, s.url ? h('p.small', {}, '来源：', h('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.url), `　${s.license || ''}`) : null, pre) });
  try { const b = await api.skillBody(s.id); pre.textContent = b.text; } catch (e) { pre.textContent = t(e.message); }
}

async function refreshCatalog() {
  if (S.demo) { toast('演示页不能写入本机目录。请在本机运行 Vibe Board 后更新。', 'error', 6000); return; }
  try {
    const c = await api.requestConfirm('skills:refresh');
    const ok = await confirmDialog({ title: '确认更新能力库目录', message: h('div', {}, h('p', {}, '这个操作会：'), h('p.pre', {}, c.detail), h('p.muted.small', {}, '确认后才会执行；不确认会自动作废。')), confirm: '确认并更新' });
    const d = await api.decide(c.id, ok);
    if (!ok) { toast('已取消'); return; }
    toast('正在下载开源指南…');
    const r = await api.refreshSkills(d.ticket);
    const lines = r.report.map((x) => (x.error ? `${x.source}：失败，${x.error}` : `${x.source}：收录 ${x.added} 条${x.skipped?.length ? `，跳过 ${x.skipped.length} 条（${x.skipped.map((k) => `${k.name}：${k.reason}`).join('；')}）` : ''}`));
    modal({ title: '目录已更新', body: h('ul', {}, lines.map((l) => h('li', {}, l))) });
    go('library');
  } catch (e) {
    toast(e.message, 'error', 7000);
    if (e.code === 'relay_unpaired' || e.code === 'relay_scope') go('auth');
  }
}

// ---------- 连接与授权 ----------
export function authView() {
  const supa = h('section.auth-card');
  const relayBox = h('section.auth-card');
  const oa = h('section.auth-card');
  const browserRelay=h('section.auth-card');
  import('./computer.js').then(({companionStatus,openComputer})=>{const draw=()=>{const d=companionStatus();clear(browserRelay,h('header.auth-head',{},icon('globe',20),h('h3',{},mt('Local browser relay','本机网页接力'))),h('p',{},d.connected?mt('Connected to this board','已连接当前画板'):mt('Not connected','未连接')),h('p.muted',{},mt('Choose a 30-minute scope in the companion: the isolated test browser, or the selected Codex conversation for real tasks and its keyboard/mouse tools. Imported material is selected manually.','在伴侣窗口选择 30 分钟范围：独立测试浏览器，或指定 Codex 会话的真实任务与键鼠工具；接续材料由本人选择。')),d.connected?h('p.muted.small',{},mt('Expires: ','有效至：')+fmtTime(d.expiresAt)):null,h('button.btn',{type:'button',onclick:()=>openComputer()},mt('Open computer controls','打开网页控制')),h('p.muted.small',{},mt('Connect and disconnect in the local companion window. Final submissions stop for confirmation.','在本机伴侣窗口连接或撤回授权。最终提交前会停下来等待确认。')));};draw();window.addEventListener('focus',draw,{once:true});});
  renderSupa(supa);
  renderRelay(relayBox);
  renderOpenAI(oa);
  return h('section.page', {},
    h('header.page-head', {}, h('h2', {}, '授权'), h('p.muted', {}, '分别管理团队权限、网页接力、模型调用与能力库授权。')),
    h('div.auth-grid', {}, supa, browserRelay, relayBox, oa));
}

function renderSupa(box) {
  const cloud = S.repo?.kind === 'cloud';
  const matrix = [
    ['查看画板、附件和讨论', true, true, true],
    ['留言、记录决定', true, true, true],
    ['编辑画板、运行 AI、交接', true, true, false],
    ['发布画板版本', true, true, false],
    ['邀请成员、修改权限、撤回访问', true, false, false],
  ];
  clear(box,
    h('header.auth-head', {}, icon('db', 20), h('h3', {}, 'Supabase 团队权限')),
    h('dl.kv', {},
      h('dt', {}, '项目地址'), h('dd', {}, S.config.supabaseUrl || (S.demo ? '演示页不连接' : '未配置（.env 中的 SUPABASE_URL）')),
      h('dt', {}, '登录账号'), h('dd', {}, S.user ? S.user.email : '未登录'),
      h('dt', {}, '当前画板'), h('dd', {}, S.board ? `${S.board.name}　${cloud ? roleName(S.board.role) : '本机画板'}` : '无')),
    h('div.table-wrap', {}, h('table.data.matrix', {}, h('thead', {}, h('tr', {}, ['操作', '所有者', '编辑者', '审阅者'].map((t) => h('th', {}, t)))),
      h('tbody', {}, matrix.map(([n, ...v]) => h('tr', { class: cloud && S.board ? '' : '' }, h('td', {}, n), v.map((x, i) => h('td', { class: cloud && ['owner', 'editor', 'reviewer'][i] === S.board?.role ? 'mine' : '' }, x ? h('span.verdict.ok', {}, '可以') : h('span.verdict.muted', {}, '不可以')))))))),
    h('p.muted.small', {}, '权限由数据库行级权限强制执行，不依赖网页按钮是否显示。'),
    S.user ? h('div.inline-form', {}, h('button.btn', { type: 'button', tip: '回到画板并打开团队面板', onclick: () => { S.drawer = 'team'; go('board'); } }, '管理成员'),
      h('button.btn', { type: 'button', tip: '退出团队空间，回到本机模式', onclick: async () => { (await import('./cloud.js')).signOut(); } }, '退出登录'))
      : S.config.supabaseUrl ? h('button.btn.primary', { type: 'button', tip: '登录团队空间', onclick: () => openLogin() }, '登录') : null);
}

async function renderRelay(box) {
  clear(box, h('header.auth-head', {}, icon('plug', 20), h('h3', {}, mt('Model call authorization','模型调用授权'))), h('p.muted', {}, '正在读取…'));
  let st;
  try { st = await api.relayStatus(); } catch (e) { clear(box, h('header.auth-head', {}, icon('plug', 20), h('h3', {}, mt('Model call authorization','模型调用授权'))), h('p.warn-text', {}, e.message)); return; }
  S.relay.paired = st.paired;
  const head = h('header.auth-head', {}, icon('plug', 20), h('h3', {}, mt('Model call authorization','模型调用授权')), h(`span.pill.${st.paired ? 'st-done' : 'st-idle'}`, {}, st.paired ? '已配对' : '未配对'));
  if (st.demo) {
    clear(box, head, h('p', {}, '演示页没有本机服务，所以没有接力授权。'), h('p.muted.small', {}, '在本机运行 npm start 后，网页需要输入终端里显示的 6 位配对码，才能让本机服务用你的密钥调用模型或写入本机目录。'));
    return;
  }
  if (!st.paired) {
    const code = h('input.input.mono', { inputmode: 'numeric', maxlength: 6, placeholder: '6 位配对码', 'aria-label': '配对码', autocomplete: 'one-time-code', tip: '运行 Vibe Board 的终端里显示的 6 位数字，10 分钟内有效，只能用一次' });
    const scopes = st.available.map((s) => h('label.check.block', { tip: `授权范围：${s.detail}` }, h('input', { type: 'checkbox', value: s.id, checked: s.id === 'model:invoke' }), h('span', {}, h('strong', {}, s.name), h('span.muted.small', {}, `　${s.detail}`))));
    clear(box, head,
      h('p', {}, '确认后，仅启用下面勾选的能力。网页接力和团队权限分别管理。'),
      h('label.lbl', {}, '授权范围'), scopes,
      h('button.btn.primary',{type:'button',tip:S.config.hosted?mt('Enable calls for this account for up to 12 hours. Revoke at any time.','为当前账号启用模型调用，最多有效 12 小时，可随时撤回。'):'由本人确认，为当前页面启用勾选范围；有效期 12 小时',onclick:async()=>{try{await api.pairLocal(scopes.map(s=>s.querySelector('input')).filter(i=>i.checked).map(i=>i.value));toast('已授权','ok');renderRelay(box);}catch(e){toast(e.message,'error');}}},'确认授权勾选范围'),
      S.config.hosted?null:h('div.inline-form', {}, code, h('button.btn.primary', { type: 'button', tip: '用配对码让这个网页获得勾选的授权，12 小时内有效', onclick: async () => {
        try {
          await api.pair(code.value.trim(), scopes.map((s) => s.querySelector('input')).filter((i) => i.checked).map((i) => i.value));
          toast('已配对', 'ok');
          renderRelay(box);
          renderOpenAI(box.parentElement.lastElementChild);
        } catch (e) { toast(e.message, 'error', 6000); }
      } }, '配对')),
      S.config.hosted?null:h('button.link-btn', { type: 'button', tip: '配对码过期或看不到时，让终端重新显示一个', onclick: async () => { await api.newCode(); toast('终端里已显示新的配对码'); } }, '在终端显示新的配对码'));
    return;
  }
  clear(box, head,
    h('dl.kv', {}, h('dt', {}, '配对时间'), h('dd', {}, fmtTime(st.pairedAt)), h('dt', {}, '有效至'), h('dd', {}, fmtTime(st.expiresAt))),
    h('label.lbl', {}, '已授权的范围'),
    h('ul.scopes', {}, st.scopes.map((s) => h('li', {}, h('strong', {}, s.name), h('p.muted.small', {}, s.detail)))),
    st.available.filter((a) => !st.scopes.find((s) => s.id === a.id)).length ? h('p.muted.small', {}, `未授权：${st.available.filter((a) => !st.scopes.find((s) => s.id === a.id)).map((a) => a.name).join('、')}。需要时可解除配对后重新勾选。`) : null,
    h('label.lbl', {}, '需要本人确认的操作'),
    st.pending.length ? h('ul.pending', {}, st.pending.map((c) => h('li', {}, h('div', {}, h('strong', {}, c.action), h('p.small', {}, c.detail), h('p.muted.small', {}, fmtTime(c.createdAt))),
      h('div.inline-form', {},
        h('button.btn.primary.sm', { type: 'button', tip: '确认执行这个操作', onclick: async () => { const d = await api.decide(c.id, true); if (c.action === 'skills:refresh') { await api.refreshSkills(d.ticket).then(() => toast('能力库目录已更新', 'ok')).catch((e) => toast(e.message, 'error')); } renderRelay(box); } }, '确认'),
        h('button.btn.sm', { type: 'button', tip: '不执行，作废这个请求', onclick: async () => { await api.decide(c.id, false); renderRelay(box); } }, '取消')))))
      : h('p.muted.small', {}, '现在没有等待确认的操作。更新能力库目录等写入本机文件的操作，每次都会先停在这里或弹窗等你确认。'),
    h('button.btn', { type: 'button', tip: '让这个网页立即失去本机服务的授权；之后需要重新输入配对码', onclick: async () => { await api.unpair(); toast('已解除配对'); renderRelay(box); } }, '解除配对'));
}

async function renderOpenAI(box) {
  const head = (pill) => h('header.auth-head', {}, icon('cpu', 20), h('h3', {}, '模型连接'), pill);
  clear(box, head(null), h('p.muted', {}, '正在检测…'));
  let st;
  try { st = await api.openaiStatus(); } catch (e) { clear(box, head(null), h('p.warn-text', {}, e.message)); return; }
  const label = { ok: ['st-done', '已连接'], error: ['st-failed', '连接失败'], missing: ['st-failed', '没有模型'], demo: ['st-idle', '演示页'] }[st.connection] || ['st-idle', st.connection];
  const result = h('div');
  clear(box,
    head(h(`span.pill.${label[0]}`, {}, label[1])),
    h('dl.kv', {},
      h('dt', {}, '已连接'), h('dd', {}, st.providerCount ? `${st.providers.join('、')}（共 ${st.modelCount} 个模型）` : S.demo ? '演示页不连接模型' : '还没有'),
      h('dt', {}, '默认模型'), h('dd', {}, st.model ? `${st.provider} · ${st.model}` : '无'),
      h('dt', {}, '密钥来源'), h('dd', {}, st.keySource),
      st.envFile ? [h('dt', {}, '.env 位置'), h('dd.mono.small', {}, st.envFile)] : null,
      h('dt', {}, '检测时间'), h('dd', {}, fmtTime(st.checkedAt))),
    h('p.muted.small', {}, S.config.hosted?'模型密钥保存在服务器的加密配置中，不会发送到网页。在模型页查看和分配岗位。':'密钥只由本机服务从 .env 或已保存配置读取，不会发送到网页或保存到云端。每个 AI 岗位用哪个模型，在“模型”页查看和修改。'),
    h('div.inline-form', {},
      h('button.btn', { type: 'button', tip: '打开模型页：看每家厂商的状态和每个岗位分到的模型', onclick: () => go('models') }, '管理模型'),
      h('button.btn.primary', { type: 'button', tip: '用默认模型发一条虚构的小请求，确认真的能回应（会消耗少量额度）', onclick: async (e) => {
        e.target.disabled = true;
        clear(result, h('p.muted', {}, '正在发送虚构请求…'));
        try {
          const r = await api.verify();
          clear(result, h('div.alert.ok', {}, h('strong', {}, '验证成功'),
            h('dl.kv', {}, h('dt', {}, '响应模型'), h('dd', {}, `${r.providerName || r.provider} · ${r.model}`), h('dt', {}, '耗时'), h('dd', {}, `${r.ms} ms`), h('dt', {}, '请求编号'), h('dd.mono.small', {}, r.id || '无'),
              h('dt', {}, '返回内容'), h('dd.mono.small', {}, JSON.stringify(r.parsed)), r.usage ? [h('dt', {}, '用量'), h('dd.small', {}, `输入 ${r.usage.prompt_tokens}，输出 ${r.usage.completion_tokens}`)] : null)));
        } catch (err) {
          clear(result, h('div.alert.bad', {}, h('strong', {}, '验证失败'), h('p', {}, err.message), err.code === 'relay_unpaired' ? h('p.small', {}, '先在左边完成网页接力配对，并勾选“调用模型”。') : null));
        } finally { e.target.disabled = false; }
      } }, '发送一条虚构请求验证')),
    result);
}

// ---------- 接续外部会话 ----------
// 接续外部会话：粘贴、拖入或选择文件。整包导出时先挑一段对话，再挑要导入的消息和要点。
export function openSessionImport(projectId, { text = '', name = '' } = {}) {
  const raw = h('textarea.textarea.big', { rows: 6, placeholder: '粘贴外部会话：ChatGPT / Claude 导出的 JSON，或带“用户：”“助手：”“DeepSeek：”等标记的文本', 'aria-label': '外部会话内容', tip: '粘贴外部会话的内容，离开输入框后自动识别', value: text });
  const file = h('input', { type: 'file', accept: '.json,.txt,.md', tip: '选择导出的会话文件（JSON、TXT 或 Markdown）', onchange: async () => { const f = file.files[0]; if (f) { raw.value = await f.text(); fileName = f.name; parse(); } } });
  let fileName = name;
  const target = h('select.select', { 'aria-label': '导入到哪个项目', tip: '导入的内容归到哪个项目；也可以新建一张项目卡来承接' },
    h('option', { value: '__new' }, '新建一张项目卡'), projects().map((p) => h('option', { value: p.id, selected: p.id === projectId }, p.title)));
  if (projectId) target.value = projectId;
  const picks = h('div.import-picks');
  let exp = null;
  let parsed = null;
  let conv = null;
  const kindName = { decision: '决定', todo: '待办', code: '代码', link: '链接' };
  const showMessages = () => {
    parsed = parseSession(conv.raw);
    if (!parsed.messages.length) { clear(picks, h('p.empty', {}, '没有识别出消息。')); return; }
    clear(picks,
      exp.conversations.length > 1 ? h('button.link-btn', { type: 'button', tip: '回到对话列表，换一段导入', onclick: showList }, '‹ 换一段对话') : null,
      h('p.muted.small', {}, `${exp.format || parsed.format}${conv.title ? `「${conv.title}」` : ''}：${parsed.messages.length} 条消息，${parsed.extras.length} 个可单独导入的要点。勾选要导入的内容，未勾选的不会进入 Vibe Board。`),
      h('div.pick-head', {}, h('strong', {}, '消息'), h('button.link-btn', { type: 'button', tip: '把消息的勾选状态全部反过来', onclick: () => picks.querySelectorAll('[data-kind="msg"]').forEach((x) => { x.checked = !x.checked; }) }, '反选')),
      parsed.messages.map((m) => h('label.check.block.import-row', { tip: '勾选后导入这条消息' }, h('input', { type: 'checkbox', value: m.id, 'data-kind': 'msg' }),
        h('span', {}, h('span.chip', {}, m.role === 'user' ? '用户' : '助手'), ` ${m.text.slice(0, 160)}${m.text.length > 160 ? '…' : ''}`))),
      parsed.extras.length ? h('div.pick-head', {}, h('strong', {}, '要点')) : null,
      parsed.extras.map((x) => h('label.check.block.import-row', { tip: '从会话里识别出的要点，勾选后单独导入' }, h('input', { type: 'checkbox', value: x.id, 'data-kind': 'extra', checked: x.kind === 'decision' }),
        h('span', {}, h('span.chip', {}, kindName[x.kind]), ` ${x.text.slice(0, 160)}`))));
  };
  const showList = () => {
    parsed = null;
    const q = h('input.input', { type: 'search', placeholder: '按标题搜索', 'aria-label': '搜索对话', tip: '按对话标题筛选' });
    const list = h('div.conv-list');
    const draw = () => clear(list, exp.conversations.filter((c) => !q.value || (c.title || '').toLowerCase().includes(q.value.toLowerCase())).slice(0, 200).map((c) =>
      h('button.conv-item', { type: 'button', tip: '选这段对话，下一步挑要导入的消息', onclick: () => { conv = c; showMessages(); } },
        h('strong', {}, c.title || '（无标题）'), h('span.muted.small', {}, `${c.count ?? ''}${c.count != null ? ' 条消息　' : ''}${c.at ? fmtTime(c.at) : ''}`))));
    q.addEventListener('input', draw);
    clear(picks, h('p.muted.small', {}, `这是一个${exp.format}文件，里面有 ${exp.conversations.length} 段对话。先选一段：`), q, list);
    draw();
    q.focus();
  };
  const parse = () => {
    if (!raw.value.trim()) { clear(picks); return; }
    exp = parseExport(raw.value);
    if (exp.conversations.length > 1) showList();
    else { conv = exp.conversations[0]; showMessages(); }
  };
  raw.addEventListener('change', parse);
  const toConv = h('input', { type: 'checkbox', checked: true });
  const toDraft = h('input', { type: 'checkbox' });
  const toDisc = h('input', { type: 'checkbox', checked: true });
  modal({
    title: '接续外部会话',
    wide: true,
    body: h('div.form', {},
      h('div.inline-form', {}, file, h('button.btn.sm', { type: 'button', tip: '识别粘贴的内容，列出消息和要点供你勾选', onclick: parse }, '识别内容'),
        h('button.link-btn', { type: 'button', tip: '查看 ChatGPT、Claude、Gemini、DeepSeek 等怎么导出聊天', onclick: () => { document.querySelector('.modal-wrap:last-of-type')?.remove(); go('guide', 'import'); } }, '怎么导出聊天？')),
      raw, picks,
      h('label.lbl', {}, '导入到'), target,
      h('label.check.block', { tip: '选中的消息会出现在项目房间的对话里' }, toConv, '项目对话（选中的消息）'),
      h('label.check.block', { tip: '把选中的内容合成一份草稿放进成果，等你确认' }, toDraft, '项目成果草稿（选中的消息和要点合成一份，待确认）'),
      h('label.check.block', { tip: '选中的要点发到这个项目的讨论里' }, toDisc, '讨论（选中的“决定”记为决定，其余要点记为留言）')),
    actions: [{ label: '取消' }, {
      label: '导入选中内容', primary: true, keepOpen: true, tip: '只导入勾选的内容，没勾选的不会进入 Vibe Board',
      onClick: async (_e, close) => {
        if (!parsed) { toast(exp?.conversations.length > 1 ? '先选一段对话。' : '先粘贴内容并点“识别内容”。'); return; }
        if (!canEdit()) { toast('审阅者不能导入内容。'); return; }
        const msgIds = new Set([...picks.querySelectorAll('[data-kind="msg"]:checked')].map((x) => x.value));
        const exIds = new Set([...picks.querySelectorAll('[data-kind="extra"]:checked')].map((x) => x.value));
        const msgs = parsed.messages.filter((m) => msgIds.has(m.id));
        const extras = parsed.extras.filter((x) => exIds.has(x.id));
        if (!msgs.length && !extras.length) { toast('还没有勾选任何内容。'); return; }
        let pid = target.value;
        if (pid === '__new') {
          const c = S.centerWorld?.() || { x: 200, y: 200 };
          const p = newProject({ x: c.x - 130, y: c.y - 70, title: conv?.title || (fileName ? fileName.replace(/\.\w+$/, '') : '导入的对话'), brief: msgs.find((m) => m.role === 'user')?.text.slice(0, 600) || '' });
          commit((d) => d.items.push(p));
          pid = p.id;
        }
        const at = new Date().toISOString();
        if (toConv.checked && msgs.length) {
          commit(() => { const x = item(pid); x.conversation = [...(x.conversation || []), ...msgs.map((m) => ({ id: `imp_${m.id}_${Date.now()}`, from: 'import', author: m.role === 'user' ? '用户' : '助手', text: m.text, at }))]; });
        }
        if (toDraft.checked) addDraft(pid, `外部会话摘录（${exp.format || parsed.format}）`, [...msgs.map((m) => `【${m.role === 'user' ? '用户' : '助手'}】${m.text}`), ...extras.map((x) => `【${x.kind}】${x.text}`)].join('\n\n'));
        if (toDisc.checked && extras.length) {
          for (const x of extras) {
            try {
              const rec = await S.repo.postDiscussion(S.board.id, { project_item: pid, kind: x.kind === 'decision' ? 'decision' : 'comment', body: `（接续外部会话）${x.text}`.slice(0, 4000) });
              if (!S.discussions.find((d) => d.id === rec.id)) S.discussions.push(rec);
            } catch (e) { toast(e.message, 'error'); }
          }
          emit('discussions');
        }
        close();
        toast(`已导入 ${msgs.length} 条消息、${extras.length} 个要点到「${item(pid)?.title}」`, 'ok');
      },
    }],
  });
  if (text) parse();
}

// 视图切换由 main.js 注入，避免循环引用
let goImpl = () => {};
export function setGo(fn) { goImpl = fn; }
export function go(...a) { goImpl(...a); }
export { AI_ROLES };
