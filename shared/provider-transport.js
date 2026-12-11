import {readSSE} from './stream.js';
export function protocolFor(provider,model={}){
 const configured=provider.protocol||provider.kind||'chat',results=model.verification?.results||{};
 if(results[configured]?.state==='passed')return configured;
 for(const protocol of ['responses','chat','anthropic'])if(results[protocol]?.state==='passed')return protocol;
 const types=(model.endpointTypes||[]).join(' ').toLowerCase();
 if(/responses/.test(types)&&!/chat/.test(types))return 'responses';
 if(/anthropic|messages/.test(types)&&!/responses|chat/.test(types))return 'anthropic';return configured;
}
export async function callProvider(provider,messages,{model,lang='en',onDelta,signal,maxOutputTokens=4096,timeoutMs=90000}={}){
 const start=Date.now(),protocol=provider.protocol||provider.kind;
 const msgs=messages.map(m=>({...m,content:m.content+(m.role==='system'&&lang==='en'?'\nWrite prose in English. Preserve JSON field names, identifiers and enum values.':'')}));
 let endpoint,body;const headers={'content-type':'application/json'};if(provider.key)headers.authorization='Bearer '+provider.key;
 if(protocol==='anthropic'){endpoint='/messages';if(provider.key)headers['x-api-key']=provider.key;headers['anthropic-version']='2023-06-01';body={model,max_tokens:maxOutputTokens,system:msgs.filter(m=>m.role==='system').map(m=>m.content).join('\n'),messages:msgs.filter(m=>m.role!=='system')};}
 else if(protocol==='responses'){endpoint='/responses';body={model,input:msgs,max_output_tokens:maxOutputTokens,store:false};}
 else{endpoint='/chat/completions';body={model,messages:msgs,max_tokens:maxOutputTokens};}
 if(onDelta)body.stream=true;
 const abort=signal?AbortSignal.any([signal,AbortSignal.timeout(timeoutMs)]):AbortSignal.timeout(timeoutMs),url=(provider.baseUrl||provider.base).replace(/\/$/,'')+endpoint;
 let response=await fetch(url,{method:'POST',headers,body:JSON.stringify(body),signal:abort});
 if(onDelta&&[400,422,501].includes(response.status)){const error=(await response.clone().text()).slice(0,4000);if(/stream.*(?:unsupported|not supported|not allowed|invalid)|unsupported.*stream|不支持.*流式|流式.*不支持/i.test(error)){delete body.stream;response=await fetch(url,{method:'POST',headers,body:JSON.stringify(body),signal:abort});}}
 if(!response.ok)throw Object.assign(new Error('The provider request failed. Retry or choose another permitted model.'),{status:502,providerStatus:response.status});
 let text='',actual=model,usage=null,id=null,streamed=false,firstTokenMs=null;
 if(onDelta&&response.headers.get('content-type')?.includes('text/event-stream')){
  await readSSE(response.body,(_event,raw)=>{
   if(raw==='[DONE]')return;let e;try{e=JSON.parse(raw);}catch{throw Object.assign(new Error('Invalid provider stream'),{status:502});}
   if(e.error||['error','response.failed','response.incomplete'].includes(e.type))throw Object.assign(new Error('The provider stream failed.'),{status:502});
   const delta=e.choices?.[0]?.delta?.content||(e.type==='response.output_text.delta'?e.delta:'')||(e.type==='content_block_delta'&&e.delta?.type==='text_delta'?e.delta.text:'');
   if(typeof delta==='string'&&delta){if(firstTokenMs===null)firstTokenMs=Date.now()-start;text+=delta;streamed=true;onDelta(delta);}
   if(text.length>160000)throw Object.assign(new Error('The model response is too large.'),{status:502});
   actual=e.model||e.message?.model||e.response?.model||actual;id=e.id||e.message?.id||e.response?.id||id;const u=e.usage||e.message?.usage||e.response?.usage;if(u)usage={...usage,...u};
   if(e.choices?.[0]?.finish_reason==='length'||e.delta?.stop_reason==='max_tokens')throw Object.assign(new Error('The model reached the output limit.'),{status:502,code:'output_limit'});
  });
 }else{
  const data=await response.json();text=data.choices?.[0]?.message?.content||data.content?.map(x=>x.text||'').join('')||data.output_text||data.output?.flatMap(o=>o.content||[]).map(c=>c.text||'').join('')||'';actual=data.model||model;usage=data.usage;id=data.id;
  if(data.choices?.[0]?.finish_reason==='length'||data.stop_reason==='max_tokens'||data.status==='incomplete')throw Object.assign(new Error('The model reached the output limit.'),{status:502,code:'output_limit'});
 }
 if(!text.trim())throw Object.assign(new Error('The provider returned no text.'),{status:502});
 return {text,model:actual,provider:provider.id,providerName:provider.name,id,usage,ms:Date.now()-start,firstTokenMs,streamed};
}
