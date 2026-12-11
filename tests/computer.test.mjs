import test from 'node:test';
import assert from 'node:assert/strict';
import {parseComputerAction,planComputer} from '../web/shared/computer.js';
import {createCompanionDriver} from '../companion-driver.mjs';
test('computer planner accepts only fixture fields and buttons',async()=>{
 assert.throws(()=>parseComputerAction({action:'evaluate',reason:'run code'}));
 assert.throws(()=>parseComputerAction({action:'fill',label:'Password',text:'secret',reason:'fill'}));
 assert.throws(()=>parseComputerAction({action:'clickLabel',label:'Apply to employer',reason:'apply'}));
 const r=await planComputer(async()=>({text:JSON.stringify({action:'fill',label:'Full name',text:'Alex Demo',reason:'Name is empty'}),model:'fictional'}),{goal:'fictional test',snapshot:{fields:[]}});
 assert.equal(r.proposal.label,'Full name');assert.equal(r.model,'fictional');
});
test('computer driver guards ownership, unsupported actions and submission confirmation',async()=>{
 process.env.RELAY_COMPANION_FIXTURE='http://127.0.0.1:49382/fixtures/job-application';let clicks=0,phase='completed';
 const page={url:()=>process.env.RELAY_COMPANION_FIXTURE,locator:()=>({innerText:async()=>'',evaluateAll:async()=>[]}),getByRole:()=>({click:async()=>{clicks++;}})};
 const control={get phase(){return phase;},activePage:()=>page,status:()=>({open:false}),action:async({action})=>{if(action==='pause')phase='paused';if(action==='resume')phase='completed';return {phase};},record:()=>{}};
 const run=createCompanionDriver(control);await run('a',{action:'open'});await assert.rejects(()=>run('b',{action:'observe'}));
 await assert.rejects(()=>run('a',{action:'evaluate'}));
 const pending=await run('a',{action:'clickLabel',label:'Submit simulation'});assert.equal(pending.requiresConfirmation,true);assert.equal(clicks,0);
 await run('a',{action:'clickLabel',label:'Submit simulation',approved:true});assert.equal(clicks,1);
 await run('a',{action:'pause'});await assert.rejects(()=>run('a',{action:'fill',label:'Full name',text:'test'}));
 await run('a',{action:'stop'});
});
