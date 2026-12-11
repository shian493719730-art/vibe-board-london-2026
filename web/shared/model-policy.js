import {modelVendor} from './quality.js';
const fail=(message,status=403)=>{throw Object.assign(new Error(message),{status});};
const positive=n=>Number.isFinite(Number(n))&&Number(n)>0?Number(n):null;
const bound=(a,b)=>a&&b?Math.min(a,b):a||b||null;
export function effectivePolicy(board={},org={}){
 const a=Array.isArray(board.allowedProviders)?board.allowedProviders:[],b=Array.isArray(org.allowedProviders)?org.allowedProviders:[];
 const allowed=a.length&&b.length?a.filter(x=>b.includes(x)):a.length?a:b;
 const budgets={};for(const k of ['daily','perCall','perRole'])budgets[k]=bound(positive(board.budgets?.[k]),positive(org.budgets?.[k]));
 return {allowedProviders:allowed,denyAll:!!(a.length&&b.length&&!allowed.length),localOnly:!!(board.localOnly||org.localOnly),domesticOnly:!!(board.domesticOnly||org.domesticOnly),redact:org.redact===true||board.redact!==false,mode:['quality','balanced','economy'].includes(board.mode)?board.mode:'balanced',budgets,prices:{...board.prices,...org.prices},exploration:org.exploration!==false&&board.exploration!==false,projectPolicies:{...board.projectPolicies},defaultRoutes:{...board.defaultRoutes,...org.defaultRoutes},providerRegions:{...board.providerRegions,...org.providerRegions},maxOutputTokens:Math.min(4096,positive(board.maxOutputTokens)||4096,positive(org.maxOutputTokens)||4096)};
}
export function validatePolicy(raw={}){
 const p={allowedProviders:(raw.allowedProviders||[]).filter(x=>typeof x==='string').slice(0,100),localOnly:!!raw.localOnly,domesticOnly:!!raw.domesticOnly,redact:raw.redact!==false,mode:['quality','balanced','economy'].includes(raw.mode)?raw.mode:'balanced',exploration:raw.exploration!==false,budgets:{},prices:{},providerRegions:{},projectPolicies:{},defaultRoutes:{},maxOutputTokens:Math.min(4096,positive(raw.maxOutputTokens)||4096)};
 for(const k of ['daily','perCall','perRole']){if(raw.budgets?.[k]!=null&&raw.budgets[k]!==''&&!positive(raw.budgets[k]))fail('Budget must be positive',400);p.budgets[k]=positive(raw.budgets?.[k]);}
 for(const [id,price] of Object.entries(raw.prices||{}).slice(0,500)){if(!Number.isFinite(Number(price.input))||!Number.isFinite(Number(price.output))||price.input<0||price.output<0)fail('Invalid model price',400);p.prices[id]={input:Number(price.input),output:Number(price.output),currency:'USD',updatedAt:String(price.updatedAt||new Date().toISOString())};}
 for(const [id,region] of Object.entries(raw.providerRegions||{}))if(['CN','other','unknown'].includes(region))p.providerRegions[id]=region;
 for(const [id,flags] of Object.entries(raw.projectPolicies||{}).slice(0,500))p.projectPolicies[id]={localOnly:!!flags.localOnly,domesticOnly:!!flags.domesticOnly};
 for(const [role,r] of Object.entries(raw.defaultRoutes||{}).slice(0,50))if(typeof r?.provider==='string'&&typeof r?.model==='string')p.defaultRoutes[role]={provider:r.provider,model:r.model};
 return p;
}
export function providerLocal(p){try{const host=new URL(p.baseUrl||p.base).hostname;return !!p.local||['localhost','127.0.0.1','[::1]'].includes(host);}catch{return false;}}
export function providerRegion(p,policy){if(policy.providerRegions[p.id])return policy.providerRegions[p.id];try{const host=new URL(p.baseUrl||p.base).hostname;return /(?:^|\.)(?:deepseek\.com|bigmodel\.cn|aliyuncs\.com|volcengine\.com|moonshot\.cn)$/.test(host)?'CN':'unknown';}catch{return 'unknown';}}
export function eligibleModel(p,m,policy,{inputLength=0,excluded=[]}={}){
 return !policy.denyAll&&p.status==='ok'&&m.textOutput!==false&&!excluded.includes(p.id+'::'+m.id)&&(!policy.allowedProviders.length||policy.allowedProviders.includes(p.id))&&(!policy.localOnly||providerLocal(p))&&(!policy.domesticOnly||providerRegion(p,policy)==='CN')&&(!m.contextLength||m.contextLength>=inputLength);
}
export function quoteCost(route,inputTokens,maxOutput,policy){const price=policy.prices[route.provider+'::'+route.model];if(!price)return null;const cost=Math.ceil(inputTokens*price.input+maxOutput*price.output);if(!Number.isSafeInteger(cost)||cost<0)fail('Invalid price or token estimate',400);return cost;}
export function actualCost(route,usage,policy){if(!usage)return null;const input=usage.input_tokens??usage.prompt_tokens,output=usage.output_tokens??usage.completion_tokens;if(!Number.isSafeInteger(input)||!Number.isSafeInteger(output)||input<0||output<0)return null;try{return quoteCost(route,input,output,policy);}catch{return null;}}
export function rankModels(providers,policy,{task='orchestrator',inputLength=0,metrics=[],manual,preferredTier,preferredRoute,requireKnownVendor=false,excludeProviders=[],excludeVendors=[],random=Math.random}={}){
 const highRisk=['reviewer','maker','analyst','planner'].includes(task),weights=policy.mode==='economy'?{cost:.5,time:.15}:policy.mode==='quality'?{cost:.05,time:.05}:{cost:.2,time:.15};
 const rows=[];
 for(const p of providers)for(const m of p.models||[]){const metric=metrics.find(x=>x.provider===p.id&&x.model===m.id)||{},profile=m.executionProfile?.roles?.[task];
  if(requireKnownVendor&&!modelVendor(m.id)||!eligibleModel(p,m,policy,{inputLength})||excludeProviders.includes(p.id)||excludeVendors.includes(modelVendor(m.id))||Date.parse(metric.circuitUntil||'')>Date.now()||(!manual&&m.verification?.state==='failed'))continue;
  const quality=metric.accepted+metric.rejected>0?metric.accepted/(metric.accepted+metric.rejected):m.verification?.state==='passed'?.8:.5;
  const tier=m.tier==='strong'?1:m.tier==='balanced'?.65:.4,estimated=quoteCost({provider:p.id,model:m.id},inputLength,policy.maxOutputTokens,policy);
  if(Object.values(policy.budgets).some(Boolean)&&estimated===null)continue;
  if(policy.budgets.perCall&&estimated>Math.floor(policy.budgets.perCall*1e6))continue;
  const policyDefault=policy.defaultRoutes?.[task]?.provider===p.id&&policy.defaultRoutes?.[task]?.model===m.id;
  const reliabilityPreferred=preferredRoute?.provider===p.id&&preferredRoute?.model===m.id;
  const fixtureBonus=profile?(profile.passed>=3?.3:profile.passed?.1:profile.failed?-.4:0):0;
  const score=(reliabilityPreferred?1.5:0)+fixtureBonus+(preferredTier&&preferredTier===m.tier?.toLowerCase()?0.2:0)+(policyDefault?2:0)+quality*.6+(highRisk?tier*.4:(1-tier)*.2)-weights.cost*(estimated===null?.5:Math.min(1,estimated/100000))-weights.time*Math.min(1,(metric.medianMs||15000)/90000);
  rows.push({provider:p.id,model:m.id,tier:m.tier,score,estimatedMicrousd:estimated,reason:{reliabilityPreferred,preferredTier,policyDefault,quality,tier,fixtureProfile:profile||null,medianMs:metric.medianMs||null,verification:m.verification?.state||'unverified',mode:policy.mode,highRisk},metric});
 }
 rows.sort((a,b)=>b.score-a.score||a.model.localeCompare(b.model));
 if(manual){const chosen=rows.find(r=>r.provider===manual.provider&&r.model===manual.model);if(!chosen)fail('This model is blocked by the workspace policy, budget, capability or circuit breaker.');return [chosen,...rows.filter(r=>r!==chosen)];}
 if(!highRisk&&policy.exploration&&rows.length>1&&random()<.05){const at=1+Math.floor(random()*(rows.length-1));const chosen=rows.splice(Math.min(at,rows.length-1),1)[0];chosen.reason.exploration=true;rows.unshift(chosen);}
 if(!rows.length)fail('No model meets the workspace policy and budget. Configure a permitted route and its prices.');return rows;
}
export function assertBudgetQuote(quote,policy){if(Object.values(policy.budgets).some(Boolean)&&quote===null)fail('Configure model prices before enabling a hard budget.');if(policy.budgets.perCall&&quote>policy.budgets.perCall*1e6)fail('This call exceeds its configured budget.',402);}
