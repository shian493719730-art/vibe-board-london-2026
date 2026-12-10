// 多模型接入（服务端和网页共用）：像桌面客户端一样，读 .env 里配置了哪些厂商的密钥，自动列出可用模型、分档，并给每个 AI 岗位分配合适的模型。
// 大多数厂商提供与 OpenAI 兼容的接口；Anthropic 用它自己的 Messages 接口。地址都可以在 .env 里用 *_BASE_URL 覆盖。

export const PROVIDERS = [
  { id: 'openai', name: 'OpenAI', keyEnv: 'OPENAI_API_KEY', baseEnv: 'OPENAI_BASE_URL', modelEnv: 'OPENAI_MODEL', base: 'https://api.openai.com/v1', kind: 'openai', console: 'https://platform.openai.com/api-keys', region: 'global' },
  { id: 'anthropic', name: 'Anthropic Claude', keyEnv: 'ANTHROPIC_API_KEY', baseEnv: 'ANTHROPIC_BASE_URL', modelEnv: 'ANTHROPIC_MODEL', base: 'https://api.anthropic.com/v1', kind: 'anthropic', console: 'https://console.anthropic.com/settings/keys', region: 'global' },
  { id: 'google', name: 'Google Gemini', keyEnv: 'GEMINI_API_KEY', baseEnv: 'GEMINI_BASE_URL', modelEnv: 'GEMINI_MODEL', base: 'https://generativelanguage.googleapis.com/v1beta/openai', kind: 'openai', console: 'https://aistudio.google.com/apikey', region: 'global' },
  { id: 'deepseek', name: 'DeepSeek', keyEnv: 'DEEPSEEK_API_KEY', baseEnv: 'DEEPSEEK_BASE_URL', modelEnv: 'DEEPSEEK_MODEL', base: 'https://api.deepseek.com/v1', kind: 'openai', console: 'https://platform.deepseek.com/api_keys', region: 'cn' },
  { id: 'moonshot', name: 'Moonshot Kimi', keyEnv: 'MOONSHOT_API_KEY', baseEnv: 'MOONSHOT_BASE_URL', modelEnv: 'MOONSHOT_MODEL', base: 'https://api.moonshot.cn/v1', kind: 'openai', console: 'https://platform.moonshot.cn/console/api-keys', region: 'cn' },
  { id: 'qwen', name: '通义千问 Qwen', keyEnv: 'DASHSCOPE_API_KEY', baseEnv: 'DASHSCOPE_BASE_URL', modelEnv: 'DASHSCOPE_MODEL', base: 'https://dashscope.aliyuncs.com/compatible-mode/v1', kind: 'openai', console: 'https://bailian.console.aliyun.com/', region: 'cn' },
  { id: 'zhipu', name: '智谱 GLM', keyEnv: 'ZHIPU_API_KEY', baseEnv: 'ZHIPU_BASE_URL', modelEnv: 'ZHIPU_MODEL', base: 'https://open.bigmodel.cn/api/paas/v4', kind: 'openai', console: 'https://open.bigmodel.cn/usercenter/apikeys', region: 'cn' },
  { id: 'doubao', name: '豆包 火山方舟', keyEnv: 'ARK_API_KEY', baseEnv: 'ARK_BASE_URL', modelEnv: 'ARK_MODEL', base: 'https://ark.cn-beijing.volces.com/api/v3', kind: 'openai', console: 'https://console.volcengine.com/ark', region: 'cn' },
  { id: 'siliconflow', name: '硅基流动 SiliconFlow', keyEnv: 'SILICONFLOW_API_KEY', baseEnv: 'SILICONFLOW_BASE_URL', modelEnv: 'SILICONFLOW_MODEL', base: 'https://api.siliconflow.cn/v1', kind: 'openai', console: 'https://cloud.siliconflow.cn/account/ak', region: 'cn' },
  { id: 'mistral', name: 'Mistral', keyEnv: 'MISTRAL_API_KEY', baseEnv: 'MISTRAL_BASE_URL', modelEnv: 'MISTRAL_MODEL', base: 'https://api.mistral.ai/v1', kind: 'openai', console: 'https://console.mistral.ai/api-keys', region: 'global' },
  { id: 'xai', name: 'xAI Grok', keyEnv: 'XAI_API_KEY', baseEnv: 'XAI_BASE_URL', modelEnv: 'XAI_MODEL', base: 'https://api.x.ai/v1', kind: 'openai', console: 'https://console.x.ai', region: 'global' },
  { id: 'groq', name: 'Groq', keyEnv: 'GROQ_API_KEY', baseEnv: 'GROQ_BASE_URL', modelEnv: 'GROQ_MODEL', base: 'https://api.groq.com/openai/v1', kind: 'openai', console: 'https://console.groq.com/keys', region: 'global' },
  { id: 'openrouter', name: 'OpenRouter', keyEnv: 'OPENROUTER_API_KEY', baseEnv: 'OPENROUTER_BASE_URL', modelEnv: 'OPENROUTER_MODEL', base: 'https://openrouter.ai/api/v1', kind: 'openai', console: 'https://openrouter.ai/keys', region: 'global', many: true },
  { id: 'together', name: 'Together AI', keyEnv: 'TOGETHER_API_KEY', baseEnv: 'TOGETHER_BASE_URL', modelEnv: 'TOGETHER_MODEL', base: 'https://api.together.xyz/v1', kind: 'openai', console: 'https://api.together.ai/settings/api-keys', region: 'global', many: true },
  { id: 'ollama', name: 'Ollama（本机）', keyEnv: null, baseEnv: 'OLLAMA_BASE_URL', modelEnv: 'OLLAMA_MODEL', base: 'http://127.0.0.1:11434/v1', kind: 'openai', local: true, console: 'https://ollama.com/download', region: 'local' },
  { id: 'lmstudio', name: 'LM Studio（本机）', keyEnv: null, baseEnv: 'LMSTUDIO_BASE_URL', modelEnv: 'LMSTUDIO_MODEL', base: 'http://127.0.0.1:1234/v1', kind: 'openai', local: true, console: 'https://lmstudio.ai', region: 'local' },
  { id: 'custom', name: '自定义（OpenAI 兼容）', keyEnv: 'CUSTOM_API_KEY', baseEnv: 'CUSTOM_BASE_URL', modelEnv: 'CUSTOM_MODEL', base: '', kind: 'openai', region: 'custom', optionalKey: true },
];
export const PROVIDER_BY_ID = Object.fromEntries(PROVIDERS.map((p) => [p.id, p]));

// 每个任务想要的能力档位，按优先顺序
export const TASKS = {
  analyst: { tiers: ['strong', 'balanced', 'fast'], why: '要把需求拆成可验收的条目，优先用推理强的模型' },
  planner: { tiers: ['strong', 'balanced', 'fast'], why: '要权衡分工和风险，优先用推理强的模型' },
  maker: { tiers: ['strong', 'balanced', 'fast'], why: '产出成果正文，优先用能力强的模型' },
  reviewer: { tiers: ['strong', 'balanced', 'fast'], why: '逐项核对需要严谨，优先用推理强的模型；尽量和交付制作用不同厂商，保持独立' },
  coordinator: { tiers: ['fast', 'balanced', 'strong'], why: '汇总进展频繁、内容短，用快速便宜的模型' },
  archivist: { tiers: ['fast', 'balanced', 'strong'], why: '整理归档摘要，用快速便宜的模型' },
  orchestrator: { tiers: ['balanced', 'fast', 'strong'], why: '统筹聊天和日记要快，也要看得全，用均衡的模型' },
  prompt: { tiers: ['balanced', 'strong', 'fast'], why: 'Prompt 优化要理解意图和方法，用均衡的模型' },
};

const EXCLUDE = /embed|embedding|tts|whisper|audio|transcri|speech|dall-e|image|imagine|banana|seedream|seedance|kling|flux|midjourney|stable-diffusion|vision-preview|moderation|rerank|realtime|search-preview|computer-use|ocr|guard|sora|veo|aqa|bge|clip|davinci|babbage|text-similarity|instruct$|-edit|lyria|tts|asr|paraformer|cosyvoice|wanx/i;
const STRONG = /opus|ultra|reasoner|thinking|-r1|\br1\b|o1(?!-mini)|o3(?!-mini)|o4(?!-mini)|gpt-([5-9]|[1-9]\d)(?!.*(mini|nano))|gpt-4\.5|sonnet|-pro\b|-pro-|pro-preview|grok-[3-9](?!.*(mini|fast))|qwen3?-max|glm-[4-9]\.?[5-9]?(?!.*(air|flash|x))|kimi-k2|large|405b|235b|671b|deepseek-v[3-9]/i;
const FAST_WORDS = new Set(['mini', 'nano', 'flash', 'haiku', 'lite', 'small', 'tiny', 'turbo', 'instant', 'fast', 'air', 'speed', 'ministral', 'micro']);
// 按词判断，避免把 gemini 里的 “mini” 当成小模型
function isFast(id) {
  return id.toLowerCase().split(/[-_.:/\s]+/).some((w) => FAST_WORDS.has(w) || (/^(\d+(\.\d+)?)b$/.test(w) && parseFloat(w) <= 14));
}

export function classify(id = '') {
  if (EXCLUDE.test(id)) return null;
  if (isFast(id) && !/opus|sonnet|ultra/i.test(id)) return 'fast';
  if (STRONG.test(id)) return 'strong';
  return 'balanced';
}

function versionScore(id) {
  const nums = [...String(id).matchAll(/(\d+)(?:[.-](\d{1,2}))?/g)]
    .map((m) => Number(m[1]) + (m[2] ? Number(m[2]) / 10 : 0))
    .filter((n) => n < 100); // 忽略日期戳
  const v = nums.length ? Math.max(...nums) : 0;
  let s = v;
  if (/preview|exp|beta|alpha|test/i.test(id)) s -= 0.5;
  if (/latest/i.test(id)) s += 0.3;
  if (/\d{6,8}/.test(id)) s -= 0.1; // 带日期的快照排在别名后面
  return s;
}

export function rank(models, preferred) {
  return [...models].sort((a, b) => (b.id === preferred) - (a.id === preferred) || versionScore(b.id) - versionScore(a.id) || a.id.localeCompare(b.id));
}

// 根据检测到的模型自动分配：models = [{provider, id, tier, preferred}]
export function autoAssign(models, providerOrder = PROVIDERS.map((p) => p.id)) {
  models = models.filter(m => m.textOutput !== false && m.verification?.state !== 'failed');
  const verified = models.filter(m => m.verification?.state === 'passed');
  if (verified.length) models = verified;
  const out = {};
  const byTier = (tier, filter = () => true) => {
    const pool = models.filter((m) => m.tier === tier && filter(m));
    if (!pool.length) return null;
    // 先按厂商顺序（你在 .env 里配置的第一家优先），再按版本和首选模型排
    const order = (m) => providerOrder.indexOf(m.provider);
    pool.sort((a, b) => (b.preferred ? 1 : 0) - (a.preferred ? 1 : 0) || order(a) - order(b) || versionScore(b.id) - versionScore(a.id));
    return pool[0];
  };
  for (const [task, cfg] of Object.entries(TASKS)) {
    let pick = null;
    let note = cfg.why;
    if (task === 'reviewer' && out.maker) {
      for (const tier of cfg.tiers.slice(0, 2)) {
        pick = byTier(tier, (m) => m.provider !== out.maker.provider);
        if (pick) { note = `${cfg.why}（已选和交付制作不同的厂商）`; break; }
      }
      if (!pick) note = `${cfg.why}（只有一家厂商可用，暂时和交付制作同一家）`;
    }
    for (const tier of cfg.tiers) { if (pick) break; pick = byTier(tier); }
    if (pick) out[task] = { provider: pick.provider, model: pick.id, tier: pick.tier, reason: note };
  }
  return out;
}

