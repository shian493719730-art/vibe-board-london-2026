import {reviewAnswer} from '../shared/answer-review.js';
import {runScheduledBrief} from '../shared/scheduled-brief.js';
import {batchAction} from '../shared/batch.js';
import {publicAuthSettings} from '../shared/enterprise-auth.js';
import {connectorAction} from '../shared/integrations.js';
import {draftAction} from '../shared/draft-review.js';
import {generateQuiz} from '../shared/learning.js';
import assets from './assets.json';
import {coordinate} from '../shared/coordinator.js';
import {coordinatorStream} from '../shared/stream.js';
import {planComputer} from '../shared/computer.js';
import {configure,detect,chat} from './llm.js';
import {runAgent,orchestratorChat,writeDiary,roundtableTurn,roundtableSummary} from './agents.js';
import {optimize} from './prompt.js';
import * as skills from './skills.js';
import * as openai from './openai.js';
import {MODEL_SCOPE,modelConsent,grantModelConsent,revokeModelConsent} from './consent.js';
const limits=new Map();
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
export default {async fetch(req,env){configure(env);const url=new URL(req.url),path=url.pathname.replace('/workspace-api/','/api/');const origin=req.headers.get('origin');if(req.method!=='GET'&&origin!==url.origin&&path!=='/api/internal/daily-brief')return json({error:'同源请求必需'},403);try{if(path==='/api/internal/daily-brief'){if(req.method!=='POST')return json({error:'POST required'},405);const raw=await req.text();if(raw.length>4000)return json({error:'Request too large'},413);return json(await runScheduledBrief(env,JSON.parse(raw),{providers:(await detect()).providers,keys:JSON.parse(env.MODEL_KEYS_JSON||'{}')}));}if(!path.startsWith('/api/')){const a=assets[url.pathname]||(!url.pathname.includes('.')?assets['/']:null);if(!a)return new Response('Not found',{status:404});return new Response(a.text,{headers:{'content-type':a.type,'cache-control':'no-cache'}})}
 if(path==='/api/config')return json({supabaseUrl:env.SUPABASE_URL,supabaseAnonKey:env.SUPABASE_PUBLISHABLE_KEY,hosted:true,authSettings:await publicAuthSettings(env.SUPABASE_URL,env.SUPABASE_PUBLISHABLE_KEY,env.ENTERPRISE_AUTH_PROVIDERS_JSON)});
 if(path==='/api/models')return json(await detect());
 if(path==='/api/openai/status')return json(await openai.status({envFileExists:true}));
 if(path==='/api/skills')return json({...skills.catalog(),results:skills.search({q:url.searchParams.get('q')||'',goal:url.searchParams.get('goal')||''}).map(r=>({...r.skill,score:r.score}))});
 if(path==='/api/skills/body')return json(await skills.body(url.searchParams.get('id')));
 const access=req.headers.get('x-user-token')||'',bearer=(req.headers.get('authorization')||'').replace(/^Bearer /,'');
 if(path==='/api/relay/status'){const grant=await modelConsent(env,access);return json({paired:!!grant,available:[MODEL_SCOPE],scopes:grant?[MODEL_SCOPE]:[],pending:[],expiresAt:grant?.expires_at||null,pairedAt:grant?.created_at||null});}
 if(path==='/api/studio/auth')return json({connected:false,enabled:false,scope:[],installed:false});
 if(!access)return json({error:'请先登录团队空间，再授权模型调用'},401);
 const auth=await fetch(env.SUPABASE_URL+'/auth/v1/user',{headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,Authorization:'Bearer '+access}});if(!auth.ok)return json({error:'登录状态已过期，请重新登录'},401);const user=await auth.json();
 if(req.method!=='POST')return json({error:'Method not allowed'},405);if(Number(req.headers.get('content-length'))>262144)return json({error:'Request is too large'},413);const raw=await req.text();if(raw.length>262144)return json({error:'Request is too large'},413);let b;try{b=JSON.parse(raw)}catch{return json({error:'Invalid JSON'},400)}if(path==='/api/relay/local-confirm'){if(!b.confirmed||!b.scopes?.includes('model:invoke'))return json({error:'请确认模型调用范围'},400);return json(await grantModelConsent(env,access,user.id))}
 if(path==='/api/relay/revoke')return json(await revokeModelConsent(env,access,user.id));
 const board=req.headers.get('x-vibe-board');if(!board||!/^[0-9a-f-]{36}$/i.test(board))return json({error:'请先创建或打开云端团队画板'},403);
 const membership=await fetch(env.SUPABASE_URL+'/rest/v1/board_members?board_id=eq.'+board+'&user_id=eq.'+user.id+'&select=role',{headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,Authorization:'Bearer '+access}});const members=membership.ok?await membership.json():[];if(!Array.isArray(members)||!members.length)return json({error:'You do not have access to this board.'},403);if(['/api/agent/run','/api/computer/next','/api/drafts/action'].includes(path)&&!['owner','editor'].includes(members[0].role))return json({error:'Reviewers cannot run project agents.'},403);
 const context={runtimeContext:{boardId:board,userId:user.id,authenticated:true,access,boardVersion:req.headers.get('x-vibe-version')||'0',projectIds:b.context?.project?.id?[b.context.project.id]:[...new Set((b.sources||[]).map(s=>s.projectId).filter(Boolean))]}};
 if(path==='/api/batch'&&b.action!=='create')return json(await batchAction(env,context.runtimeContext,b,{key:JSON.parse(env.MODEL_KEYS_JSON||'{}')['official-openai']}));
 if(path==='/api/integrations'){if(b.action==='send'&&!['owner','editor'].includes(members[0].role))return json({error:'Editor required'},403);return json(await connectorAction(env,context.runtimeContext,b));}
 if(access!==bearer||!await modelConsent(env,access))return json({error:'请在授权页确认启用模型调用',code:'relay_scope'},403);
 const now=Date.now(),recent=(limits.get(user.id)||[]).filter(t=>now-t<3600000);if(recent.length>=30)return json({error:'本小时已达到调用上限，请稍后再试'},429);limits.set(user.id,[...recent,now]);
 const opts={route:b.route,lang:req.headers.get('x-lang')==='zh'?'zh':'en',objectIds:b.sources?.map(s=>s.id)||b.context?.objectIds||[]};
 switch(path){case'/api/coordinator/review':return json(await reviewAnswer(chat,context,b,opts));case'/api/batch':return json(await batchAction(env,context.runtimeContext,b,{providers:(await detect(env)).providers,key:JSON.parse(env.MODEL_KEYS_JSON||'{}')['official-openai']}));case'/api/drafts/action':return json(await draftAction(chat,context,b,opts));case'/api/learning/quiz':return json(await generateQuiz(chat,context,b,opts));case'/api/coordinator':if(b.stream)return coordinatorStream(extra=>coordinate(chat,context,b,{...opts,...extra}),{signal:req.signal});return json(await coordinate(chat,context,b,opts));case'/api/computer/next':return json(await planComputer((_,m,o)=>chat(context,m,o),b,opts));case'/api/agent/run':return json(await runAgent(context,b.role,b.context||{},opts));case'/api/orchestrator/chat':return json(await orchestratorChat(context,b.context||{},opts));case'/api/orchestrator/diary':return json(await writeDiary(context,b.context||{},opts));case'/api/roundtable/turn':return json(await roundtableTurn(context,b,opts));case'/api/roundtable/summary':return json(await roundtableSummary(context,b,opts));case'/api/prompt/optimize':return json(await optimize(context,b,opts));case'/api/openai/verify':return json(await openai.verify(context,opts));case'/api/models/test':{const r=await chat(context,[{role:'user',content:'Reply JSON {"ok":true}'}],{...opts,noCache:true,maxOutputTokens:64,route:{provider:b.provider,model:b.model}});return json({...r,parsed:openai.parseJson(r.text)})}default:return json({error:'此操作请在本机 Vibe Board 中使用'},400)}
 }catch(e){return json({error:e.status?e.message:'请求未完成，请稍后重试'},e.status||500)}}};
