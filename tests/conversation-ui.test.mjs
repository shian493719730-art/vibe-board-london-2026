import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Window} from 'happy-dom';
const bundle=fs.readFileSync(new URL('../web/public/app.js',import.meta.url),'utf8');
const delay=()=>new Promise(r=>setTimeout(r,60));
async function app(lang='en',role){
 const window=new Window({url:'http://localhost:49382/workspace/',settings:{disableCSSFileLoading:true,disableJavaScriptFileLoading:true}});
 window.localStorage.setItem('relay:lang',JSON.stringify(lang));
 if(role){window.localStorage.setItem('relay:local:boards',JSON.stringify([{id:'fixture-board',name:'Fixture',role,version:1}]));window.localStorage.setItem('relay:local:board:fixture-board',JSON.stringify({schema:1,items:[{id:'p1',type:'project',title:'Fixture project',ownerRole:'analyst',stage:'req',status:'idle',outputs:[],members:[],x:20,y:20,w:268}],links:[]}));}
 window.fetch=async path=>new window.Response(JSON.stringify(String(path).includes('/config')?{}:String(path).includes('/models')?{providers:[],assignment:{}}:{}),{status:200,headers:{'content-type':'application/json'}});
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
