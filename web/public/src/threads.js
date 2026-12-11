import {S,ls} from './store.js';
import {client} from './cloud.js';
let dbPromise;
const saves=new Map();
const clone=x=>JSON.parse(JSON.stringify(x));
const scope=()=>`${S.repo?.kind}:${S.board?.id}:${S.user?.id||'local'}`;
async function db(){
  if(!globalThis.indexedDB)return null;
  return dbPromise ||= new Promise((resolve,reject)=>{const r=indexedDB.open('vibe-board-conversations',1);r.onupgradeneeded=()=>r.result.createObjectStore('threads',{keyPath:'id'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
}
async function localAll(key){try{const d=await db();if(!d)return ls.get('vibe:threads:'+key,[]);return await new Promise((resolve,reject)=>{const r=d.transaction('threads').objectStore('threads').getAll();r.onsuccess=()=>resolve(r.result.filter(t=>t.scope===key));r.onerror=()=>reject(r.error);});}catch{return ls.get('vibe:threads:'+key,[]);}}
async function localPut(thread){const t=clone(thread);try{const d=await db();if(d){await new Promise((resolve,reject)=>{const tx=d.transaction('threads','readwrite');tx.objectStore('threads').put(t);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});return;}}catch{/* fallback below */}const all=await localAll(t.scope);if(!ls.set('vibe:threads:'+t.scope,[t,...all.filter(x=>x.id!==t.id)].slice(0,200)))throw Error('Conversation could not be saved on this device');}
export function makeThread(title='New conversation'){return {id:crypto.randomUUID(),board_id:S.board?.id,created_by:S.user?.id||null,scope:scope(),title,visibility:'private',pinned:false,updated_at:new Date().toISOString(),messages:[]};}
export function saveThread(thread){
  // Serialize snapshots per conversation so a slower earlier response cannot overwrite a later one.
  const before=saves.get(thread.id)||Promise.resolve();
  const next=before.catch(()=>{}).then(()=>writeThread(thread));saves.set(thread.id,next);
  next.finally(()=>{if(saves.get(thread.id)===next)saves.delete(thread.id);}).catch(()=>{});return next;
}
async function writeThread(thread){
  thread.updated_at=new Date().toISOString();thread.syncError=null;if(thread.queued)thread.synced=false;await localPut(thread);
  if(thread.queued)return thread;
  if(!thread.created_by||thread.created_by!==S.user?.id||thread.board_id!==S.board?.id||S.repo?.kind!=='cloud')return thread;
  const c=client();if(!c)return thread;
  try{
    const {error}=await c.from('vibe_threads').upsert({id:thread.id,board_id:thread.board_id,created_by:thread.created_by,title:thread.title,visibility:thread.visibility,pinned:thread.pinned,model_route:thread.modelRoute||null,collaboration_mode:thread.collaborationMode||'auto',updated_at:thread.updated_at});if(error)throw error;
    if(thread.messages.length){const {error:e}=await c.from('vibe_messages').upsert(thread.messages.map((m,position)=>({id:m.id,thread_id:thread.id,created_by:thread.created_by,position,role:m.role,parts:m,created_at:m.at})));if(e)throw e;}
    thread.synced=true;await localPut(thread);
  }catch(e){thread.synced=false;thread.syncError=e.message;await localPut(thread);}
  return thread;
}
export async function loadThreads(){
  const key=scope(),board=S.board?.id,owner=S.user?.id;let all=await localAll(key),error=null;
  if(S.repo?.kind==='cloud'&&owner){
    const {data,error:e}=await client().from('vibe_threads').select('*').eq('board_id',board).order('updated_at',{ascending:false}).limit(200);
    if(e)error=e.message;
    else if(data?.length){
      const {data:msgs,error:me}=await client().from('vibe_messages').select('*').in('thread_id',data.map(t=>t.id)).order('position');
      if(me)error=me.message;
      else for(const remote of data){const cached=all.find(x=>x.id===remote.id);if(cached&&!cached.synced&&cached.updated_at>remote.updated_at)continue;const t={...remote,modelRoute:remote.model_route||null,collaborationMode:remote.collaboration_mode||'auto',scope:key,synced:true,messages:(msgs||[]).filter(m=>m.thread_id===remote.id).map(m=>m.parts)};await localPut(t);all=[t,...all.filter(x=>x.id!==t.id)];}
      // A team thread can become private or access can be revoked. Do not show stale shared caches.
      all=all.filter(t=>t.created_by===owner||data.some(r=>r.id===t.id));
    }else all=all.filter(t=>t.created_by===owner);
  }
  const legacy=ls.get(`relay:hubchat:${board}:${owner||'local'}`,[]);
  const migrationKey='vibe:migrated:'+key;
  if(legacy.length&&!ls.get(migrationKey)){
    const t=makeThread(S.lang==='en'?'Earlier coordinator conversation':'之前的统筹对话');t.messages=legacy.map(m=>({id:crypto.randomUUID(),role:m.from==='user'?'user':'assistant',text:m.text,at:m.at||new Date().toISOString(),failed:!!m.failed,model:m.model,citations:[],proposals:[]}));await saveThread(t);all.unshift(t);ls.set(migrationKey,true);
  }
  return {threads:all.sort((a,b)=>Number(b.pinned)-Number(a.pinned)||b.updated_at.localeCompare(a.updated_at)).slice(0,200),error};
}
export function watchThreads(fn){const c=client();if(!c||S.repo?.kind!=='cloud'||!S.board)return ()=>{};const channel=c.channel('vibe-threads:'+S.board.id+':'+crypto.randomUUID()).on('postgres_changes',{event:'*',schema:'public',table:'vibe_threads',filter:'board_id=eq.'+S.board.id},fn).subscribe();return ()=>c.removeChannel(channel);}
export async function deleteThread(thread){
 if(thread.created_by&&thread.created_by!==S.user?.id)throw Error('Only the author can delete this conversation');
 await (saves.get(thread.id)||Promise.resolve()).catch(()=>{});
 if(S.repo?.kind==='cloud'){const {error}=await client().from('vibe_threads').delete().eq('id',thread.id).eq('created_by',S.user.id);if(error)throw error;}
 const d=await db();if(d)await new Promise((resolve,reject)=>{const tx=d.transaction('threads','readwrite');tx.objectStore('threads').delete(thread.id);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});
 const all=ls.get('vibe:threads:'+thread.scope,[]);ls.set('vibe:threads:'+thread.scope,all.filter(t=>t.id!==thread.id));
}
