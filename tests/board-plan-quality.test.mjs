import test from 'node:test';import assert from 'node:assert/strict';
import {validatePlan,readyPlanNodes,planNodeState} from '../shared/task-plan.js';
import {relatedProject,waitingAge,replayScript} from '../shared/board-insights.js';
import {qualityReport,editRatio,modelVendor} from '../shared/quality.js';
import {blindedCandidates,draftAction} from '../shared/draft-review.js';
const node=(id,projectId='p1',dependsOn=[])=>({id,projectId,role:'maker',instruction:'Make a grounded draft',dependsOn});
test('DAG parallel-ready nodes, cycles and confirmed exact handoff gate',()=>{
 const opts={projectIds:['p1','p2'],roleIds:['maker']},plan=validatePlan({nodes:[node('a'),node('b'),node('c','p2',['a','b'])]},opts),doc={items:[{id:'p1',outputs:[]},{id:'p2',outputs:[]}]};
 assert.deepEqual(readyPlanNodes(plan,doc,[]).map(n=>n.id),['a','b']);
 for(const n of plan.nodes.slice(0,2)){n.status='completed';n.outputId='o'+n.id;doc.items[0].outputs.push({id:n.outputId,status:'pending'});}
 assert.equal(planNodeState(plan.nodes[2],plan,doc,[]),'needs_review');doc.items[0].outputs.forEach(o=>o.status='confirmed');assert.equal(planNodeState(plan.nodes[2],plan,doc,[]),'needs_handoff');
 assert.equal(planNodeState(plan.nodes[2],plan,doc,[{from_item:'p1',to_item:'p2',payload:{outputs:[{id:'oa'},{id:'ob'}]}}]),'ready');
 assert.throws(()=>validatePlan({nodes:[node('a','p1',['b']),node('b','p1',['a'])]},opts),/cycle/);assert.throws(()=>validatePlan({nodes:Array.from({length:7},(_,i)=>node('n'+i))},opts),/1–6/);
});
test('mine is identity-based; waiting ages from oldest pending; theatre uses real date ordering',()=>{
 assert.equal(relatedProject({members:[{name:'wrong'}]},{id:'a',email:'a@test.invalid'}),false);assert.equal(relatedProject({members:[{user_id:'a'}]},{id:'a'}),true);
 const now=Date.parse('2026-12-11T04:00:00Z');assert.equal(waitingAge({outputs:[{status:'pending',at:'2026-12-07T04:00:00Z'},{status:'confirmed',at:'2025-01-01'}]},now).level,'old');assert.equal(waitingAge({outputs:[]},now),null);
 assert.deepEqual(replayScript([{at:'2026-12-11T03:00:00Z',text:'Confirmed'}],[{project_item:'p',events:[{created_at:'2026-12-11T02:00:00Z',label:'Started'}]}],'2026-12-11').map(e=>e.label),['Started','Confirmed']);
});
test('coverage validator rejects missing original criteria and invented verdict IDs',()=>{
 const ctx={received:[{outputs:[{role:'analyst',data:{checklist:[{id:'A1'},{id:'A2'}]}}]}]};assert.equal(qualityReport('reviewer',{results:[{id:'A1',evidence:'Delivery section1'}]},ctx).confidence,'low');assert.equal(qualityReport('reviewer',{results:[{id:'A1',evidence:'p1'},{id:'A2',evidence:'p2'}]},ctx).issues.length,0);assert.equal(editRatio({a:'one'},{a:'one'}),0);assert.equal(modelVendor('claude-opus-4'),'anthropic');
});
test('blind judge gets shuffled anonymous data, same rubric and excludes candidate model families',async()=>{
 const candidates=[{model:'gpt-4.1',data:{summary:'one'}},{model:'claude-sonnet-4',data:{summary:'two'}}];assert.deepEqual(blindedCandidates(candidates,()=>0).map(c=>c.index),[1,0]);
 const customRole={id:'custom_test',name:'Test',duty:'Grounded summary',fields:[{key:'summary',label:'Summary',type:'text'}]};let opts;
 const r=await draftAction(async(_env,m,o)=>{opts=o;assert.ok(!m[1].content.includes('gpt-4.1'));assert.ok(!m[1].content.includes('claude-sonnet-4'));const d={ranking:[{label:'A',coverage:4,grounding:4,usability:3,clarity:5,reason:'Good'},{label:'B',coverage:3,grounding:4,usability:3,clarity:4,reason:'Less clear'}],risks:[]};o.validate(JSON.stringify(d));return {text:JSON.stringify(d),model:'gemini-fixture'};},{},{action:'review',role:customRole.id,context:{customRole},candidates});
 assert.deepEqual(opts.excludeVendors,['openai','anthropic']);assert.equal(r.blindOrder.length,2);
});
