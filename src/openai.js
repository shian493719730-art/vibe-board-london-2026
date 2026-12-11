// 通用的错误类型、JSON 解析，以及连接页用到的“模型连接概况”和“虚构请求验证”。
// 具体调用哪家模型见 llm.js 和 providers.js。
export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    Object.assign(this, extra);
  }
}

export function parseJson(text) {
  const clean = String(text || '').replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, '').trim();
  try {
    return JSON.parse(clean);
  } catch {
    const m = clean.match(/\{[\s\S]*\}/);
    if (m) { try { return JSON.parse(m[0]); } catch { /* 落到下面 */ } }
    throw new HttpError(502, '模型没有返回可解析的 JSON，请重试。', { raw: clean.slice(0, 400) });
  }
}

// 连接页用的概况：有几家厂商可用、默认用哪个模型
export async function status(env, { refresh = false } = {}) {
  const { detect } = await import('./llm.js');
  const d = await detect(env, { refresh });
  const ok = d.providers.filter((p) => p.status === 'ok');
  const def = d.assignment.prompt;
  return {
    connection: ok.length ? 'ok' : d.providers.some((p) => p.status === 'error') ? 'error' : 'missing',
    providers: ok.map((p) => p.name),
    providerCount: ok.length,
    modelCount: ok.reduce((n, p) => n + p.models.length, 0),
    model: def ? def.model : '',
    provider: def ? def.provider : '',
    keySource: ok.length ? [...new Set(ok.map(p=>p.keySource))].join(' / ') : '未配置',
    envFile: env.envFile,
    envFileExists: env.envFileExists,
    detail: ok.length ? `已连接 ${ok.map((p) => p.name).join('、')}` : '还没有可用的模型厂商',
    checkedAt: d.checkedAt,
  };
}

// 发一条虚构的小请求，确认模型真的能回应
export async function verify(env, { route, lang } = {}) {
  const { chat } = await import('./llm.js');
  const messages = [
    { role: 'system', content: '你是 Vibe Board 的连接自检助手。只输出一个 JSON 对象。' },
    { role: 'user', content: '这是一条虚构的连接测试。虚构项目：「青柠社区」图书角预约。请返回 JSON：{"ok":true,"echo":"用不超过20个字复述项目名","role_count":7}' },
  ];
  const r = await chat(env, messages, { json: true, task: 'prompt', route, lang, timeoutMs: 45000,noCache:true });
  return { ...r, parsed: parseJson(r.text) };
}
