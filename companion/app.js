const allowed=new Set(['https://vibe-board-london-2026.shian493719370.chatgpt.site',location.origin]);
const nonce=location.hash.slice(1);history.replaceState(null,'',location.pathname);let parentOrigin=null,request=null,token=null;
const status=document.querySelector('#status'),identity=document.querySelector('#identity'),approve=document.querySelector('#approve'),revoke=document.querySelector('#revoke');
const send=(v)=>opener?.postMessage({vibeCompanion:true,nonce,...v},parentOrigin);
async function call(path,body){const r=await fetch('/companion-api/'+path,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});const d=await r.json();if(!r.ok)throw Error(d.error);return d;}
window.addEventListener('message',async e=>{
 if(e.source!==opener||!allowed.has(e.origin)||!e.data?.vibeCompanion||e.data.nonce!==nonce)return;
 const d=e.data;
 if(d.type==='hello'&&!token){parentOrigin=e.origin;request=d;document.querySelector('#codex').checked=!!d.requestCodex;identity.textContent=(d.email||'')+'\nBoard / 画板：'+d.boardName;approve.disabled=false;status.textContent='Review the scope, then connect / 核对范围后连接';return;}
 if(d.type==='command'&&token){try{const result=await call(d.command==='import'?'import':d.command==='codex'?'codex':d.command==='speech'?'speech':'action',d.command==='import'?{}:{input:d.input});send({type:'result',id:d.id,result});}catch(e){send({type:'result',id:d.id,error:e.message});}}
});
approve.onclick=async()=>{approve.disabled=true;try{const r=await call('pair',{...request,origin:parentOrigin,confirmed:true,codex:document.querySelector('#codex').checked,speech:document.querySelector('#speech').checked});token=r.token;delete request.access;status.textContent='Connected · keyboard / mouse actions remain visible in Vibe Board / 已连接，操作记录会显示在画板';approve.hidden=true;revoke.hidden=false;send({type:'paired',expiresAt:r.expiresAt,scope:r.scope});}catch(e){status.textContent=e.message;approve.disabled=false;}};
revoke.onclick=async()=>{try{await call('revoke',{});}finally{token=null;send({type:'revoked'});revoke.hidden=true;status.textContent='Disconnected / 已撤回';}};
if(opener)opener.postMessage({vibeCompanion:true,nonce,type:'ready'},'*');
