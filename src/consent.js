export const MODEL_SCOPE={id:'model:invoke',name:'调用模型',detail:'以当前团队账号使用服务端已配置模型；可随时撤回'};
const headers=(env,access)=>({apikey:env.SUPABASE_PUBLISHABLE_KEY,Authorization:'Bearer '+access,'content-type':'application/json'});
export async function modelConsent(env,access){
 if(!access)return null;
 const r=await fetch(env.SUPABASE_URL+'/rest/v1/model_consents?select=created_at,expires_at,scopes',{headers:headers(env,access)});
 if(!r.ok)return null;
 const rows=await r.json();const row=Array.isArray(rows)?rows[0]:null;
 return row&&Date.parse(row.expires_at)>Date.now()&&row.scopes?.includes('model:invoke')?row:null;
}
export async function grantModelConsent(env,access,userId){
 const now=new Date(),expires=new Date(now.getTime()+12*3600000);
 const r=await fetch(env.SUPABASE_URL+'/rest/v1/model_consents?on_conflict=user_id',{method:'POST',headers:{...headers(env,access),Prefer:'resolution=merge-duplicates,return=representation'},body:JSON.stringify({user_id:userId,scopes:['model:invoke'],created_at:now.toISOString(),expires_at:expires.toISOString()})});
 if(!r.ok)throw Object.assign(new Error('Model authorization could not be saved. Please retry.'),{status:503});
 return {token:'cloud:'+userId,scopes:['model:invoke'],expiresAt:expires.toISOString()};
}
export async function revokeModelConsent(env,access,userId){
 const r=await fetch(env.SUPABASE_URL+'/rest/v1/model_consents?user_id=eq.'+encodeURIComponent(userId),{method:'DELETE',headers:headers(env,access)});
 if(!r.ok)throw Object.assign(new Error('Authorization could not be revoked. Please retry.'),{status:503});
 return {ok:true};
}
