import test from 'node:test';
import assert from 'node:assert/strict';
import {matchParticipants,nextSpeaker,discussionAccess,conductDiscussion} from '../web/shared/roundtable.js';
import {api} from '../web/public/src/api.js';
import {S} from '../web/public/src/store.js';
const project={type:'project',title:'Fictional booking app',stage:'req',ownerRole:'analyst',members:[{kind:'ai',role:'maker'}]};
test('Chinese and English questions select relevant roles with reasons, rather than the old fixed roster',()=>{
 for(const topic of ['这份任务单还有什么风险？','What risks remain in this task brief?']){
  const p=matchParticipants({topic,project});assert.deepEqual(new Set(p.roles),new Set(['analyst','planner','reviewer']));assert.ok(p.reasons.reviewer.includes('risk'));assert.ok(!p.roles.includes('maker'));
 }
 assert.ok(matchParticipants({topic:'归档复盘和知识总结'}).roles.includes('archivist'));
 const archive=matchParticipants({topic:'Archive the delivery and capture reusable lessons',project:{...project,brief:'Requirements, risk planning, user acceptance, milestones, scope and deadlines'}});
 assert.ok(!archive.roles.includes('analyst'));
 assert.ok(matchParticipants({topic:'Implement the booking page and test the deliverable'}).roles.includes('maker'));
 assert.ok(matchParticipants({topic:'Who should handle the next step and blockers?'}).roles.includes('coordinator'));
 assert.equal(matchParticipants({topic:'所有 AI 岗位都来讨论'}).roles.length,6);
 assert.deepEqual(matchParticipants({topic:'Risk',available:[]}).roles,[]);
 assert.deepEqual(matchParticipants({topic:'Risk',available:['maker']}).roles,['maker']);
 assert.ok(matchParticipants({topic:'How is it going?',project:{stage:'accept',outputs:[{role:'maker',status:'confirmed'}]}}).roles.includes('reviewer'));
});
test('nominations can reorder pending speakers but cannot repeat or add an unselected role',()=>{
 assert.equal(nextSpeaker({pending:['planner','reviewer'],topic:'plan',transcript:[{text:'A question',nextRole:'reviewer'}]}).role,'reviewer');
 assert.equal(nextSpeaker({pending:['planner'],topic:'plan',transcript:[{text:'A question',nextRole:'maker'}]}).role,'planner');
 assert.equal(nextSpeaker({pending:['planner','reviewer'],topic:'plan',transcript:[{failed:true,nextRole:'reviewer'}]}).role,'planner');
});
test('login, cloud board and explicit authorization must precede hosted discussion',()=>{
 const ready={hosted:true,user:{id:'test'},cloudBoard:true,paired:true,scopes:['model:invoke']};
 assert.equal(discussionAccess(ready),null);
 assert.equal(discussionAccess({...ready,user:null}),'login');assert.equal(discussionAccess({...ready,cloudBoard:false}),'cloud');
 assert.equal(discussionAccess({...ready,paired:false}),'authorize');assert.equal(discussionAccess({...ready,scopes:[]}),'authorize');
 assert.equal(discussionAccess({demo:true}),null);
});
test('a 401 stops after one request and never asks other roles or the summarizer',async()=>{
 let calls=0,summaries=0;const states=[];
 const r=await conductDiscussion({topic:'risk',who:['planner','maker','reviewer'],rounds:3,turn:async()=>{calls++;throw Object.assign(new Error('Login expired'),{status:401});},summarize:async()=>{summaries++;},onUpdate:s=>states.push(s.status)});
 assert.equal(calls,1);assert.equal(summaries,0);assert.equal(r.transcript.length,1);assert.equal(states.at(-1),'blocked');
});
test('failed routes are skipped in later rounds and never included in summary',async()=>{
 const calls=[];let summarized;
 await conductDiscussion({topic:'risk',who:['planner','reviewer'],rounds:2,auto:false,turn:async({role})=>{calls.push(role);if(role==='planner')throw Object.assign(new Error('Provider failed'),{status:502});return {role,text:'Evidence is missing',nextRole:'planner'};},summarize:async transcript=>{summarized=transcript;return {consensus:['Need evidence']};}});
 assert.deepEqual(calls,['planner','reviewer','reviewer']);assert.equal(summarized.length,2);assert.ok(summarized.every(x=>!x.failed));
});
test('manual order is respected and stopping retains replies without a summary',async()=>{
 let done=false,summaries=0;const calls=[];
 const r=await conductDiscussion({topic:'risk',who:['maker','analyst','reviewer'],auto:false,stopped:()=>done,turn:async({role})=>{calls.push(role);done=true;return {role,text:'Saved response'};},summarize:async()=>{summaries++;}});
 assert.deepEqual(calls,['maker']);assert.equal(r.transcript.length,1);assert.equal(summaries,0);assert.equal(r.stopped,true);
});
test('roundtable requests use each project role binding, including the summary route',async()=>{
 const previous=globalThis.fetch;const sent=[];S.config={hosted:false};S.demo=false;
 globalThis.fetch=async(url,opts)=>{sent.push(JSON.parse(opts.body));return new Response(JSON.stringify({ok:true}));};
 try{const route={provider:'fixture',model:'exact-analyst'};await api.rtTurn({role:'analyst',context:{modelRoute:route}});assert.deepEqual(sent[0].route,route);
 const summaryRoute={provider:'fixture',model:'exact-summary'};await api.rtSummary({route:summaryRoute});assert.deepEqual(sent[1].route,summaryRoute);}finally{globalThis.fetch=previous;}
});
