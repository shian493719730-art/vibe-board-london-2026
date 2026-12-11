export async function signedMeter(env,access,message){
 const text=JSON.stringify(message),secret=env.MODEL_POLICY_SIGNING_KEY;if(!secret)throw Object.assign(new Error('Model accounting is not configured on the server.'),{status:503});
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const signature=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(text));const proof=[...new Uint8Array(signature)].map(b=>b.toString(16).padStart(2,'0')).join('');
 return supabaseRPC(env,access,'workspace_meter',{p_message:text,p_proof:proof});
}
export async function supabaseRPC(env,access,name,body){
 const response=await fetch(env.SUPABASE_URL+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,...(access?{Authorization:'Bearer '+access}:{}),'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
 const value=await response.json().catch(()=>({}));if(!response.ok)throw Object.assign(new Error(value.message||'Workspace service unavailable'),{status:/budget|price/i.test(value.message||'')?402:response.status===401?401:403});return value;
}
export function cloudMeterServices(env,access){return {
 async runtime(context){if(!access)throw Object.assign(new Error('Sign in to your workspace.'),{status:401});const auth=await fetch(env.SUPABASE_URL+'/auth/v1/user',{headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,Authorization:'Bearer '+access},signal:AbortSignal.timeout(15000)});if(!auth.ok)throw Object.assign(new Error('Sign in again.'),{status:401});const user=await auth.json();context.userId=user.id;return supabaseRPC(env,access,'workspace_runtime',{p_board:context.boardId});},
 reserve:message=>signedMeter(env,access,{...message,op:'reserve'}),finish:message=>signedMeter(env,access,{...message,op:'finish'}),
};}
