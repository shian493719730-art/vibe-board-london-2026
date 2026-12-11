import test from 'node:test';import assert from 'node:assert/strict';
import {readSSE,partialReply,coordinatorStream} from '../web/shared/stream.js';
import {validateRole,resolveRole,validateRoleOutput} from '../web/shared/custom-roles.js';
test('SSE parser handles split UTF-8, event boundaries and complete response',async()=>{
 const encoder=new TextEncoder(),bytes=encoder.encode('event: delta\ndata: {"text":"中文"}\n\nevent: answer\ndata: {"reply":"done"}\n\n');
 const body=new ReadableStream({start(c){for(let i=0;i<bytes.length;i+=3)c.enqueue(bytes.slice(i,i+3));c.close();}}),events=[];
 await readSSE(body,(event,data)=>events.push([event,JSON.parse(data)]));assert.deepEqual(events,[['delta',{text:'中文'}],['answer',{reply:'done'}]]);
});
test('partial JSON reply never reveals the rest of the tool payload',()=>{
 assert.equal(partialReply('{"reply":"Hello \\u4e'), 'Hello ');
 assert.equal(partialReply('{"reply":"Hi\\nteam","proposals":[{"text":"not shown"}]}'),'Hi\nteam');
 assert.equal(partialReply('{"reply":"A \\"'),'A "');
});
test('coordinator event stream sends deltas before the final answer and reports failures',async()=>{
 const r=coordinatorStream(async({onDelta})=>{onDelta('first');return {reply:'done'};});let events=[];await readSSE(r.body,(type,data)=>events.push([type,JSON.parse(data)]));assert.deepEqual(events.map(x=>x[0]),['step','delta','answer']);
 events=[];await readSSE(coordinatorStream(async()=>{throw Error('private internal detail');}).body,(type,data)=>events.push([type,JSON.parse(data)]));assert.equal(events.at(-1)[0],'error');assert.ok(!JSON.stringify(events).includes('private internal detail'));
});
test('custom role definitions have bounded contracts and enforce output fields',()=>{
 const role=validateRole({id:'custom_brand',name:'Brand review',duty:'Check language against the supplied brand guide.',fields:[{key:'summary',label:'Summary',type:'text'},{key:'findings',label:'Findings',type:'list'}]});
 assert.equal(resolveRole(role.id,role).id,role.id);assert.throws(()=>resolveRole('custom_other',role));assert.throws(()=>validateRole({...role,fields:[{key:'__proto__',label:'unsafe'}]}));
 assert.throws(()=>validateRoleOutput(role,{summary:'text',findings:'wrong'}));validateRoleOutput(role,{summary:'text',findings:['one']});
});
