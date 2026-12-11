import {readSSE} from '../shared/stream.js';
import directory from './directory.json';
import {classify,autoAssign,TASKS,PROVIDER_BY_ID} from '../shared/providers.js';
import audit from './model-audit.json';
import {attachVerification,verificationScopes} from '../shared/model-verification.js';
import {HttpError} from './openai.js';
let env={};export function configure(v){env=v}
export async function detect(){const keys=JSON.parse(env.MODEL_KEYS_JSON||'{}');const raw=directory.map(p=>({id:p.id,name:p.name,kind:p.protocol,base:p.baseUrl,preferred:p.defaultModel,keyEnv:'服务端安全配置',keySource:'服务端安全配置',keyMasked:'••••',status:keys[p.id]?'ok':'missing',models:[...new Set([...(p.models||[]),p.defaultModel].filter(Boolean))].map(id=>({id,tier:p.modelInfo?.[id]?.textOutput===false?null:classify(id),textOutput:p.modelInfo?.[id]?.textOutput!==false&&!!classify(id)}))}));const providers=attachVerification(raw,audit,await verificationScopes(keys,JSON.parse(env.MODEL_VERIFICATION_SCOPES_JSON||'{}')));const models=providers.filter(p=>p.status==='ok').flatMap(p=>p.models.filter(m=>m.textOutput).map(m=>({...m,provider:p.id})));return {checkedAt:new Date().toISOString(),auditAt:audit.updatedAt,providers,assignment:autoAssign(models,providers.map(p=>p.id)),tasks:TASKS}}
export async function chat(_,messages,{task='prompt',route,lang='zh',onDelta,signal}={}){
 const d=await detect(),r=route||d.assignment[task]||d.assignment.prompt;
 const p=directory.find(p=>p.id===r?.provider),key=JSON.parse(env.MODEL_KEYS_JSON||'{}')[p?.id];
 if(!p||!key)throw new HttpError(503,'模型连接尚未配置');
 const model=r.model,candidate=d.providers.find(x=>x.id===p.id)?.models.find(x=>x.id===model);
 if(!candidate?.textOutput)throw new HttpError(400,'Choose a text model from the connected catalog.');
 const started=Date.now(),msgs=messages.map(m=>({...m,content:m.content+(m.role==='system'&&lang==='en'?'\nWrite prose in English. Preserve JSON field names, identifiers and schema enum values exactly.':'')}));
 let path,body,headers={'content-type':'application/json',Authorization:'Bearer '+key};
 if(p.protocol==='anthropic'){
   path='/messages';headers['x-api-key']=key;headers['anthropic-version']='2023-06-01';
   body={model,max_tokens:4096,system:msgs.filter(m=>m.role==='system').map(m=>m.content).join('\n'),messages:msgs.filter(m=>m.role!=='system')};
 }else if(p.protocol==='responses'){path='/responses';body={model,input:msgs,max_output_tokens:4096,store:false};}
 else{path='/chat/completions';body={model,messages:msgs,max_tokens:4096};}
 if(onDelta)body.stream=true;
 const abort=signal?AbortSignal.any([signal,AbortSignal.timeout(90000)]):AbortSignal.timeout(90000);
 const endpoint=p.baseUrl.replace(/\/$/,'')+path;
 let response=await fetch(endpoint,{method:'POST',headers,body:JSON.stringify(body),signal:abort});
 if(onDelta&&[400,422,501].includes(response.status)){const error=(await response.clone().text()).slice(0,4000);if(/stream.*(?:unsupported|not supported|not allowed|invalid)|unsupported.*stream|不支持.*流式|流式.*不支持/i.test(error)){delete body.stream;response=await fetch(endpoint,{method:'POST',headers,body:JSON.stringify(body),signal:abort});}}
 if(!response.ok)throw new HttpError(502,'The model request failed. Retry or choose another model.');
 let text='',actual=model,usage=null,id=null,streamed=false;
 if(onDelta&&response.headers.get('content-type')?.includes('text/event-stream')){
   await readSSE(response.body,(_event,raw)=>{
     if(raw==='[DONE]')return;let event;try{event=JSON.parse(raw);}catch{throw new HttpError(502,'Invalid provider stream');}
     if(event.type==='error'||event.error||event.type==='response.failed'||event.type==='response.incomplete')throw new HttpError(502,'The provider stream did not complete.');
     const delta=event.choices?.[0]?.delta?.content || (event.type==='response.output_text.delta'?event.delta:'') || (event.type==='content_block_delta'&&event.delta?.type==='text_delta'?event.delta.text:'');
     if(typeof delta==='string'&&delta){text+=delta;streamed=true;onDelta(delta);}
     if(text.length>160000)throw new HttpError(502,'The model response is too large.');
     actual=event.model||event.message?.model||event.response?.model||actual;id=event.id||event.message?.id||event.response?.id||id;
     const reported=event.usage||event.message?.usage||event.response?.usage;if(reported)usage={...usage,...reported};
     if(event.choices?.[0]?.finish_reason==='length'||event.delta?.stop_reason==='max_tokens')throw new HttpError(502,'The model reached its output limit. Ask for a shorter answer.');
   });
 }else{
   const data=await response.json();text=data.choices?.[0]?.message?.content||data.content?.map(x=>x.text||'').join('')||data.output_text||data.output?.flatMap(o=>o.content||[]).map(c=>c.text||'').join('')||'';
   actual=data.model||model;usage=data.usage;id=data.id;
 }
 if(!text.trim())throw new HttpError(502,'The model returned no text. Retry or choose another model.');
 return {text,model:actual,provider:p.id,providerName:p.name,id,usage,ms:Date.now()-started,how:route?'manual':'auto',streamed};
}
export {PROVIDER_BY_ID};
