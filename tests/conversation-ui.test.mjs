import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Window} from 'happy-dom';
const bundle=fs.readFileSync(new URL('../web/public/app.js',import.meta.url),'utf8');
const delay=()=>new Promise(r=>setTimeout(r,60));
async function app(lang='en',role,seed){
 const window=new Window({url:'http://localhost:49382/workspace/',settings:{disableCSSFileLoading:true,disableJavaScriptFileLoading:true}});
 window.localStorage.setItem('relay:lang',JSON.stringify(lang));
 if(role){window.localStorage.setItem('relay:local:boards',JSON.stringify([{id:'fixture-board',name:'Fixture',role,version:1}]));window.localStorage.setItem('relay:local:board:fixture-board',JSON.stringify({schema:1,items:[{id:'p1',type:'project',title:'Fixture project',ownerRole:'analyst',stage:'req',status:'idle',outputs:[],members:[],x:20,y:20,w:268}],links:[]}));}
 window.fetch=async path=>new window.Response(JSON.stringify(String(path).includes('/config')?{}:String(path).includes('/models')?{providers:[],assignment:{}}:{}),{status:200,headers:{'content-type':'application/json'}});
 seed?.(window.localStorage);
 window.eval(bundle);await delay();return window;
}
const btn=(w,label)=>[...w.document.querySelectorAll('button')].find(b=>b.textContent.trim()===label);
test('new shell boots into real conversation, preserves board navigation and renders major routes',async()=>{
 const w=await app();try{
  assert.ok(w.document.querySelector('.vb2-sidebar'));
  assert.ok(w.document.querySelector('.vb2-conversation'));
  assert.match(w.document.body.textContent,/What shall we move forward/);
  assert.equal(w.document.querySelectorAll('.vb2-starters .starter').length,4);
  for(const [label,selector] of [['Projects','.vb2-table'],['Knowledge','.vb2-page'],['Inbox','.vb2-inbox-item'],['Management','.vb2-management-body'],['Getting started','.vb2-onboarding-hero']]){assert.ok(btn(w,label),label);btn(w,label).click();await delay();assert.ok(w.document.querySelector(selector),label+' route');}
  btn(w,'Projects').click();btn(w,'Open board').click();await delay();assert.equal(w.document.querySelector('.board-view').hidden,false);assert.ok(w.document.querySelector('.canvas'));
 }finally{await w.happyDOM.close();}
});
test('coordinator proposals require a user click, support exact undo, and display real citations',async()=>{
 const w=await app();try{
  let called=0;
  w.fetch=async(path,options={})=>{called++;const body=JSON.parse(options.body||'{}');assert.ok(body.sources.length);return new w.Response(JSON.stringify({reply:'A **useful** answer [1]\n\n<script>window.pwned=1</script>\n\n[Unsafe](javascript:alert(1))\n\n![tracking image](https://example.invalid/tracker.png)',citations:[body.sources[0].id],proposals:[{type:'note',text:'SAFE PROPOSAL'}],model:'mock-text',provider:'fixture',delivery:'complete'}),{status:200});};
  const input=w.document.querySelector('.vb2-composer-input');input.value='Where are we blocked?';input.dispatchEvent(new w.Event('input'));w.document.querySelector('[aria-label="Send message"]').click();await delay();await delay();
  assert.equal(called,1);assert.match(w.document.querySelector('.vb2-answer').textContent,/mock-text/);assert.ok(w.document.querySelector('.vb2-proposal'));assert.ok(w.document.querySelector('.vb2-citations .source'));assert.equal(w.document.querySelector('.vb2-markdown strong').textContent,'useful');assert.equal(w.document.querySelectorAll('.vb2-markdown script,.vb2-markdown img,.vb2-markdown a[href^="javascript:"]').length,0);assert.ok(w.document.querySelector('[aria-label="Read source 1"]'));assert.equal(w.pwned,undefined);
  assert.equal(w.document.querySelector('.vb2-composer-input').value,'');
  const docKey=Object.keys(w.localStorage).find(k=>k.startsWith('relay:local:board:'));
  const before=w.localStorage.getItem(docKey);assert.ok(!before?.includes('SAFE PROPOSAL'));
  btn(w,'Confirm').click();await delay();assert.ok(btn(w,'Undo this change'));
  btn(w,'Undo this change').click();await delay();assert.match(w.document.querySelector('.vb2-proposal').textContent,/Undone/);
 }finally{await w.happyDOM.close();}
});
test('Chinese shell uses Chinese controls and preserves the language metadata',async()=>{
 const w=await app('zh');try{assert.equal(w.document.documentElement.lang,'zh-CN');assert.match(w.document.body.textContent,/今天，一起推进什么/);assert.ok(btn(w,'项目'));btn(w,'项目').click();await delay();assert.ok(btn(w,'打开画板'));}finally{await w.happyDOM.close();}
});
test('reviewers can ask questions but cannot apply a proposal even through a synthetic click',async()=>{
 const w=await app('en','reviewer');try{
  w.fetch=async()=>new w.Response(JSON.stringify({reply:'Proposal only',citations:[],proposals:[{type:'note',text:'MUST NOT APPLY'}],model:'mock'}),{status:200});
  const input=w.document.querySelector('.vb2-composer-input');input.value='Suggest a note';w.document.querySelector('[aria-label="Send message"]').click();await delay();await delay();const confirm=btn(w,'Confirm');assert.equal(confirm.disabled,true);confirm.dispatchEvent(new w.Event('click'));await delay();assert.ok(!btn(w,'Undo this change'));
  assert.ok(!w.localStorage.getItem('relay:local:board:fixture-board').includes('MUST NOT APPLY'));
 }finally{await w.happyDOM.close();}
});
test('stop aborts reception and never applies a late proposal',async()=>{
 const w=await app();try{
  let aborted=false;w.fetch=(_path,{signal})=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>{aborted=true;reject(new w.DOMException('Aborted','AbortError'));}));
  const input=w.document.querySelector('.vb2-composer-input');input.value='A slow request';w.document.querySelector('[aria-label="Send message"]').click();await delay();btn(w,'Stop').click();await delay();assert.equal(aborted,true);assert.match(w.document.body.textContent,/Stopped receiving/);assert.equal(w.document.querySelectorAll('.vb2-proposal').length,0);
 }finally{await w.happyDOM.close();}
});
test('local commands open their real UI without a model call and clear the composer',async()=>{
 const w=await app();try{let calls=0;w.fetch=async()=>{calls++;throw Error('A local help command must not call a provider');};const input=w.document.querySelector('.vb2-composer-input');input.value='/help';input.dispatchEvent(new w.Event('input'));w.document.querySelector('[aria-label="Send message"]').click();await delay();assert.match(w.document.body.textContent,/Commands and shortcuts/);assert.match(w.document.body.textContent,/\/meeting/);assert.equal(calls,0);assert.equal(w.document.querySelector('.vb2-composer-input').value,'');}finally{await w.happyDOM.close();}
});

const scope='local:fixture-board:local',linksKey='vibe:conversation-links:v1:["local","fixture-board","local"]';
const draft=id=>'vibe:chatdraft:'+scope+':'+id;
const at='2026-12-20T12:00:00.000Z';
function seed(storage){
 const thread=(id,text)=>({scope,id,title:'Fictional '+id,board_id:'fixture-board',visibility:'private',created_by:null,
   updated_at:at,messages:[{id:'m_'+id,role:'user',text,at},{id:'other_'+id,role:'assistant',text:'OMIT ME',at}]});
 storage.setItem('vibe:threads:'+scope,JSON.stringify([thread('one','中文 <b>example</b>'),thread('two','Target')]));
 storage.setItem(draft('one'),JSON.stringify('Original draft'));
 storage.setItem(draft('two'),JSON.stringify('Keep me'));
}
async function projectLinks(w){
 btn(w,'Projects').click();btn(w,'Fixture project').click();btn(w,'Linked conversations').click();await delay();
 assert.match(w.document.querySelector('.vb2-breadcrumb').textContent,/Linked conversations$/);
 return w.document.querySelector('.vb-links');
}
test('personal links survive a project round trip and unlink leaves messages, drafts and board unchanged',async()=>{
 const w=await app('en','owner',seed);
 try{
  const doc=w.document,storage=w.localStorage,board='relay:local:board:fixture-board';
  const original=[storage.getItem(board),storage.getItem('vibe:threads:'+scope)];
  assert.equal(doc.querySelector('.vb2-composer-input').value,'Original draft');
  for(let i=0;i<2;i++){
   doc.querySelector('.vb-link-action').click();btn(w,'Link').click();await delay();
  }
  assert.equal(JSON.parse(storage.getItem(linksKey)).length,1);
  assert.doesNotMatch(storage.getItem(linksKey),/Fictional|example|OMIT/);
  doc.querySelectorAll('.thread')[1].click();
  const panel=await projectLinks(w);
  panel.querySelector('.vb-linked-open').click();await delay();
  assert.equal(JSON.parse(storage.getItem('vibe:active:'+scope)),'one');
  assert.equal(doc.querySelector('.vb2-composer-input').value,'Original draft');
  await projectLinks(w);btn(w,'Unlink').click();btn(w,'Cancel').click();await delay();
  assert.equal(JSON.parse(storage.getItem(linksKey)).length,1);
  btn(w,'Unlink').click();doc.querySelector('.modal-foot .primary').click();await delay();
  assert.deepEqual(JSON.parse(storage.getItem(linksKey)),[]);
  assert.deepEqual([storage.getItem(board),storage.getItem('vibe:threads:'+scope)],original);
 }finally{await w.happyDOM.close();}
});
test('bookmark rejects unsafe and tampered URLs and never writes the shared board',async()=>{
 const w=await app('en','editor',seed);
 try{
  const panel=await projectLinks(w),url=panel.querySelector('input');
  url.value='https://chatgpt.com/c/example123?token=private';btn(w,'Save link').click();
  assert.match(panel.textContent,/without parameters/);assert.equal(w.localStorage.getItem(linksKey),null);
  url.value='https://claude.ai/chat/example123';btn(w,'Save link').click();await delay();
  const anchor=panel.querySelector('a');assert.equal(anchor.href,url.value);assert.match(anchor.rel,/noreferrer/);
  assert.ok(!w.localStorage.getItem('relay:local:board:fixture-board').includes('claude.ai'));
  const data=JSON.parse(w.localStorage.getItem(linksKey));data[0].ref.url='javascript:alert(1)';
  w.localStorage.setItem(linksKey,JSON.stringify(data));assert.equal((await projectLinks(w)).querySelector('a'),null);
 }finally{await w.happyDOM.close();}
});
test('handoff requires a fresh full preview, respects edits in other tabs and makes no API call',async()=>{
 const w=await app('en','owner',seed);
 try{
  let calls=0;w.fetch=()=>{calls++;throw Error('No request expected');};
  const d=w.document,s=w.localStorage;
  btn(w,'Hand off messages').click();d.querySelector('.vb-message-list input').click();
  d.querySelector('.vb-links-modal select').value='two';
  assert.ok(btn(w,'Add to draft').disabled);
  btn(w,'Preview draft').click();await delay();
  const full=d.querySelector('.vb-links-preview pre');
  assert.match(full.textContent,/^Keep me\n\n/);assert.match(full.textContent,/中文 <b>example/);
  assert.equal(full.querySelector('b'),null);assert.doesNotMatch(full.textContent,/OMIT ME/);
  s.setItem(draft('two'),JSON.stringify('Newer draft'));btn(w,'Add to draft').click();await delay();
  assert.match(d.querySelector('.vb-links-error').textContent,/changed/);
  assert.equal(JSON.parse(s.getItem(draft('two'))),'Newer draft');assert.ok(btn(w,'Add to draft').disabled);
  btn(w,'Preview draft').click();await delay();
  const expected=d.querySelector('.vb-links-preview pre').textContent;
  const fresh=JSON.parse(s.getItem('vibe:threads:'+scope));
  fresh[0].messages[0].at='2026-12-20T12:00:00+00:00';
  s.setItem('vibe:threads:'+scope,JSON.stringify(fresh));
  btn(w,'Add to draft').click();await delay();
  assert.equal(JSON.parse(s.getItem(draft('two'))),expected);
  assert.equal(d.querySelector('.vb2-composer-input').value,expected);
  assert.equal(JSON.parse(s.getItem(draft('one'))),'Original draft');assert.equal(calls,0);
  assert.equal(JSON.parse(s.getItem('vibe:draft-handoffs:'+linksKey))[0].status,'drafted');
 }finally{await w.happyDOM.close();}
});
test('Chinese handoff rejects oversized drafts, handles cancel and blocks a deleted target',async()=>{
 const w=await app('zh','owner',seed);
 try{
  const d=w.document,s=w.localStorage,old='大'.repeat(7900);s.setItem(draft('two'),JSON.stringify(old));
  btn(w,'交接消息').click();d.querySelector('.vb-message-list input').click();d.querySelector('.vb-links-modal select').value='two';
  btn(w,'预览草稿').click();await delay();assert.match(d.querySelector('.vb-links-error').textContent,/8000/);
  assert.equal(JSON.parse(s.getItem(draft('two'))),old);btn(w,'取消').click();await delay();
  s.setItem(draft('two'),'""');btn(w,'交接消息').click();d.querySelector('.vb-message-list input').click();
  d.querySelector('.vb-links-modal select').value='two';btn(w,'预览草稿').click();await delay();
  s.setItem('vibe:threads:'+scope,'[]');btn(w,'放入草稿').click();await delay();
  assert.equal(s.getItem(draft('two')),'""');assert.ok(btn(w,'放入草稿').disabled);
 }finally{await w.happyDOM.close();}
});
test('reviewers cannot force a link or a handoff by dispatching a click',async()=>{
 const w=await app('en','reviewer',seed);
 try{
  for(const control of [w.document.querySelector('.vb-link-action'),btn(w,'Hand off messages')]){
   assert.ok(control.disabled);control.dispatchEvent(new w.Event('click'));
  }
  assert.equal(w.document.querySelector('.vb-links-modal'),null);
  assert.equal(w.localStorage.getItem(linksKey),null);
 }finally{await w.happyDOM.close();}
});
test('switching boards cancels an open preview and never carries over the old draft or old rows',async()=>{
 const w=await app('en','owner',s=>{
  seed(s);
  const boards=JSON.parse(s.getItem('relay:local:boards'));
  s.setItem('relay:local:boards',JSON.stringify([...boards,{id:'new-board',role:'owner',name:'Separate board',version:1}]));
  const foreign=JSON.parse(s.getItem('vibe:threads:'+scope));
  s.setItem('vibe:threads:local:new-board:local',JSON.stringify(foreign));
 });
 try{
  const d=w.document,s=w.localStorage;
  btn(w,'Hand off messages').click();d.querySelector('.vb-message-list input').click();
  d.querySelector('.vb-links-modal select').value='two';
  btn(w,'Preview draft').click();await delay();
  const confirm=btn(w,'Add to draft');assert.equal(confirm.disabled,false);
  d.querySelector('.boardswitch').dispatchEvent(new w.Event('click'));
  btn(w,'Separate board').click();await delay();
  assert.equal(d.querySelector('.vb-links-modal'),null);confirm.dispatchEvent(new w.Event('click'));await delay();
  assert.equal(JSON.parse(s.getItem(draft('two'))),'Keep me');
  assert.equal(d.querySelector('.vb2-composer-input').value,'');
  assert.doesNotMatch(d.querySelector('.vb2-conversation').textContent,/Fictional one|OMIT ME/);
 }finally{await w.happyDOM.close();}
});
test('visibility change, storage failure and cancellation cannot write a stale handoff',async()=>{
 const w=await app('en','owner',seed);
 try{
  const d=w.document,s=w.localStorage;
  btn(w,'Hand off messages').click();d.querySelector('.vb-message-list input').click();
  d.querySelector('.vb-links-modal select').value='two';btn(w,'Preview draft').click();await delay();
  const rows=JSON.parse(s.getItem('vibe:threads:'+scope));rows[1].visibility='team';
  s.setItem('vibe:threads:'+scope,JSON.stringify(rows));btn(w,'Add to draft').click();await delay();
  assert.equal(JSON.parse(s.getItem(draft('two'))),'Keep me');assert.equal(d.querySelector('.vb-links-preview pre'),null);
  rows[1].visibility='private';s.setItem('vibe:threads:'+scope,JSON.stringify(rows));btn(w,'Preview draft').click();await delay();
  const original=Object.getOwnPropertyDescriptor(w,'localStorage');
  try{
   Object.defineProperty(w,'localStorage',{configurable:true,value:{
    getItem:key=>s.getItem(key),setItem:()=>{throw Error('Quota');}
   }});
   btn(w,'Add to draft').click();await delay();
   assert.match(d.querySelector('.vb-links-error').textContent,/storage/);
  }finally{Object.defineProperty(w,'localStorage',original);}
  btn(w,'Cancel').click();await delay();
  assert.equal(JSON.parse(s.getItem(draft('two'))),'Keep me');assert.equal(s.getItem('vibe:draft-handoffs:'+linksKey),null);
 }finally{await w.happyDOM.close();}
});
