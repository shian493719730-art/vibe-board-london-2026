import {S,ls} from './store.js';
import {client} from './cloud.js';
import {api} from './api.js';
export async function audit(action,target,detail={}){
 const board=S.board?.id;if(!board)return;
 const row={board_id:board,actor_id:S.user?.id||null,source:'client',action,target,detail,created_at:new Date().toISOString()};
 const key=`vibe:audit:${S.user?.id||'local'}:${board}`;ls.set(key,[row,...ls.get(key,[])].slice(0,500));
 if(S.repo?.kind!=='cloud'){try{await api.appendAudit({action,target,detail});}catch(error){row.syncError=error.message;ls.set(key,[row,...ls.get(key,[]).filter(x=>x!==row)].slice(0,500));}}
 if(S.repo?.kind==='cloud'){const {error}=await client().from('workspace_audit').insert(row);if(error)row.syncError=error.message;}
}
export async function auditRows(){
 if(S.repo?.kind!=='cloud')return api.localAudit();
 if(S.repo?.kind==='cloud'){const {data,error}=await client().from('workspace_audit').select('*').eq('board_id',S.board.id).order('id',{ascending:false}).limit(500);if(error)throw error;return data;}
 return ls.get(`vibe:audit:local:${S.board?.id}`,[]);
}
