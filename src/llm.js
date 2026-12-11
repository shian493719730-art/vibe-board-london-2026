import {applyExecutionProfiles,preferredVerifiedRoute,prioritizeAssignment} from '../shared/reliability.js';
import {governedChat} from '../shared/governed-model.js';
import {cloudMeterServices} from '../shared/meter-service.js';
import {callProvider,protocolFor} from '../shared/provider-transport.js';
import directory from './directory.json';
import {classify,autoAssign,TASKS,PROVIDER_BY_ID} from '../shared/providers.js';
import audit from './model-audit.json';
import {attachVerification,verificationScopes} from '../shared/model-verification.js';
import {HttpError} from './openai.js';
let env={};export function configure(v){env=v}
export async function detect(){const keys=JSON.parse(env.MODEL_KEYS_JSON||'{}');const raw=directory.map(p=>({id:p.id,name:p.name,kind:p.protocol,base:p.baseUrl,preferred:p.defaultModel,keyEnv:'服务端安全配置',keySource:'服务端安全配置',keyMasked:'••••',status:keys[p.id]?'ok':'missing',models:[...new Set([...(p.models||[]),p.defaultModel].filter(Boolean))].map(id=>({id,tier:p.modelInfo?.[id]?.textOutput===false?null:classify(id),textOutput:p.modelInfo?.[id]?.textOutput!==false&&!!classify(id)}))}));const providers=attachVerification(raw,audit,await verificationScopes(keys,JSON.parse(env.MODEL_VERIFICATION_SCOPES_JSON||'{}')));applyExecutionProfiles(providers);const models=providers.filter(p=>p.status==='ok').flatMap(p=>p.models.filter(m=>m.textOutput).map(m=>({...m,provider:p.id})));const preferredRoute=preferredVerifiedRoute(providers,env.PREFERRED_MODEL_ROUTE_JSON);return {checkedAt:new Date().toISOString(),auditAt:audit.updatedAt,providers,assignment:prioritizeAssignment(autoAssign(models,providers.map(p=>p.id)),preferredRoute),reliability:{preferredRoute,fallbackEnabled:env.MODEL_RELIABILITY_FALLBACK==='true'},tasks:TASKS}}
async function transport(_,messages,options){
 const p=directory.find(p=>p.id===options.route?.provider),key=JSON.parse(env.MODEL_KEYS_JSON||'{}')[p?.id];
 if(!p||!key)throw new HttpError(503,'Model connection is not configured.');
 const d=await detect(),m=d.providers.find(x=>x.id===p.id)?.models.find(x=>x.id===options.route.model);
 return callProvider({...p,key,protocol:protocolFor(p,m)},messages,{...options,model:options.route.model});
}
export async function chat(context,messages,options={}){
 const config=env;if(!context?.runtimeContext?.boardId)throw new HttpError(403,'A board-bound model context is required.');
 const d=await detect();return governedChat({messages,options:{...options,preferredRoute:d.reliability?.preferredRoute,allowReliableFallback:d.reliability?.fallbackEnabled},providers:d.providers,context:context.runtimeContext,services:cloudMeterServices(config,context.runtimeContext.access),transport:(m,o)=>transport(context,m,o)});
}
export {PROVIDER_BY_ID};
