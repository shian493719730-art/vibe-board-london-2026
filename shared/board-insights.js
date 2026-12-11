export function relatedProject(project,user){
 if(!user)return false;const keys=new Set([user.id,user.email,user.user_metadata?.display_name,user.user_metadata?.name].filter(Boolean).map(x=>String(x).toLowerCase()));
 return [project.ownerId,project.owner_id,project.owner,...(project.members||[]).flatMap(m=>[m.user_id,m.userId,m.id,m.email,m.name])].some(x=>x&&keys.has(String(x).toLowerCase()));
}
export function waitingAge(project,now=Date.now()){
 const dates=(project.outputs||[]).filter(o=>o.status==='pending').map(o=>Date.parse(o.at)).filter(Number.isFinite);if(!dates.length)return null;
 const hours=Math.max(0,(now-Math.min(...dates))/3600000);return {hours,days:Math.floor(hours/24),level:hours>=72?'old':hours>=24?'warm':'fresh'};
}
export function replayScript(events,runs=[],day){
 const list=[...events.map(e=>({at:new Date(e.at).toISOString(),projectId:e.pid,label:e.text,kind:e.kind})),...runs.flatMap(r=>(r.events||[]).map(e=>({at:e.created_at,projectId:r.project_item,label:e.label,kind:e.kind})))];
 return list.filter(e=>e.at&&(!day||e.at.slice(0,10)===day)).sort((a,b)=>a.at.localeCompare(b.at)).slice(-120);
}
