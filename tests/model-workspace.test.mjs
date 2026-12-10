import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {attachVerification,verificationScopes} from '../web/shared/model-verification.js';
import {autoAssign,classify} from '../web/shared/providers.js';
import {bindProjectRoute} from '../web/shared/model-bindings.js';
import {S,undo,redo,commit} from '../web/public/src/store.js';
import {assignProjectModel} from '../web/public/src/model-team.js';
import {effectiveRoute} from '../web/public/src/model-badges.js';
import {buildContext} from '../web/public/src/work.js';
const providers=[{id:'a',base:'https://example.test/v1',kind:'chat',models:[{id:'good',tier:'strong'},{id:'bad',tier:'strong'},{id:'new',tier:'fast'}]}];
const audit={connections:{a:{base:'https://example.test/v1/',models:{good:{chat:{state:'passed',checkedAt:'2026-12-10T20:00:00Z'},anthropic:{state:'timeout'}},bad:{chat:{state:'http_error'}}}}}};
test('verification is scoped to exact endpoint, credential and protocol',async()=>{
 const key='fictional-key';const scopes=await verificationScopes({a:key},{a:createHash('sha256').update(key).digest('hex')});
 const p=attachVerification(providers,audit,scopes)[0];assert.equal(p.models[0].verification.state,'passed');assert.equal(p.models[0].verification.results.anthropic.state,'timeout');assert.equal(p.models[1].verification.state,'failed');assert.equal(p.models[2].verification.state,'unverified');
 assert.equal(attachVerification(providers,audit,await verificationScopes({a:'changed-key'},{a:createHash('sha256').update(key).digest('hex')}))[0].models[0].verification.state,'unverified');
 assert.equal(attachVerification([{...providers[0],base:'https://different.test/v1'}],audit,scopes)[0].models[0].verification.state,'unverified');
 assert.equal(attachVerification([{...providers[0],kind:'anthropic'}],audit,scopes)[0].models[0].verification.state,'failed');
});
test('automatic assignment skips failed routes, prefers verified routes and keeps independent review',()=>{
 const models=[{id:'gpt-99',provider:'untested',tier:'strong'},{id:'gpt-5',provider:'a',tier:'strong',verification:{state:'passed'}},{id:'opus',provider:'b',tier:'strong',verification:{state:'passed'}},{id:'gpt-999',provider:'a',tier:'strong',verification:{state:'failed'}}];
 const out=autoAssign(models,['untested','a','b']);assert.equal(out.maker.model,'gpt-5');assert.equal(out.reviewer.provider,'b');assert.ok(Object.values(out).every(r=>!['gpt-99','gpt-999'].includes(r.model)));
 assert.deepEqual(autoAssign(models.filter(m=>m.verification?.state==='failed')),{});
 assert.equal(autoAssign([models[0]]).maker.model,'gpt-99');
 for(const m of ['grok-imagine','seedream-4','nano-banana','text-embedding-3-small'])assert.equal(classify(m),null);
});
test('project binding persists exact route, updates one role, keeps other roles and supports undo/redo',()=>{
 S.repo=null;S.board={id:'qa',role:'owner'};S.previewing=false;S.past=[];S.future=[];
 S.doc={schema:1,items:[{id:'p',type:'project',members:[{id:'m',kind:'ai',role:'maker',name:'Maker'}],modelRoutes:{analyst:{provider:'b',model:'analysis'}}}],links:[]};
 const roles={maker:{name:'Maker'},reviewer:{name:'Reviewer'}};const route={provider:'a',model:'exact-model-id'};
 commit(()=>bindProjectRoute(S.doc.items[0],'maker',route,roles,'new'));assert.deepEqual(effectiveRoute('maker',S.doc.items[0]),route);assert.equal(S.doc.items[0].members.length,1);assert.equal(S.doc.items[0].modelRoutes.analyst.model,'analysis');
 const serialized=JSON.stringify(S.doc);undo();assert.equal(S.doc.items[0].modelRoutes.maker,undefined);redo();assert.equal(JSON.stringify(S.doc),serialized);
 assert.deepEqual(buildContext('p','maker','Fictional test').modelRoute,route);
 commit(()=>bindProjectRoute(S.doc.items[0],'reviewer',route,roles,'new'));assert.equal(S.doc.items[0].members.length,2);
 assert.equal(bindProjectRoute(S.doc.items[0],'unknown',route,roles,'bad'),false);
});
test('reviewer, history preview and non-catalog drops cannot mutate document',()=>{
 S.modelProviders=[{id:'a',status:'ok',models:[{id:'allowed',textOutput:true}]}];const before=JSON.stringify(S.doc);
 S.board.role='reviewer';assert.equal(assignProjectModel('p','maker',{provider:'a',model:'allowed'}),false);
 S.board.role='owner';S.previewing=true;assert.equal(assignProjectModel('p','maker',{provider:'a',model:'allowed'}),false);
 S.previewing=false;assert.equal(assignProjectModel('p','maker',{provider:'a',model:'injected'}),false);assert.equal(JSON.stringify(S.doc),before);
});
