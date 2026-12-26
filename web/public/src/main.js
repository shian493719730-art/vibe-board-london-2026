import {boardConversationButton,closeConversationActions} from './linked-conversations.js';
import {projectPage,projectTabName} from './project-page.js';
import {watchSharedActivity} from './live-activity.js';
import {loadPersonalSettings,preferences,personalSettings,skills,notificationsVisible} from './first-steps.js';
import {commentaryDialog,presentation,sharingDialog,dailyTheatre} from './board-experience.js';
import {loadTeamWorkflows,watchTeamWorkflows} from './team-workflows.js';
import {READING_VIEWS,readingView,startBoardTour,copyViewLink} from './board-reading.js';
import {installCustomRoles} from '../../shared/custom-roles.js';
import {conversationView,refreshConversation,leaveConversationBoard,W,button,pill} from './conversation.js';
import {projectsPage,inboxPage,knowledgePage,managementPage,onboardingPage,globalSearch} from './workspace-pages.js';
import {openActivity} from './activity.js';
import {openComputer} from './computer.js';
import {installVisuals} from './visuals.js';
import {openLegacyImport} from './legacy-import.js';
import { h, icon, clear, modal, toast, fmtTime, confirmDialog, uid, initTooltips, keepFields,menu } from './ui.js';
import { mergeDocs, diffDocs } from '../../shared/logic.js';
import {
  S, on, emit, commit, resetDoc, ls, localRepo, persistNow, undo, redo, removeSelected, canEdit, isOwner,
  newProject, newNote, item, EMPTY_DOC,
} from './store.js';
import { api } from './api.js';
import * as cloud from './cloud.js';
import { mountBoard, renderBoard, setTool, fit, zoomBy, isTyping, TOOLS, applyViewport, renderCursors, focusItem } from './board.js';
import { openRoom, openAttachment } from './room.js';
import { openHandoff } from './handoff.js';
import { hubPanel } from './hub.js';
import { discussDrawer, teamDrawer, promptView, libraryView, authView, openLogin, setGo, roleName } from './views.js';
import { TEMPLATES, demoDoc } from './templates.js';
import { openPalette, paletteOpen } from './palette.js';
import { ALT_VIEWS, kanbanView, timelineView, weekView } from './views-alt.js';
import { diaryDrawer } from './journal.js';
import { openHistory, closeHistory } from './versions.js';
import { joinPresence, leavePresence, peers, installTestHook } from './presence.js';
import { applySettings, paperPanel, STICKERS, setFilter } from './deco.js';
import { runAgent, setOutputStatus } from './work.js';
import { AI_ROLES } from '../../shared/roles.js';
import { modelsView } from './models.js';
import { guideView } from './guide.js';
import { looksLikeChat } from '../../shared/logic.js';
import { openSessionImport } from './views.js';
import { addFiles, centerWorld, renderAgents } from './board.js';
import { openRoundtable } from './roundtable.js';
import { setLang, getLang, t, tDeep } from './i18n.js';

ALT_VIEWS.push(...READING_VIEWS);
const $ = {};
const clone = (x) => JSON.parse(JSON.stringify(x));

// ---------- 主题 ----------
function initTheme() {
  const t = ls.get('relay:theme', 'light');
  document.documentElement.dataset.theme = t;
}
function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  ls.set('relay:theme', next);
  renderTop();
}

// ---------- 布局 ----------
function layout() {
  $.shell = h('div.vb2-shell');
  $.sidebar = h('nav.vb2-sidebar', {'aria-label': 'Main navigation'});
  $.body = h('div.vb2-body');
  $.top = h('header.vb2-top');
  $.main = h('main.main');
  $.boardView = h('div.board-view');
  $.banner = h('div.banner', { hidden: true, role: 'status' });
  $.drawer = h('aside.drawer', { hidden: true, 'aria-label': '侧栏' });
  $.page = h('div.page-view', { hidden: true });
  $.alt = h('div.alt-host', { hidden: true });
  $.viewSwitch = h('div.view-switch', { role: 'group', 'aria-label': '画板视图' });
  $.boardView.append($.banner, $.drawer, $.alt, $.viewSwitch);
  $.main.append($.boardView, $.page);
  $.body.append($.top, $.main);
  $.shell.append($.sidebar, $.body);
  document.body.append($.shell);
  mountBoard($.boardView, {
    openRoom: (id, tab) => {S.projectTab=tab||'overview';go('project',id);},
    openHub: () => go('chat'),
    openHandoff,
    openFile: (it) => openAttachment(it),
    loadDemo,
    openHistory: () => openHistory($.boardView),
    editCaption,
    openPalette: () => openPalette(commands),
    openRoundtable: (pid) => openRoundtable(pid),
  });
  installVisuals();
  S.navigate=go;
  S.renderAlt = renderAlt;
  S.openRoundtable = (pid) => openRoundtable(pid);
}

// ---------- 画板的四种视图 ----------
function setBoardView(v) {
  S.boardView = v;
  if (v !== 'canvas') closeHistory();
  renderAlt();
  renderViewSwitch();
}
function renderViewSwitch() {
  const cur=S.boardView||'canvas';
  clear($.viewSwitch,cur==='canvas'&&!S.displayMode?boardConversationButton():null,ALT_VIEWS.map(v=>h(`button.vs-btn${cur===v.id?'.on':''}`,{type:'button','aria-pressed':cur===v.id?'true':'false',tip:v.tip,onclick:()=>setBoardView(v.id)},({subway:W('Subway','线路图'),story:W('Story','故事板'),people:W('People','人员泳道')}[v.id]||v.name))),
    button([icon('book',14),W('Reading','阅读')],()=>{S.reading=!S.reading;setTool('select');renderBoard();renderViewSwitch();},S.reading?'selected':'ghost'),
    button([icon('link',14),W('Path','路径')],()=>{S.pathFocus=!S.pathFocus;renderBoard();renderViewSwitch();},S.pathFocus?'selected':'ghost'),
    button(W('Mine','与我有关'),()=>{S.onlyMine=!S.onlyMine;renderAlt();renderViewSwitch();},S.onlyMine?'selected':'ghost'),button(W('Tour','导览'),()=>startBoardTour(focusItem),'ghost'),button(W('Explain','讲解'),commentaryDialog,'ghost'),button(W('Present','演示'),()=>presentation(focusItem),'ghost'),button(W('Replay','回放'),()=>dailyTheatre(focusItem),'ghost'),button(W('Share view','分享视角'),sharingDialog,'ghost'),button(icon('link',14),copyViewLink,'icon',{'aria-label':W('Copy this view link','复制当前视角链接')}));
}

function renderAlt() {
  const cur = S.boardView || 'canvas';
  $.boardView.classList.toggle('alt-mode', cur !== 'canvas');
  $.alt.hidden = cur === 'canvas';
  if (cur === 'canvas') { renderBoard(); return; }
  const open = (id) => openRoom(id);
  if(READING_VIEWS.some(v=>v.id===cur)){clear($.alt,readingView(cur));return;}
  const scroll = $.alt.firstElementChild?.querySelector('.kcols, .tl-grid, .wcols')?.scrollLeft || 0;
  keepFields($.alt, () => clear($.alt, cur === 'kanban' ? kanbanView(open) : cur === 'timeline' ? timelineView(open) : weekView(open)));
  const sc = $.alt.querySelector('.kcols, .tl-grid, .wcols');
  if (sc) sc.scrollLeft = scroll;
}

function editCaption(id) {
  const it = item(id);
  if (!it) return;
  const input = h('input.input', { value: it.caption || '', maxlength: 40, placeholder: it.name, autofocus: true, 'aria-label': '照片说明', tip: '拍立得下方显示的说明，最多 40 字' });
  modal({ title: '写说明', body: input, actions: [{ label: '取消' }, { label: '保存', primary: true, tip: '保存说明', onClick: () => commit(() => { item(id).caption = input.value.trim(); }) }] });
}

function go(view, ...args) {
  S.view = view;
  $.boardView.hidden = view !== 'board';
  $.page.hidden = view === 'board';
  if (view !== 'board') $.page.scrollTop = 0;
  $.page.classList.toggle('vb2-chat-page', view === 'chat');
  if (view === 'chat') clear($.page, conversationView(workspaceCallbacks()));
  else if (view === 'project'){S.projectId=args[0]||S.projectId;clear($.page,projectPage(workspaceCallbacks(),S.projectId));}
  else if (view === 'projects') clear($.page, projectsPage(workspaceCallbacks()));
  else if (view === 'inbox') clear($.page, inboxPage(workspaceCallbacks()));
  else if (view === 'knowledge') clear($.page, knowledgePage(workspaceCallbacks()));
  else if (view === 'management') clear($.page, managementPage(workspaceCallbacks()));
  else if (view === 'onboarding') clear($.page, onboardingPage(workspaceCallbacks()));
  else if (view === 'prompt') clear($.page, promptView());
  else if (view === 'library') clear($.page, libraryView());
  else if (view === 'auth') clear($.page, authView());
  else if (view === 'models') clear($.page, modelsView(go));
  else if (view === 'guide') clear($.page, guideView(...args));
  if (view === 'board') { clear($.page);renderAlt(); renderViewSwitch(); renderDrawer();if(S.needsBoardFit){S.needsBoardFit=false;requestAnimationFrame(()=>requestAnimationFrame(fit));} }
  renderTop();
  emit('view');
}
setGo(go);

function workspaceCallbacks() {
  return {go,renderTop,openBoard:async id=>{S.boards=await S.repo.listBoards();await switchBoard(id);},focus:id=>{go('board');setTimeout(()=>focusItem(id),40);},search:()=>globalSearch(workspaceCallbacks()),computer:()=>openComputer(async id=>{S.boards=await S.repo.listBoards();await switchBoard(id);}),
    language:()=>{setLang(S.lang==='en'?'zh':'en');location.reload();},theme:toggleTheme};
}
function renderTop() {
  const b=S.board,cloudMode=S.repo?.kind==='cloud';
  const unread=notificationsVisible()?(S.notifications||[]).filter(n=>!n.read_at&&preferences().notificationTypes?.[n.kind]!==false).length:0;
  const pending=unread+S.doc.items.filter(x=>x.type==='project').reduce((n,p)=>n+(p.outputs||[]).filter(o=>o.status==='pending').length,0);
  const nav=[['chat',W('Chat','对话'),'chat'],['inbox',W('Inbox','收件箱'),'import'],...(preferences().beginner?[['onboarding',W('Growth path','成长路径'),'spark']]:[]),['projects',W('Projects','项目'),'project'],['knowledge',W('Knowledge','知识'),'book'],['management',W('Management','管理'),'hub']];
  const selected=['board','project'].includes(S.view)?'projects':['models','auth'].includes(S.view)?'management':['library','prompt'].includes(S.view)?'knowledge':S.view;
  $.sidebar.classList.toggle('collapsed',!!ls.get('vibe:nav-collapsed:'+ (S.user?.id||'local')));
  clear($.sidebar,
    h('div.vb2-brand',{},h('span.vb2-mark',{},icon('brand',18)),h('strong',{},'Vibe Board'),button('‹',()=>{const key='vibe:nav-collapsed:'+(S.user?.id||'local');ls.set(key,!ls.get(key));renderTop();},'icon',{'aria-label':W('Collapse or expand navigation','收起或展开导航')})),
    button([h('span.vb2-board-name',{'data-user-content':true},b?.name||W('Choose a board','选择画板')),h('span.vb2-muted',{},'⌄')],boardMenu,'boardswitch'),
    ...nav.filter(([id])=>(id!=='management'||S.board?.role==='owner')&&(!preferences().beginner||['chat','inbox','onboarding'].includes(id)||(id==='projects'&&skills().contribute)||(id==='knowledge'&&skills().source))).map(([id,name,ic])=>button([icon(ic,18),h('span',{},name),id==='inbox'&&pending?pill(pending,'blue'):null],()=>go(id),selected===id?'nav selected':'nav',{'data-nav':id})),
    h('div.vb2-sidebar-foot',{},h('div.vb2-divider'),preferences().beginner?null:button([icon('spark',18),W('Getting started','新人上手')],()=>go('onboarding'),'nav'),button([icon('help',18),W('Help & shortcuts','帮助与快捷键')],()=>openPalette(commands),'nav'),h('div.vb2-account',{},h('span.vb2-avatar',{},S.user?.email?.[0]?.toUpperCase()||'V'),h('div',{},h('strong',{},S.user?.email?.split('@')[0]||W('Personal workspace','个人工作空间')),h('small.vb2-muted',{},cloudMode?'Supabase · '+roleName(b?.role||'reviewer'):W('Saved on this device','本机保存'))))));
  const title=nav.find(([id])=>id===selected)?.[1]||W('Workspace','工作空间');
  clear($.top,h('span.vb2-breadcrumb',{},h('span',{'data-user-content':true},b?.name||'Vibe Board'),' › ',h('b',{},S.view==='project'?(item(S.projectId)?.title||title)+' › '+projectTabName():S.view==='board'?W('Board','画板'):title)),
    button([icon('analyst',16),h('span',{},W('Search projects, conversations, people','搜索项目、对话、成员')),h('kbd',{},navigator.platform?.includes('Mac')?'⌘K':'Ctrl K')],()=>globalSearch(workspaceCallbacks()),'global-search'),
    S.view==='board'?button([icon('chat',16),W('Discussion','讨论')],()=>openDrawer(S.drawer==='discuss'?null:'discuss'),'ghost'):null,
    S.view==='board'?button([icon('team',16),W('Team','团队')],()=>openDrawer(S.drawer==='team'?null:'team'),'ghost'):null,
    b&&cloudMode?h('span.vb2-sync',{},'v'+b.version+(S.dirty?' · '+W('Draft','草稿'):' · '+W('Synced','已同步'))):null,
    b&&cloudMode&&canEdit()?button(W('Publish','发布'),openPublish,'primary',{disabled:!S.dirty}):null,
    button(W('中文','EN'),workspaceCallbacks().language,'icon',{'aria-label':W('中文 · Switch to Chinese','EN · 切换为英文')}),
    button([icon('bell',18),unread?pill(unread,'blue'):null],async()=>{const {notificationCenter}=await import('./team-tools.js');notificationCenter(workspaceCallbacks());},'icon',{'aria-label':W('Inbox notifications','收件箱通知')}),
    S.user?button(h('span.vb2-avatar',{},S.user.email?.[0]?.toUpperCase()),e=>menu(e.currentTarget,[{label:W('Personal settings','个人设置'),onClick:()=>personalSettings(workspaceCallbacks())},{label:W('Access & sign out','授权与退出'),onClick:()=>go('auth')},{label:W('Getting started','新人上手'),onClick:()=>go('onboarding')},{label:W('Help & shortcuts','帮助与快捷键'),onClick:()=>globalSearch(workspaceCallbacks())}]),'avatar-button',{'aria-label':W('Account & access','账号与授权')}):button(W('Sign in','登录'),()=>openLogin(),'small'));
}

// ---------- 在线成员 ----------
function presenceAvatars() {
  if (!peers.size || S.view !== 'board') return null;
  return h('div.avatars', {}, [...peers.values()].slice(0, 5).map((p) => h(`button.avatar${S.follow === p.id ? '.on' : ''}`, {
    type: 'button', style: { '--c': p.color }, 'aria-label': p.name,
    tip: S.follow === p.id ? `正在跟随 ${p.name} 的视野，再点一次停止` : `${p.name} 正在看这张画板。点击跟随 TA 的视野`,
    onclick: () => { S.follow = S.follow === p.id ? null : p.id; if (S.follow && p.vp) { S.vp = { ...p.vp }; applyViewport(); } renderTop(); toast(S.follow ? `开始跟随 ${p.name}，自己拖动画布即停止` : '已停止跟随'); },
  }, p.name.slice(0, 1).toUpperCase())));
}

// ---------- 侧栏 ----------
function openDrawer(k) {
  if(k==='hub'){go('chat');return;}
  S.drawer = k;
  renderDrawer();
  renderTop();
}
function renderDrawer() {
  if (!S.drawer || !S.board) { $.drawer.hidden = true; return; }
  const titles = { discuss: '讨论', team: '团队', hub: '统筹 AI', diary: '接力日记' };
  const scroll = $.drawer.querySelector('.drawer-scroll')?.scrollTop || 0;
  keepFields($.drawer, () => {
    const body = S.drawer === 'discuss' ? discussDrawer() : S.drawer === 'team' ? teamDrawer(() => renderDrawer()) : S.drawer === 'diary' ? diaryDrawer() : hubPanel();
    clear($.drawer, h('header.drawer-head', {},
      S.drawer === 'hub' ? h('span.badge.ai', { tip: `跨项目统筹（AI 岗位）：${'只看依赖和进展，不进入单个项目替负责人做事'}` }, icon('orchestrator', 16)) : null,
      h('h2', {}, titles[S.drawer]),
      h('button.icon-btn', { type: 'button', 'aria-label': '关闭侧栏', tip: '关闭侧栏', onclick: () => openDrawer(null) }, icon('close'))),
    h('div.drawer-scroll', {}, body));
  });
  $.drawer.classList.toggle('chat-mode', S.drawer === 'hub');
  if (S.drawer !== 'hub') $.drawer.querySelector('.drawer-scroll').scrollTop = scroll;
  $.drawer.hidden = false;
}

// ---------- 画板列表 ----------
function boardMenu(e) {
  const btn = e.currentTarget;
  const r = btn.getBoundingClientRect();
  const menu = h('div.menu', { role: 'menu', style: { left: `${r.left}px`, top: `${r.bottom + 6}px` } },
    S.boards.map((b) => h(`button.menu-item${b.id === S.board?.id ? '.on' : ''}`, { type: 'button', role: 'menuitem', tip: b.id === S.board?.id ? '当前打开的画板' : `切换到「${b.name}」`, onclick: () => { close(); switchBoard(b.id); } },
      h('span', {}, b.name), S.repo.kind === 'cloud' ? h('span.muted.small', {}, roleName(b.role)) : null)),
    h('hr'),
    h('button.menu-item',{type:'button',role:'menuitem',onclick:()=>{close();openLegacyImport(async()=>{await openInitialBoard();});}},'导入原画板'),
    h('button.menu-item',{type:'button',role:'menuitem',onclick:()=>{close();window.open('/design-v2/?workspace=company','vibe-original');}},'打开原画板'),
    h('button.menu-item', { type: 'button', role: 'menuitem', tip: '新建一张画板，可以选择放入演示流程', onclick: () => { close(); newBoardDialog(); } }, '新建画板'),
    canEdit() ? h('button.menu-item', { type: 'button', role: 'menuitem', tip: '修改当前画板的名称', onclick: () => { close(); renameDialog(); } }, '重命名画板') : null,
    isOwner() ? h('button.menu-item.danger', { type: 'button', role: 'menuitem', tip: '删除当前画板以及它的讨论、交接记录和版本，不能撤销', onclick: () => { close(); deleteBoard(); } }, '删除画板') : null);
  const close = () => { menu.remove(); document.removeEventListener('pointerdown', outside, true); };
  const outside = (ev) => { if (!menu.contains(ev.target)) close(); };
  document.body.append(menu);
  setTimeout(() => document.addEventListener('pointerdown', outside, true));
  menu.querySelector('button')?.focus();
}

function newBoardDialog() {
  const name = h('input.input', { value: t('新画板'), maxlength: 80, 'aria-label': '画板名称', autofocus: true, tip: '画板名称，最多 80 字' });
  let pick = 'demo';
  const grid = h('div.tpl-grid', { role: 'radiogroup', 'aria-label': '模板' });
  const draw = () => clear(grid, TEMPLATES.map((tp) => h(`button.tpl${pick === tp.id ? '.on' : ''}`, {
    type: 'button', role: 'radio', 'aria-checked': pick === tp.id ? 'true' : 'false', tip: `${tp.name}：${tp.desc}`,
    onclick: () => { pick = tp.id; if (name.value === t('新画板') || TEMPLATES.some((x) => t(x.name) === name.value)) name.value = tp.id === 'blank' ? t('新画板') : t(tp.name); draw(); },
  }, h('strong', {}, tp.name), h('span.muted.small', {}, tp.desc))));
  draw();
  modal({
    title: '新建画板',
    wide: true,
    body: h('div.form', {}, name, h('label.lbl', {}, '从模板开始'), grid,
      S.repo.kind === 'cloud' ? h('p.muted.small', {}, '画板保存在团队空间，你是所有者。模板里的材料都是虚构的。') : h('p.muted.small', {}, '画板保存在这台设备的浏览器里。模板里的材料都是虚构的。')),
    actions: [{ label: '取消' }, { label: '创建', primary: true, tip: '用选中的模板创建并打开这张画板', onClick: async () => {
      try {
        const b = await S.repo.createBoard(name.value.trim() || t('新画板'), tDeep(TEMPLATES.find((x) => x.id === pick).build()));
        S.boards = await S.repo.listBoards();
        await switchBoard(b.id);
        toast('画板已创建', 'ok');
      } catch (e) { toast(e.message, 'error'); return false; }
    } }],
  });
}

function renameDialog() {
  const name = h('input.input', { value: S.board.name, maxlength: 80, 'aria-label': '画板名称', autofocus: true, tip: '新的画板名称' });
  modal({ title: '重命名画板', body: name, actions: [{ label: '取消' }, { label: '保存', primary: true, tip: '保存新名称', onClick: async () => {
    try { await S.repo.renameBoard(S.board.id, name.value.trim()); S.board.name = name.value.trim(); S.boards = await S.repo.listBoards(); renderTop(); } catch (e) { toast(e.message, 'error'); return false; }
  } }] });
}

async function deleteBoard() {
  if (!(await confirmDialog({ title: '删除画板', message: `删除「${S.board.name}」以及其中的讨论、交接记录和版本？这个操作不能撤销。`, confirm: '删除', danger: true }))) return;
  try {
    await S.repo.deleteBoard(S.board.id);
    S.boards = await S.repo.listBoards();
    S.board = null;
    await openInitialBoard();
  } catch (e) { toast(e.message, 'error'); }
}

// ---------- 打开画板 ----------
let unsub = () => {};
async function switchBoard(id) {
  leaveConversationBoard();
  closeHistory();
  if (S.board && S.repo.kind === 'cloud') persistNow();
  unsub();
  leavePresence();
  try {
    const b = await S.repo.loadBoard(id);
    S.board = { id: b.id, name: b.name, role: b.role || 'owner', version: b.version, baseDoc: clone(b.doc) };
    S.dirty = false;
    S.pullNotice = null;
    S.hubScope = [];
    resetDoc(clone(b.doc));
    installCustomRoles(S.doc.customRoles);
    if (S.repo.kind === 'cloud' && b.draft?.doc && JSON.stringify(b.draft.doc) !== JSON.stringify(b.doc)) restoreDraft(b);
    ls.set(`relay:last:${S.repo.kind}`, id);
    S.sel.clear(); S.selLink = null;
    const [disc, hand] = await Promise.all([S.repo.listDiscussions(id), S.repo.listHandoffs(id)]);
    S.discussions = disc; S.handoffs = hand;
    const oldUnsub=S.repo.subscribe(id,realtime);
    await loadPersonalSettings();await loadTeamWorkflows();const teamUnsub=watchTeamWorkflows(),activityUnsub=watchSharedActivity();unsub=()=>{oldUnsub();teamUnsub();activityUnsub();};
    if (S.repo.kind === 'cloud') joinPresence(cloud.client(), id, S.user);
  } catch (e) {
    toast(e.message, 'error', 6000);
    if (e.code === 'no_access') { S.boards = await S.repo.listBoards(); S.board = null; }
  }
  renderBanner();
  applySettings();
  S.needsBoardFit=true;
  if (!S.demo) api.models().then((d) => { S.assignment = d.assignment; S.modelProviders=d.providers;S.reliability=d.reliability;emit('models');if(S.view==='board')requestAnimationFrame(fit); }).catch(() => {});
  const query=new URLSearchParams(location.search);
  S.displayMode=['embed','wall','mobile'].includes(query.get('display'))?query.get('display'):null;document.body.dataset.display=S.displayMode||'';
  if(query.get('board')===id&&[...ALT_VIEWS,...READING_VIEWS].some(v=>v.id===query.get('view'))){S.boardView=S.displayMode?'story':query.get('view');go('board');if(query.get('project'))setTimeout(()=>focusItem(query.get('project')),50);}
  else go(preferences().home||'chat');
  if(S.view==='board')requestAnimationFrame(() => requestAnimationFrame(fit));
}

function restoreDraft(b) {
  if (b.role === 'reviewer') return;
  const d = b.draft;
  if (d.baseVersion === b.version) {
    resetDoc(clone(d.doc));
    S.dirty = true;
    toast('已恢复这台设备上未发布的编辑');
  } else {
    const m = mergeDocs(d.baseDoc || b.doc, d.doc, b.doc);
    resetDoc(m.doc);
    S.dirty = true;
    toast(`云端已更新到 v${b.version}，已把本机未发布的编辑合并进来${m.conflicts.length ? `，${m.conflicts.length} 处保留了本机版本` : ''}。请检查后发布。`, 'info', 8000);
  }
  S.repo.saveLocal(b.id, S.doc, S.board);
}

async function openInitialBoard() {
  const linked=new URLSearchParams(location.search).get('board');
  S.boards = await S.repo.listBoards();
  if(linked&&/^[a-f0-9-]{36}$/i.test(linked)&&(!S.user||!S.boards.some(b=>b.id===linked))){S.board=null;resetDoc(EMPTY_DOC());$.page.hidden=false;$.boardView.hidden=true;clear($.page,h('div.vb2-page',{},h('h1',{},S.user?W('Board access required','需要画板访问权限'):W('Sign in to view this private board','登录后查看私有画板')),h('p',{},W('The owner must invite your account. This view link does not grant access.','请所有者邀请你的账号，视角链接不会授予访问权限。')),button(S.user?W('Account & access','账号与授权'):W('Sign in','登录'),()=>S.user?go('auth'):openLogin(),'primary')));renderTop();return;}
  if (!S.boards.length) {
    if (S.repo.kind === 'local') {
      await S.repo.createBoard(t(S.demo ? '演示：图书角预约' : '我的第一张画板'), tDeep(demoDoc()));
      S.boards = await S.repo.listBoards();
    } else {
      S.board = null;
      resetDoc(EMPTY_DOC());
      clear($.page, h('section.page.center', {}, h('h2', {}, '团队空间里还没有画板'),
        h('p.muted', {}, '新建一张画板，或者用别人发给你的邀请链接加入。'),
        h('button.btn.primary', { type: 'button', onclick: newBoardDialog }, '新建画板')));
      $.page.hidden = false; $.boardView.hidden = true;
      renderTop();
      return;
    }
  }
  const requested=new URLSearchParams(location.search).get('board');
  const last=S.boards.some(b=>b.id===requested)?requested:ls.get(`relay:last:${S.repo.kind}`);
  await switchBoard(S.boards.find((b) => b.id === last)?.id || S.boards[0].id);
}

// ---------- 实时 ----------
const realtime = {
  onBoard(ev) {
    if (!S.board || ev.version <= S.board.version) return;
    if (ev.updated_by === S.user?.id) return;
    S.pullNotice = ev;
    renderBanner();
    toast(`${ev.by} 发布了 v${ev.version}`);
  },
  onDiscussion(d) {
    if (S.discussions.find((x) => x.id === d.id)) return;
    S.discussions.push(d);
    emit('discussions');
    if (d.author_id !== S.user?.id) toast(`${d.author_name}${d.kind === 'decision' ? '记录了决定' : '留言'}：${d.body.slice(0, 40)}`);
  },
  onHandoff(x) {
    if (S.handoffs.find((y) => y.id === x.id)) return;
    S.handoffs.push(x);
    emit('handoffs');
    if (x.link_id) S.fx?.baton?.(x.link_id);
    if (x.created_by !== S.user?.id) toast(`${x.created_by_name} 交接给了「${x.payload?.toTitle || '下游'}」`);
  },
  async onMembers() {
    if (!S.board) return;
    const board=S.board,repo=S.repo;
    const list = await repo.listBoards().catch(() => null);
    if (!list||S.board!==board||S.repo!==repo) return;
    S.boards = list;
    const me = list.find((b) => b.id === S.board.id);
    if (!me) {
      const name = S.board.name;
      leaveConversationBoard();
      unsub();
      S.board = null;
      resetDoc(EMPTY_DOC());
      S.discussions = []; S.handoffs = [];
      clear($.page, h('section.page.center', {}, h('h2', {}, `你对「${name}」的访问已被撤回`), h('p.muted', {}, '画板、讨论和附件都已无法读取。如需继续协作，请联系画板所有者重新邀请。'),
        S.boards.length ? h('button.btn.primary', { type: 'button', onclick: () => switchBoard(S.boards[0].id) }, '打开其他画板') : null));
      $.page.hidden = false; $.boardView.hidden = true; $.drawer.hidden = true;
      renderTop();
      return;
    }
    if (me.role !== S.board.role) {
      closeConversationActions();S.board.role = me.role;
      if(S.view==='chat'||S.view==='project')go(S.view);
      toast(`你的权限已变为${roleName(me.role)}`);
      renderBoard(); renderTop();
    }
    if (S.drawer === 'team') renderDrawer();
  },
  onStatus(st) { S.realtime = st; },
};

function renderBanner() {
  const n = S.pullNotice;
  if (!n) { $.banner.hidden = true; return; }
  clear($.banner, h('span', {}, `${n.by} 在 ${fmtTime(n.at)} 发布了 v${n.version}。`),
    S.dirty ? h('span.muted', {}, '你有未发布的编辑，拉取时会合并，不会覆盖。') : null,
    h('button.btn.primary.sm', { type: 'button', tip: S.dirty ? '拉取云端新版，并把你未发布的编辑合并进来，不会覆盖任何一方' : '拉取云端新版到这台设备', onclick: pull }, '拉取新版'),
    h('button.icon-btn', { type: 'button', 'aria-label': '稍后', tip: '先不拉取，之后发布时仍会检查版本', onclick: () => { S.pullNotice = null; renderBanner(); } }, icon('close', 16)));
  $.banner.hidden = false;
}

async function pull() {
  try {
    const r = await S.repo.remoteVersion(S.board.id);
    if (!r) throw new Error('无法读取云端版本');
    if (!S.dirty) {
      resetDoc(clone(r.doc));
      S.board.version = r.version;
      S.board.baseDoc = clone(r.doc);
      toast(`已拉取 v${r.version}`, 'ok');
    } else {
      const m = mergeDocs(S.board.baseDoc, S.doc, r.doc);
      resetDoc(m.doc, { keepHistory: true });
      S.board.version = r.version;
      S.board.baseDoc = clone(r.doc);
      S.dirty = true;
      showMergeReport(m, r);
    }
    S.repo.saveLocal(S.board.id, S.doc, S.board);
    S.pullNotice = null;
    renderBanner();
    emit('doc');
  } catch (e) { toast(e.message, 'error'); }
}

// ---------- 发布与冲突 ----------
function openPublish() {
  const note = h('input.input', { placeholder: '这次改了什么（可选）', maxlength: 120, 'aria-label': '发布说明', autofocus: true, tip: '写一句发布说明，会出现在团队面板的版本记录里' });
  const d = diffDocs(S.board.baseDoc, S.doc);
  modal({
    title: `发布为 v${S.board.version + 1}`,
    body: h('div.form', {},
      h('p', {}, `相对 v${S.board.version}：新增 ${d.added.length} 项，修改 ${d.changed.length} 项，删除 ${d.removed.length} 项${d.linksDelta ? `，连线 ${d.linksDelta > 0 ? '+' : ''}${d.linksDelta}` : ''}。`),
      note, h('p.muted.small', {}, '发布时会检查云端版本。如果别人先发布了，你的编辑会保留在本机，不会覆盖对方。')),
    actions: [{ label: '取消' }, { label: '发布', primary: true, tip: '发布到云端，其他成员会收到新版本提示', onClick: () => publish(note.value.trim()) }],
  });
}

async function publish(note) {
  persistNow();
  try {
    const res = await S.repo.publish(S.board.id, S.board.version, S.doc, note);
    if (res.ok) {
      S.board.version = res.version;
      S.board.baseDoc = clone(S.doc);
      S.dirty = false;
      S.repo.clearDraft(S.board.id);
      S.boards = await S.repo.listBoards();
      toast(`已发布 v${res.version}`, 'ok');
      renderTop();
    } else if (res.conflict) {
      openConflict(res);
    }
  } catch (e) { toast(`没有发布：${e.message}`, 'error', 7000); }
}

async function openConflict(res) {
  const r = await S.repo.remoteVersion(S.board.id).catch(() => null);
  if (!r) { toast('发生版本冲突，但无法读取云端版本。本机编辑已保存。', 'error'); return; }
  const by = S.repo.nameOf(r.updated_by);
  const vsRemote = diffDocs(r.doc, S.doc);
  const mine = diffDocs(S.board.baseDoc, S.doc);
  const theirs = diffDocs(S.board.baseDoc, r.doc);
  const list = (t, xs) => (xs.length ? h('p.small', {}, `${t}：${xs.slice(0, 8).join('、')}${xs.length > 8 ? ` 等 ${xs.length} 项` : ''}`) : null);
  modal({
    title: '版本冲突：别人先发布了',
    wide: true,
    body: h('div.form', {},
      h('p', {}, `你是基于 v${S.board.version} 编辑的，${by} 在 ${fmtTime(r.updated_at)} 已发布了 v${res.current_version}。你的编辑已保存在这台设备上，没有被覆盖，也没有覆盖对方。`),
      h('div.conflict-cols', {},
        h('div', {}, h('h4.sub', {}, '你的改动'), list('新增', mine.added), list('修改', mine.changed), list('删除', mine.removed), !mine.added.length && !mine.changed.length && !mine.removed.length ? h('p.muted.small', {}, '只有位置或连线变化') : null),
        h('div', {}, h('h4.sub', {}, `${by} 的改动`), list('新增', theirs.added), list('修改', theirs.changed), list('删除', theirs.removed))),
      h('p.muted.small', {}, `本机与云端最新版相比：${vsRemote.added.length + vsRemote.changed.length + vsRemote.removed.length} 项不同。`)),
    actions: [
      { label: '稍后处理' },
      { label: '放弃我的编辑', danger: true, tip: '改用云端最新版；你的编辑会另存一份备份在这台设备上', onClick: async () => {
        ls.set(`relay:backup:${S.board.id}:${Date.now()}`, { version: S.board.version, doc: S.doc });
        resetDoc(clone(r.doc)); S.board.version = r.version; S.board.baseDoc = clone(r.doc); S.dirty = false;
        S.repo.clearDraft(S.board.id); emit('doc'); toast(`已改用 v${r.version}，你的编辑另存了一份备份在本机`);
      } },
      { label: '合并后再检查', primary: true, tip: '以云端最新版为底，合并你的改动；双方都改过的卡片保留你的版本并列出来给你检查', onClick: () => {
        const m = mergeDocs(S.board.baseDoc, S.doc, r.doc);
        resetDoc(m.doc, { keepHistory: true });
        S.board.version = r.version; S.board.baseDoc = clone(r.doc); S.dirty = true;
        S.repo.saveLocal(S.board.id, S.doc, S.board);
        emit('doc');
        showMergeReport(m, r);
      } },
    ],
  });
}

function showMergeReport(m, r) {
  modal({
    title: `已合并到 v${r.version}`,
    body: h('div', {},
      h('p', {}, '只有一方改过的内容已直接合并。双方都改过的内容保留了你的版本，请检查后再发布。'),
      m.conflicts.length ? h('div.alert.warn', {}, h('strong', {}, `${m.conflicts.length} 处双方都改过（已保留你的版本）`), h('ul', {}, m.conflicts.map((c) => h('li', {}, c.title)))) : h('p.muted', {}, '没有双方同时改动的内容。'),
      m.notes.length ? h('ul.small', {}, m.notes.map((n) => h('li', {}, `${n.title}：${n.msg}`))) : null),
    actions: [{ label: '我再看看', tip: '先关闭，检查画板后再发布' }, { label: '现在发布', primary: true, tip: '打开发布窗口', onClick: () => openPublish() }],
  });
  renderTop();
}

function loadDemo() {
  if (!canEdit()) return;
  const d = tDeep(demoDoc());
  commit((doc) => { doc.items.push(...d.items); doc.links.push(...d.links); });
  requestAnimationFrame(() => requestAnimationFrame(fit));
}

async function takeFiles(files, at) {
  const chats = files.filter((f) => /\.(json|txt|md|markdown)$/i.test(f.name) && f.size < 60 * 1048576);
  const others = files.filter((f) => !chats.includes(f));
  for (const f of chats) {
    const text = await f.text();
    if (looksLikeChat(text) || /\.json$/i.test(f.name)) openSessionImport([...S.sel].find((id) => item(id)?.type === 'project') || null, { text, name: f.name });
    else others.push(f);
  }
  if (others.length) { setBoardView('canvas'); addFiles(others, at); }
}

// ---------- 命令面板里的命令 ----------
function commands() {
  const C = [];
  const add = (group, label, tip, run, extra = {}) => C.push({ group, label, tip, run, ...extra });
  const onBoard = (fn) => () => { if (S.view !== 'board') go('board'); fn(); };
  const edit = canEdit();
  const ps = S.doc.items.filter((i) => i.type === 'project');
  for (const p of ps) add('项目', `打开：${p.title}`, '进入这个项目的房间', onBoard(() => openRoom(p.id)), { keywords: 'room 房间 项目' });
  for (const p of ps) add('项目', `定位：${p.title}`, '在画布上找到这张卡片', onBoard(() => { setBoardView('canvas'); focusItem(p.id); }), { keywords: 'find 找' });
  if (edit) {
    for (const p of ps) {
      const r = AI_ROLES[p.ownerRole];
      if (r) add('AI 岗位', `运行：${p.title} 的${r.name}`, `让${r.name}开始工作，结果进入待确认`, () => runAgent(p.id, p.ownerRole, ''), { keywords: 'run ai 运行', disabled: S.running.has(p.id) });
      const pend = (p.outputs || []).filter((o) => o.status === 'pending');
      if (pend.length) add('AI 岗位', `确认：${p.title} 的${pend[pend.length - 1].kind}`, '确认最新一份待确认的成果', () => setOutputStatus(p.id, pend[pend.length - 1].id, 'confirmed'), { keywords: 'confirm 确认' });
    }
    for (const l of S.doc.links) {
      const A = item(l.from), B = item(l.to);
      if (A?.type === 'project' && B?.type === 'project') add('交接', `交接：${A.title} → ${B.title}`, '先预览摘要、成果和附件，再确认交给下游', onBoard(() => openHandoff(l.id)), { keywords: 'handoff 交给 下游' });
    }
  }
  for (const v of ALT_VIEWS) add('视图', `切换到${v.name}`, v.tip, onBoard(() => setBoardView(v.id)), { keywords: `view ${v.id}` });
  add('AI 团队', '开一场 AI 圆桌', '几个岗位各用自己的模型轮流发言、互相回应，统筹总结', () => { if (S.view !== 'board') go('board'); openRoundtable(); }, { keywords: 'roundtable debate 圆桌 讨论 agent' });
  add('侧栏', '打开统筹 AI', '问依赖、进展、风险和下一步', onBoard(() => openDrawer('hub')), { keywords: 'hub chat 聊天' });
  add('侧栏', '打开接力日记', '活动热力日历和每天的日记', onBoard(() => openDrawer('diary')), { keywords: 'diary 日历 日记' });
  add('侧栏', '打开讨论', '留言和决定', onBoard(() => openDrawer('discuss')), { keywords: 'comment 留言' });
  add('侧栏', '打开团队', '成员、权限、邀请和版本', onBoard(() => openDrawer('team')), { keywords: 'team 邀请 成员' });
  if (edit) {
    add('画布', '新建项目卡', '在画布中间放一张项目卡', onBoard(() => { setBoardView('canvas'); setTool('project'); toast('在画布上点一下放下项目卡'); }), { keywords: 'new project 新' });
    add('画布', '新建笔记', '在画布上放一张便签', onBoard(() => { setBoardView('canvas'); setTool('note'); toast('在画布上点一下放下笔记'); }), { keywords: 'note 便签' });
    add('画布', '拿起画笔', '在画布上圈重点、写批注', onBoard(() => { setBoardView('canvas'); setTool('pen'); }), { keywords: 'pen draw 画' });
  }
  add('画布', S.inkHidden ? '显示笔迹' : '隐藏笔迹', '暂时隐藏或显示画笔痕迹', onBoard(() => { S.inkHidden = !S.inkHidden; renderBoard(); }), { keywords: 'ink' });
  add('画布', '框选项目给统筹 AI', '拖一个框圈住项目卡', onBoard(() => { setBoardView('canvas'); setTool('scope'); }), { keywords: 'scope 框选' });
  add('画布', '适配全部内容', '让所有卡片都显示出来', onBoard(() => { setBoardView('canvas'); fit(); }), { keywords: 'fit zoom' });
  add('画布', '回看历史版本', '拖动滑块查看画板以前的样子', onBoard(() => { setBoardView('canvas'); openHistory($.boardView); }), { keywords: 'history version 版本' });
  add('画布', '纸张与主题色', '换画布底纹和主题色', onBoard(() => paperPanel({ x: window.innerWidth - 260, y: window.innerHeight - 320 })), { keywords: 'paper theme 主题' });
  for (const st of STICKERS) add('贴纸筛选', `只看贴了「${st.name}」的卡片`, st.tip, onBoard(() => { setBoardView('canvas'); setFilter(st.id); }), { keywords: 'sticker filter 筛选' });
  if (edit) { add('撤销', '撤销', '退回上一步画板改动', undo, { hint: 'Ctrl+Z' }); add('撤销', '重做', '恢复刚撤销的改动', redo, { hint: 'Ctrl+Shift+Z' }); }
  for (const b of S.boards.filter((x) => x.id !== S.board?.id)) add('画板', `切换到画板：${b.name}`, '打开另一张画板', () => switchBoard(b.id), { keywords: 'board 画板' });
  add('画板', '新建画板…', '从模板新建一张画板', () => newBoardDialog(), { keywords: 'new board 模板' });
  add('页面', '打开 Prompt 优化', '识别意图、选方法、生成优化稿', () => go('prompt'), { keywords: 'prompt' });
  add('页面', '打开能力库', '方法指南、开源来源', () => go('library'), { keywords: 'skill library 能力' });
  add('页面', '打开授权', '团队权限、本机网页接力、模型连接', () => go('auth'), { keywords: 'auth 配对 授权' });
  add('页面', '打开模型', '自动识别的模型厂商和岗位分配', () => go('models'), { keywords: 'model llm openai claude gemini deepseek 模型' });
  add('页面', '怎么获取 API 密钥', '每家模型厂商的密钥获取步骤', () => go('guide', 'keys'), { keywords: 'api key 密钥 指南 guide' });
  add('页面', '怎么导入聊天记录', 'ChatGPT、Claude、Gemini、DeepSeek 等的导出和导入方法', () => go('guide', 'import'), { keywords: 'import chat 导入 聊天' });
  if (edit) add('导入', '接续外部会话…', '粘贴或选择聊天记录，挑选要导入的内容', () => openSessionImport(S.sel.size === 1 && item([...S.sel][0])?.type === 'project' ? [...S.sel][0] : null), { keywords: 'import chat 导入' });
  add('外观', S.lang === 'en' ? '切换到中文' : 'Switch to English', '切换界面语言', () => { setLang(S.lang === 'en' ? 'zh' : 'en'); location.reload(); }, { keywords: 'language 语言 english 中文' });
  add('外观', document.documentElement.dataset.theme === 'dark' ? '切换到浅色界面' : '切换到深色界面', '切换深浅色', toggleTheme, { keywords: 'theme dark light' });
  return C;
}

// ---------- 快捷键 ----------
function keys(e) {
  if(e.isComposing||e.keyCode===229||document.querySelector('.vb-links-modal'))return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && !paletteOpen()) { e.preventDefault(); globalSearch(workspaceCallbacks()); return; }
  if (paletteOpen()) return;
  if (isTyping(e) || document.querySelector('.modal-wrap, .popover')) return;
  if (e.key === 'Escape' && S.previewing) { closeHistory(); return; }
  if (e.key === 'Escape' && S.stickerFilter) { setFilter(S.stickerFilter); return; }
  if (S.view !== 'board' || !S.board) return;
  const mod = e.metaKey || e.ctrlKey;
  const k = e.key.toLowerCase();
  if (mod && k === 'z') { e.preventDefault(); if (canEdit()) (e.shiftKey ? redo : undo)(); return; }
  if (mod && k === 'y') { e.preventDefault(); if (canEdit()) redo(); return; }
  if (mod && k === 'a') { e.preventDefault(); S.sel = new Set(S.doc.items.map((i) => i.id)); emit('sel'); return; }
  if (mod) return;
  if ((e.key === 'Delete' || e.key === 'Backspace') && canEdit()) { e.preventDefault(); removeSelected(); return; }
  if (e.key === 'Escape') { S.sel.clear(); S.selLink = null; setTool('select'); emit('sel'); return; }
  const focused = document.activeElement?.closest?.('.item');
  if (e.key === 'Enter' && focused && !S.sel.has(focused.dataset.id)) { S.sel = new Set([focused.dataset.id]); }
  if (e.key === 'Enter' && S.sel.size === 1) { const it = item([...S.sel][0]); if (it?.type === 'project') openRoom(it.id); else if (it?.type === 'hub') openDrawer('hub'); return; }
  if (e.key === '=' || e.key === '+') { zoomBy(1.2); return; }
  if (e.key === '-') { zoomBy(1 / 1.2); return; }
  if (e.key === '!' || (e.shiftKey && e.code === 'Digit1')) { fit(); return; }
  const tool = TOOLS.find((t) => t.key.toLowerCase() === k);
  if (tool && (!tool.edit || canEdit())) {
    if (tool.id === 'attach') document.querySelector('.canvas input[type=file]')?.click();
    else setTool(tool.id);
  }
}

// ---------- 邀请 ----------
async function handleInvite() {
  const m = /invite=([a-f0-9]{48})/.exec(location.hash);
  const token = m?.[1] || sessionStorage.getItem('relay:invite');
  if (!token) return false;
  history.replaceState(null, '', location.pathname);
  if (!S.config.supabaseUrl) { toast('这个邀请需要团队空间，但本机服务没有配置 Supabase。', 'error', 8000); return false; }
  if (!S.user) {
    sessionStorage.setItem('relay:invite', token);
    modal({ title: '你收到了画板邀请', body: h('p', {}, '登录或注册后会自动加入画板。邀请 24 小时内有效，只能使用一次。'),
      actions: [{ label: '稍后' }, { label: '登录并加入', primary: true, tip: '登录或注册后自动加入这张画板', onClick: () => openLogin() }] });
    return false;
  }
  sessionStorage.removeItem('relay:invite');
  try {
    const r = await S.repo.acceptInvite(token);
    S.boards = await S.repo.listBoards();
    toast(`已作为${roleName(r.role)}加入画板`, 'ok');
    await switchBoard(r.board_id);
    return true;
  } catch (e) {
    toast(`邀请没有生效：${e.message}`, 'error', 8000);
    return false;
  }
}

// ---------- 启动 ----------
async function start() {
  S.lang = getLang();
  setLang(S.lang);
  if (S.lang === 'en') document.title = 'Vibe Board · Draw the relay between people and AI';
  initTheme();
  layout();
  initTooltips();
  installTestHook();
  setInterval(() => { if (peers.size) renderCursors(); }, 5000);
  on((reason) => {
    if(reason==='learning'){renderTop();}
    if(reason==='team-workflows'){renderTop();if(S.view==='inbox')clear($.page,inboxPage(workspaceCallbacks()));}
    if(reason==='doc')installCustomRoles(S.doc.customRoles);
    if(['doc','discussions','handoffs','models','team-workflows'].includes(reason)) refreshConversation();
    if (reason === 'presence') renderTop();
    if (reason === 'agents' && S.view === 'board') renderAgents();
    if(reason==='shared-activity'&&S.view==='board')renderBoard();
    if (reason === 'models' && S.view === 'board') renderBoard();
    if (reason === 'cursors') renderCursors();
    if (reason === 'follow') applyViewport();
    if (reason === 'doc') applySettings();
    if (reason === 'doc' || reason === 'sel' || reason === 'handoffs' || reason === 'scope' || reason === 'discussions') { if (S.view === 'board') renderAlt(); }
    if ((reason === 'hub' || reason === 'scope' || reason === 'sel') && (S.drawer === 'hub' || S.drawer === 'diary') && S.view === 'board') renderDrawer();
    if (reason === 'doc' || reason === 'discussions' || reason === 'handoffs') {
      if (S.drawer && S.drawer !== 'team' && S.view === 'board') renderDrawer();
      renderTop();
    }
  });
  window.addEventListener('keydown', keys);
  // 粘贴：像聊天的文字打开导入窗口，普通文字变成笔记，图片和文件变成附件
  document.addEventListener('paste', (e) => {
    if (S.view !== 'board' || !S.board || !canEdit() || isTyping(e) || document.querySelector('.modal-wrap, .popover, .palette-wrap')) return;
    const files = [...(e.clipboardData?.files || [])];
    if (files.length) { e.preventDefault(); takeFiles(files); return; }
    const text = e.clipboardData?.getData('text/plain') || '';
    if (!text.trim()) return;
    e.preventDefault();
    const selected = [...S.sel].find((id) => item(id)?.type === 'project') || null;
    if (looksLikeChat(text)) { openSessionImport(selected, { text }); return; }
    const c = centerWorld();
    const n = newNote({ x: c.x - 100, y: c.y - 50, text: text.slice(0, 2000) });
    commit((d) => d.items.push(n));
    S.sel = new Set([n.id]); emit('sel');
    toast('已把粘贴的文字放成一张笔记');
  });
  $.boardView.addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files') && canEdit()) { e.preventDefault(); $.boardView.classList.add('drop-over'); } });
  $.boardView.addEventListener('dragleave', (e) => { if (e.target === $.boardView || !$.boardView.contains(e.relatedTarget)) $.boardView.classList.remove('drop-over'); });
  $.boardView.addEventListener('drop', (e) => {
    $.boardView.classList.remove('drop-over');
    const files = [...(e.dataTransfer?.files || [])];
    if (!files.length || !canEdit()) return;
    e.preventDefault();
    takeFiles(files, { x: e.clientX, y: e.clientY });
  });
  window.addEventListener('beforeunload', () => persistNow());
  try { S.config = await api.config(); } catch (e) { S.config = {}; toast(e.message, 'error', 8000); }

  if (!S.demo && S.config.supabaseUrl && S.config.supabaseAnonKey) {
    cloud.initSupabase(S.config.supabaseUrl, S.config.supabaseAnonKey);
    S.user = await cloud.currentUser();
    let first = true;
    cloud.onAuth(async (user) => {
      if (first) { first = false; return; }
      if ((user?.id || null) === (S.user?.id || null)) return;
      leaveConversationBoard();S.user = user;
      await enterSpace();
    });
  }
  await enterSpace();
}

async function enterSpace() {
  S.view='loading';$.boardView.hidden=true;$.page.hidden=false;clear($.page,h('div.vb2-loading',{},W('Loading workspace…','正在读取工作空间……')));
  unsub();
  S.repo = S.user ? cloud.cloudRepo(S.user) : localRepo();
  S.board = null;
  if (S.user && (await handleInvite())) return;
  if (!S.user) await handleInvite();
  await openInitialBoard();
}

start();
