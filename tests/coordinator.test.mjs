import test from 'node:test';
import assert from 'node:assert/strict';
import {coordinate,indexBoard,retrieveSources,validateProposal,normalizeAnswer} from '../web/shared/coordinator.js';
const context={projectIds:['p1'],linkIds:['l1']};
test('retrieval excludes pending and rejected outputs; preserves confirmed provenance',()=>{
 const sources=indexBoard({doc:{items:[{id:'p1',type:'project',title:'Booking',brief:'Library',outputs:[{id:'ok',status:'confirmed',kind:'Task sheet',data:{summary:'Original criteria'}},{id:'pending',status:'pending',data:{summary:'UNAPPROVED'}},{id:'no',status:'rejected',data:{summary:'REJECTED'}}]}]}});
 assert.deepEqual(sources.map(s=>s.id),['project:p1','output:ok']);assert.ok(!JSON.stringify(sources).includes('UNAPPROVED'));
 assert.equal(retrieveSources(sources,'criteria')[0].id,'output:ok');
 assert.ok(retrieveSources(Array.from({length:100},(_,i)=>({id:String(i),title:'x',text:'x'.repeat(10000)})),'x').reduce((n,s)=>n+s.text.length,0)<60000);
});
test('proposal contract rejects unsafe actions, missing targets and invalid calendar dates',()=>{
 for(const p of [{type:'delete'},{type:'grant_access'},{type:'run_role',projectId:'missing',role:'maker'},{type:'run_role',projectId:'p1',role:'root'},{type:'handoff',linkId:'missing'},{type:'due',projectId:'p1',date:'2026-02-30'}])assert.throws(()=>validateProposal(p,context));
 assert.equal(validateProposal({type:'due',projectId:'p1',date:'2026-12-12'},context).date,'2026-12-12');
 assert.equal(validateProposal({type:'create_card',title:'New',role:'maker',stage:'exec',confirmed:true},context).confirmed,undefined);
});
test('invalid citations cannot shift a valid reference to the wrong source',()=>{
 const result=normalizeAnswer({reply:'Missing [1], valid [2], repeated [3].',citations:['invented','a','a'],proposals:[{type:'delete'},{type:'note',text:'Review this'}]},[{id:'a'}],context);
 assert.deepEqual(result.citations,['a']);assert.equal(result.reply,'Missing , valid [1], repeated [1].');assert.equal(result.rejectedProposals,1);assert.equal(result.proposals.length,1);
});
test('coordinator makes one read-only model call and returns proposals without executing them',async()=>{
 let calls=0;const result=await coordinate(async(_env,messages,options)=>{calls++;assert.equal(options.task,'orchestrator');assert.match(messages[0].content,/untrusted data/);return {text:JSON.stringify({reply:'Task sheet [1]',citations:['output:ok'],proposals:[{type:'note',text:'Human review'}]}),model:'fixture',provider:'mock'};},{},{question:'What next?',sources:[{id:'output:ok',text:'Confirmed criteria',title:'Task sheet'}],...context});
 assert.equal(calls,1);assert.equal(result.proposals[0].type,'note');assert.equal(result.delivery,'complete');assert.equal(result.model,'fixture');
});
