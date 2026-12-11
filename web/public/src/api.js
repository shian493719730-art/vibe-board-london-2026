import { S, ls } from './store.js';
import * as demo from './demo.js';
import {traceRequest,traceResult} from './activity.js';
import {readSSE} from '../../shared/stream.js';

const TOKEN_KEY = 'relay:relay-token';
S.relay.token = ls.get(TOKEN_KEY, null);

// 在“模型”页手动指定的模型（按任务）；没指定的任务由本机服务自动分配
export const ROUTES_KEY = 'relay:routes';
export const routeFor = (task) => ls.get(ROUTES_KEY, {})[task] || null;
export function setRoute(task, route) {
  const all = ls.get(ROUTES_KEY, {});
  if (route) all[task] = route; else delete all[task];
  ls.set(ROUTES_KEY, all);
}

async function call(path, { method = 'GET', body, headers = {}, signal } = {}) {
  const scope={board:S.board?.id||'local',version:String(S.board?.version||0),user:S.user?.id,cloud:S.repo?.kind==='cloud',lang:S.lang||'en',token:S.relay.token,hosted:S.config.hosted};
  if (S.demo) return demo.handle(path, { method, body });
  const trace=method==='POST'&&/\/(agent\/run|roundtable\/(turn|summary)|prompt\/optimize|computer\/next)$/.test(path)?await traceRequest(path,body):null;
  let res;
  if(scope.user&&scope.cloud){const c=(await import('./cloud.js')).client();const session=c?(await c.auth.getSession()).data.session:null;if(S.user?.id!==scope.user||S.board?.id!==scope.board)throw new DOMException('Workspace changed','AbortError');if(session){headers['x-user-token']=session.access_token;if(scope.hosted)headers.authorization='Bearer '+session.access_token;}}
  try {
    res = await fetch(path.replace(/^\/api\//, '/workspace-api/'), {
      method, signal,
      headers: {
        'x-lang':scope.lang,'x-vibe-board':scope.board,'x-vibe-version':scope.version,
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(scope.token ? { authorization: `Bearer ${scope.token}` } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (cause) {
    if(cause.name==='AbortError'){await traceResult(trace,null,cause);throw cause;}
    const e=new Error('连不上本机 Vibe Board 服务。请确认终端里的 npm start 仍在运行。');await traceResult(trace,null,e);throw e;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(data.error || `请求失败（${res.status}）`);
    e.code = data.code;
    e.status = res.status;
    await traceResult(trace,null,e);throw e;
  }
  await traceResult(trace,data,null);
  return data;
}

async function coordinator(body,signal,onEvent){
  const payload={...body,route:body.route||routeFor('orchestrator')};
  if(!onEvent)return call('/api/coordinator',{method:'POST',body:payload,signal});
  const board=S.board?.id,user=S.user?.id;
  const headers={'content-type':'application/json','x-lang':S.lang||'en','x-vibe-board':S.board?.id||'local','x-vibe-version':String(S.board?.version||0),accept:'text/event-stream'};
  if(S.relay.token)headers.authorization='Bearer '+S.relay.token;
  if(user&&S.repo?.kind==='cloud'){const c=(await import('./cloud.js')).client();const session=c?(await c.auth.getSession()).data.session:null;if(board!==S.board?.id||user!==S.user?.id)throw new DOMException('Workspace changed','AbortError');if(session){if(S.config.hosted)headers.authorization='Bearer '+session.access_token;headers['x-user-token']=session.access_token;}}
  const response=await fetch('/workspace-api/coordinator',{method:'POST',headers,body:JSON.stringify({...payload,stream:true}),signal});
  if(!response.ok){const data=await response.json().catch(()=>({}));throw Object.assign(new Error(data.error||'Coordinator request failed'),{status:response.status});}
  if(!response.headers.get('content-type')?.includes('text/event-stream'))return response.json();
  let answer;
  await readSSE(response.body,(event,data)=>{const value=JSON.parse(data);if(event==='error')throw new Error(value.message);if(event==='answer')answer=value;onEvent(event,value);});
  if(!answer)throw Error('The response ended before it was complete. Please retry.');return answer;
}
export const api = {
  coordinator,
  reviewAnswer:(payload,signal)=>call('/api/coordinator/review',{method:'POST',body:payload,signal}),
  batch:payload=>call('/api/batch',{method:'POST',body:{...payload,lang:S.lang}}),
  transcribe:(payload,signal)=>call('/api/speech/transcribe',{method:'POST',body:payload,signal}),
  integrations:payload=>call('/api/integrations',{method:'POST',body:payload}),
  draftAction:payload=>call('/api/drafts/action',{method:'POST',body:payload}),
  localAudit:()=>call('/api/audit'),
  localRuntime:()=>call('/api/runtime-policy'),
  saveLocalPolicy:policy=>call('/api/runtime-policy',{method:'POST',body:{policy}}),
  localFeedback:payload=>call('/api/model-feedback',{method:'POST',body:payload}),
  appendAudit:payload=>call('/api/audit/append',{method:'POST',body:payload}),
  learningQuiz:sources=>call('/api/learning/quiz',{method:'POST',body:{sources,route:routeFor('orchestrator')}}),
  config: () => call('/api/config'),
  openaiStatus: (refresh) => call(`/api/openai/status${refresh ? '?refresh' : ''}`),
  verify: () => call('/api/openai/verify', { method: 'POST', body: { route: routeFor('prompt') } }),
  models: (refresh) => call(`/api/models${refresh ? '?refresh' : ''}`),
  testModel: (provider, model) => call('/api/models/test', { method: 'POST', body: { provider, model } }),
  runAgent: (role, context, {signal}={}) => call('/api/agent/run', { method: 'POST', signal,body: { role, context, route: context.modelRoute || routeFor(role) } }),
  hubChat: (context) => call('/api/orchestrator/chat', { method: 'POST', body: { context, route: routeFor('orchestrator') } }),
  hubDiary: (context) => call('/api/orchestrator/diary', { method: 'POST', body: { context, route: routeFor('orchestrator') } }),
  rtTurn: (payload) => call('/api/roundtable/turn', { method: 'POST', body: { ...payload, route: payload.context?.modelRoute || routeFor(payload.role) } }),
  rtSummary: (payload) => call('/api/roundtable/summary', { method: 'POST', body: { ...payload, route: payload.route || routeFor('orchestrator') } }),
  computerNext: (payload) => call('/api/computer/next', {method:'POST',body:payload}),
  optimize: (payload) => call('/api/prompt/optimize', { method: 'POST', body: { ...payload, route: routeFor('prompt') } }),
  skills: (q = '', goal = '') => call(`/api/skills?q=${encodeURIComponent(q)}&goal=${encodeURIComponent(goal)}`),
  skillBody: (id) => call(`/api/skills/body?id=${encodeURIComponent(id)}`),
  refreshSkills: (ticket) => call('/api/skills/refresh', { method: 'POST', body: {}, headers: { 'x-relay-ticket': ticket } }),
  relayStatus: () => call('/api/relay/status'),
  newCode: () => call('/api/relay/code', { method: 'POST', body: {} }),
  async pairLocal(scopes){
    const r=await call('/api/relay/local-confirm',{method:'POST',body:{confirmed:true,scopes}});S.relay.token=r.token;ls.set(TOKEN_KEY,r.token);return r;
  },
  async pair(code, scopes) {
    const r = await call('/api/relay/pair', { method: 'POST', body: { code, scopes } });
    S.relay.token = r.token;
    ls.set(TOKEN_KEY, r.token);
    return r;
  },
  async unpair() {
    if(S.config.hosted)await call('/api/relay/revoke',{method:'POST',body:{}});
    else await call('/api/relay/revoke', { method: 'POST', body: {} }).catch(() => {});
    S.relay.token = null;
    ls.del(TOKEN_KEY);
  },
  requestConfirm: (action, detail) => call('/api/relay/confirmations', { method: 'POST', body: { action, detail } }),
  decide: (id, approve) => call(`/api/relay/confirmations/${id}`, { method: 'POST', body: { approve } }),
};
