import test from 'node:test';import assert from 'node:assert/strict';
import {effectivePolicy,rankModels,validatePolicy} from '../shared/model-policy.js';
import {redactMessages,validChineseId,validCard} from '../shared/redaction.js';
import {governedChat} from '../shared/governed-model.js';
const providers=[{id:'a',status:'ok',base:'https://a.invalid/v1',models:[{id:'fast',tier:'fast',textOutput:true,verification:{state:'passed'}}]},{id:'b',status:'ok',base:'https://b.invalid/v1',models:[{id:'strong',tier:'strong',textOutput:true,verification:{state:'passed'}}]}];
test('organization restrictions survive weaker board settings and unknown prices fail closed',()=>{
 const p=effectivePolicy({allowedProviders:['a','b'],redact:false,budgets:{daily:10}},{allowedProviders:['b'],redact:true,budgets:{daily:2}});assert.deepEqual(p.allowedProviders,['b']);assert.equal(p.redact,true);assert.equal(p.budgets.daily,2);
 assert.throws(()=>rankModels(providers,p));p.prices={'b::strong':{input:1,output:2}};assert.equal(rankModels(providers,p,{random:()=>1})[0].provider,'b');
 assert.throws(()=>rankModels(providers,effectivePolicy({localOnly:true})));assert.throws(()=>rankModels(providers,effectivePolicy({domesticOnly:true})));
 assert.throws(()=>validatePolicy({budgets:{daily:-1}}));assert.equal(effectivePolicy({redact:false}).redact,false);
});
test('sensitive values are masked before transport and restored only in the answer',()=>{
 assert.equal(validChineseId('11010519491231002X'),true);assert.equal(validChineseId('110105194912310021'),false);assert.equal(validCard('4111 1111 1111 1111'),true);
 const value='alex@example.invalid, +44 7700 900123, 13800138000, 11010519491231002X, 4111 1111 1111 1111, £1,300';const r=redactMessages([{role:'user',content:JSON.stringify({id:'project:opaque',text:value})}]);
 assert.ok(r.count>=6);for(const text of ['alex@example.invalid','13800138000','11010519491231002X','4111 1111 1111 1111','£1,300'])assert.ok(!r.messages[0].content.includes(text));assert.equal(JSON.parse(r.restore(r.messages[0].content)).text,value);assert.equal(JSON.parse(r.messages[0].content).id,'project:opaque');
});
test('governed calls reserve before transport, preserve auth boundaries, retry only the failed attempt and expose cache reuse',async()=>{
 const records=[],context={boardId:'fixture-'+crypto.randomUUID(),userId:'u',access:'DO-NOT-LOG'},runtime={boardPolicy:{prices:{'a::fast':{input:1,output:2},'b::strong':{input:2,output:3}},exploration:false},orgPolicy:{},runs:[],feedback:[],policyRevision:'fixture'};
 const services={runtime:async()=>runtime,reserve:async r=>records.push({op:'reserve',...r}),finish:async r=>records.push({op:'finish',...r})};let calls=0;
 const transport=async(messages,opts)=>{calls++;assert.ok(records.at(-1).op==='reserve');assert.ok(!messages[0].content.includes('alex@example.invalid'));if(calls===1)return {text:'invalid JSON',provider:'a',model:'fast',usage:{input_tokens:10,output_tokens:2}};return {text:JSON.stringify({reply:'Done'}),provider:opts.route.provider,model:opts.route.model,usage:{input_tokens:10,output_tokens:2}};};
 const input={messages:[{role:'user',content:'alex@example.invalid'}],options:{task:'orchestrator',json:true},providers,context,services,transport};const answer=await governedChat(input);assert.equal(calls,2);assert.equal(answer.routing.attempt,2);assert.equal(answer.provider,'b');assert.ok(!JSON.stringify(records).includes('DO-NOT-LOG'));assert.equal(records.filter(r=>r.op==='finish'&&r.status==='failed').length,1);
 const cached=await governedChat(input);assert.equal(calls,2);assert.equal(cached.cache,true);
});
test('a hard per-call budget rejects before any transport or reservation',async()=>{
 let invoked=false;await assert.rejects(()=>governedChat({messages:[{role:'user',content:'test'}],options:{task:'maker'},providers,context:{boardId:'b',userId:'u'},services:{runtime:async()=>({boardPolicy:{budgets:{perCall:.000001},prices:{'a::fast':{input:100,output:100},'b::strong':{input:100,output:100}}},orgPolicy:{}}),reserve:()=>{invoked=true;}},transport:()=>{invoked=true;}}));assert.equal(invoked,false);
});
