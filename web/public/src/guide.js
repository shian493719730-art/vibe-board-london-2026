// 指南：怎么获取各家模型的 API 密钥、怎么把其他 AI 工具里的聊天导进来。
import { h, icon, clear, toast } from './ui.js';
import { PROVIDERS } from '../../shared/providers.js';
import { S } from './store.js';

// 各家额外要注意的地方；控制台地址在 shared/providers.js
const NOTES = {
  openai: '需要先在 Billing 页面充值，否则会提示额度不足。',
  anthropic: '需要先在控制台绑定付款方式或购买额度。',
  google: '在 Google AI Studio 里创建，有免费额度；部分国家和地区不可用。',
  deepseek: '国内手机号即可注册，按用量计费，价格较低。',
  moonshot: '国内站用默认地址；海外账号请在 .env 里加 MOONSHOT_BASE_URL=https://api.moonshot.ai/v1',
  qwen: '在阿里云百炼开通模型服务后创建 API Key；海外账号请把 DASHSCOPE_BASE_URL 改成 dashscope-intl 的地址。',
  zhipu: '在智谱开放平台注册后，到 API Keys 页面创建。',
  doubao: '火山方舟需要先开通对应模型；部分账号需要把“推理接入点 ID”填在 ARK_MODEL 里当作模型名。',
  siliconflow: '一个密钥可以用多家开源模型，适合想多试几种模型的情况。',
  mistral: '在 Mistral 控制台创建，部分模型有免费试用额度。',
  xai: '在 xAI 控制台创建密钥并充值。',
  groq: '有免费额度，响应速度很快，适合给“协作跟进”这类快任务用。',
  openrouter: '一个密钥可以调用几百个模型，适合不想分别注册多家的情况。',
  together: '汇集了很多开源模型，按用量计费。',
  ollama: '完全在本机运行，不需要密钥。安装后在终端运行 ollama pull qwen2.5:7b（或其他模型），再在 .env 里加 OLLAMA_BASE_URL。',
  lmstudio: '在 LM Studio 里下载模型，打开 Local Server 后，在 .env 里加 LMSTUDIO_BASE_URL。',
  custom: '任何兼容 OpenAI 接口的服务都可以接入，比如公司内部网关或其他平台。',
};
const REGION = { cn: '国内', global: '海外', local: '本机', custom: '自定义' };

function envLines(p) {
  if (p.id === 'ollama') return 'OLLAMA_BASE_URL=http://127.0.0.1:11434/v1';
  if (p.id === 'lmstudio') return 'LMSTUDIO_BASE_URL=http://127.0.0.1:1234/v1';
  if (p.id === 'custom') return 'CUSTOM_BASE_URL=https://你的服务地址/v1\nCUSTOM_API_KEY=你的密钥\nCUSTOM_MODEL=模型名';
  return `${p.keyEnv}=你的密钥\n# 可选：首选模型\n# ${p.modelEnv}=模型名`;
}

function copyBtn(text) {
  return h('button.btn.sm', { type: 'button', tip: '复制这几行，粘贴到项目根目录的 .env 文件里', onclick: async () => {
    try { await navigator.clipboard.writeText(text); toast('已复制', 'ok'); } catch { toast('复制失败，请手动选中复制'); }
  } }, '复制');
}

function keysSection(focus) {
  const region = S.guideRegion || 'all';
  const list = PROVIDERS.filter((p) => region === 'all' || p.region === region);
  const filters = [['all', '全部'], ['cn', '国内'], ['global', '海外'], ['local', '本机'], ['custom', '自定义']];
  return h('section.guide-section', {},
    h('div.alert', {},
      h('p', {}, '密钥只写在你电脑上项目根目录的 .env 文件里。Vibe Board 的本机服务读取后直接调用厂商接口，不会发给网页，也不会存到云端。'),
      h('p.small', {}, '填好一家或几家都可以。保存 .env 后，到“模型”页点“重新检测”，就会自动识别可用模型并分配给各个岗位。')),
    h('div.seg', { role: 'radiogroup', 'aria-label': '按地区筛选' }, filters.map(([k, n]) => h(`button.seg-btn${region === k ? '.on' : ''}`, {
      type: 'button', role: 'radio', 'aria-checked': region === k ? 'true' : 'false', tip: `只看${n}的厂商`,
      onclick: () => { S.guideRegion = k; S.rerenderGuide(); } }, n))),
    h('div.guide-grid', {}, list.map((p) => h(`article.guide-card${focus === p.id ? '.focus' : ''}`, { id: `guide-${p.id}` },
      h('header', {}, h('strong', {}, p.name), h('span.chip', { tip: '这家服务主要面向的地区' }, REGION[p.region])),
      h('ol.guide-steps', {},
        p.local
          ? [h('li', {}, '下载并安装：', h('a', { href: p.console, target: '_blank', rel: 'noopener', tip: '在新窗口打开官网' }, p.console)), h('li', {}, '在软件里下载一个模型并启动本机服务。')]
          : p.id === 'custom'
            ? [h('li', {}, '向服务提供方要到接口地址、密钥和模型名。')]
            : [h('li', {}, '打开控制台并登录：', h('a', { href: p.console, target: '_blank', rel: 'noopener', tip: '在新窗口打开这家厂商的密钥管理页面' }, p.console.replace(/^https:\/\//, ''))),
              h('li', {}, '新建一个 API Key，马上复制（很多平台只显示一次）。')],
        h('li', {}, '在 .env 里加上：', h('pre.env-lines', {}, envLines(p)), copyBtn(envLines(p)))),
      NOTES[p.id] ? h('p.muted.small', {}, NOTES[p.id]) : null))),
    h('p.muted.small', {}, '各家控制台的页面可能会改版，如果链接打不开，请以厂商官网的说明为准。'));
}

const PLATFORMS = [
  { name: 'ChatGPT', steps: ['导出全部：设置 → 数据控制 → 导出数据，邮件里下载压缩包，解压后把 conversations.json 拖到画板上，再选一段对话。', '只要一段：在对话页面全选复制，回到画板按 Ctrl+V。'] },
  { name: 'Claude', steps: ['导出全部：设置 → 隐私 → 导出数据，把下载的 conversations.json 拖到画板上，再选一段对话。', '只要一段：在对话页面全选复制，回到画板按 Ctrl+V。'] },
  { name: 'Gemini', steps: ['在对话页面全选复制，回到画板按 Ctrl+V。Gemini 没有单段导出；Google Takeout 导出的是活动记录，不推荐。'] },
  { name: 'DeepSeek、Kimi、豆包、通义、文心、元宝', steps: ['在对话页面选中内容复制，或用每条回答下面的“复制”按钮逐条复制，再到画板按 Ctrl+V。', '内容里带有“我：”“用户：”“DeepSeek：”这类标记时识别最准。'] },
  { name: '文本或 Markdown', steps: ['任何带有 “User:” “Assistant:”（或“我：”“AI：”）标记的文本都可以，拖 .txt / .md 文件进来，或直接粘贴。'] },
];

function importSection() {
  return h('section.guide-section', {},
    h('div.guide-ways', {},
      [['粘贴', '在画板上按 Ctrl+V（Mac 上 ⌘V），粘贴从其他 AI 工具复制的聊天内容。看起来像聊天就会打开导入窗口；普通文字会变成一张笔记。'],
        ['拖进来', '把导出的 .json / .txt / .md 文件拖到画板上。图片会变成拍立得附件。'],
        ['在项目里导入', '项目房间 → 对话 → 接续外部会话，导入的内容直接归到这个项目。']].map(([t, d], i) =>
        h('article.way', {}, h('span.way-n', {}, i + 1), h('div', {}, h('strong', {}, t), h('p.small', {}, d))))),
    h('h3.section-title', {}, '各个平台怎么拿到聊天内容'),
    h('div.guide-grid', {}, PLATFORMS.map((p) => h('article.guide-card', {}, h('header', {}, h('strong', {}, p.name)), h('ul.guide-steps', {}, p.steps.map((s) => h('li', {}, s)))))),
    h('div.alert', {}, h('p.small', {}, '识别和挑选都在你的浏览器里完成。导入前会列出所有消息和要点（决定、待办、代码、链接），没勾选的内容不会保存。')));
}

export function guideView(tab = 'keys', focus = null) {
  const box = h('section.page');
  const render = () => {
    const cur = S.guideTab || tab;
    clear(box,
      h('header.page-head', {}, h('h2', {}, '指南'), h('p.muted', {}, '两件常用的事：获取模型的 API 密钥，把其他 AI 工具里的聊天导进来。')),
      h('div.tabs.page-tabs', { role: 'tablist' }, [['keys', '获取 API 密钥', '每家模型厂商怎么拿到密钥、怎么写进 .env'], ['import', '导入聊天记录', '把 ChatGPT、Claude、Gemini、DeepSeek 等的聊天内容导进来']].map(([k, n, tip]) =>
        h(`button.tab${cur === k ? '.on' : ''}`, { type: 'button', role: 'tab', 'aria-selected': cur === k ? 'true' : 'false', tip, onclick: () => { S.guideTab = k; render(); } }, icon(k === 'keys' ? 'key' : 'import', 15), n))),
      cur === 'keys' ? keysSection(focus) : importSection());
    if (focus) requestAnimationFrame(() => box.querySelector(`#guide-${focus}`)?.scrollIntoView({ block: 'center' }));
  };
  S.rerenderGuide = render;
  S.guideTab = tab;
  render();
  return box;
}
