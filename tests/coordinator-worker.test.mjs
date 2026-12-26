import test from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';
import {readSSE} from '../shared/stream.js';
import {fileURLToPath} from 'node:url';
const compiled=await build({entryPoints:[fileURLToPath(new URL('../src/index.js',import.meta.url))],write:false,bundle:true,format:'esm',platform:'node',logLevel:'silent'});
const worker=(await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'))).default;
const env={SUPABASE_URL:'https://fixture.invalid',SUPABASE_PUBLISHABLE_KEY:'fixture-public-key',MODEL_POLICY_SIGNING_KEY:'fictional-signing-key',MODEL_KEYS_JSON:JSON.stringify({'official-openai':'fictional-key'})};
const board='00000000-0000-4000-8000-000000000001';
test('hosted coordinator preserves auth, consent, membership and read-only streaming boundaries',async()=>{
 const original=globalThis.fetch;let role='owner',consent=true,providerCalls=0;
 globalThis.fetch=async(url,options={})=>{
  url=String(url);const json=value=>new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});
  if(url.startsWith(env.SUPABASE_URL+'/auth/'))return json({id:'fixture-user'});
  if(url.includes('/model_consents?'))return json(consent?[{scopes:['model:invoke'],expires_at:new Date(Date.now()+60000).toISOString()}]:[]);
  if(url.includes('/rpc/workspace_runtime'))return json({boardPolicy:{},orgPolicy:{},policyRevision:'fixture',runs:[],feedback:[]});
  if(url.includes('/rpc/workspace_meter')){const m=JSON.parse(JSON.parse(options.body).p_message);assert.ok(!m.access);return json({id:m.runId,status:m.op==='reserve'?'reserved':m.status});}
  if(url.includes('/board_members?'))return json(role?[{role}]:[]);
  if(url.startsWith('https://api.openai.com/v1/')){
   providerCalls++;const sent=JSON.parse(options.body);assert.equal(sent.stream,true);assert.equal(sent.model,'gpt-4.1');
   const answer=JSON.stringify({reply:'The original brief [1]',citations:['project:p1'],proposals:[{type:'note',text:'Review before applying'}]});
   const encoded=new TextEncoder();return new Response(new ReadableStream({start(c){for(const delta of [answer.slice(0,25),answer.slice(25)])c.enqueue(encoded.encode(`data: ${JSON.stringify({type:'response.output_text.delta',delta})}\n\n`));c.enqueue(encoded.encode('data: {"type":"response.completed","response":{"model":"gpt-4.1","usage":{"input_tokens":20,"output_tokens":10}}}\n\n'));c.close();}}),{headers:{'content-type':'text/event-stream'}});
  }
  throw Error('Unexpected request (no board writes allowed): '+url);
 };
 const request=(path='/coordinator',body={},authenticated=true)=>new Request('https://board.invalid/workspace-api'+path,{method:'POST',headers:{origin:'https://board.invalid','content-type':'application/json',...(authenticated?{'x-user-token':'fixture-token',authorization:'Bearer fixture-token','x-vibe-board':board}:{})},body:JSON.stringify(body)});
 try{
  assert.equal((await worker.fetch(request('/coordinator',{},false),env)).status,401);
  consent=false;assert.equal((await worker.fetch(request(),env)).status,403);consent=true;
  role=null;assert.equal((await worker.fetch(request(),env)).status,403);role='reviewer';
  assert.equal((await worker.fetch(request('/agent/run',{role:'maker'}),env)).status,403);assert.equal(providerCalls,0);
  const response=await worker.fetch(request('/coordinator',{stream:true,question:'What next?',projectIds:['p1'],linkIds:[],sources:[{id:'project:p1',kind:'project',title:'Original brief',text:'Confirmed task'}],route:{provider:'official-openai',model:'gpt-4.1'}}),env);
  assert.match(response.headers.get('content-type'),/text\/event-stream/);const events=[];await readSSE(response.body,(type,data)=>events.push([type,JSON.parse(data)]));
  assert.ok(events.some(e=>e[0]==='delta'));const answer=events.find(e=>e[0]==='answer')[1];assert.equal(answer.delivery,'stream');assert.equal(answer.model,'gpt-4.1');assert.equal(answer.proposals[0].type,'note');assert.equal(providerCalls,1);
  const css=await worker.fetch(new Request('https://board.invalid/workspace/design-v2.css'),env);assert.equal(css.status,200);assert.match(await css.text(),/vb2-conversation/);
 }finally{globalThis.fetch=original;}
});
