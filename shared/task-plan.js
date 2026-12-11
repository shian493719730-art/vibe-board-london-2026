export function validatePlan(raw,{projectIds,roleIds}){
 if(!raw||!Array.isArray(raw.nodes)||raw.nodes.length<1||raw.nodes.length>6)throw Error('A plan needs 1–6 nodes');
 const ids=new Set(raw.nodes.map(n=>n.id));if(ids.size!==raw.nodes.length)throw Error('Plan node IDs must be unique');
 const nodes=raw.nodes.map(n=>{
  if(typeof n.id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(n.id)||!projectIds.includes(n.projectId)||!roleIds.includes(n.role)||typeof n.instruction!=='string'||!n.instruction.trim())throw Error('Invalid task node');
  if(n.dependsOn!=null&&!Array.isArray(n.dependsOn))throw Error('Dependencies must be a list');const dependsOn=[...new Set(n.dependsOn||[])];if(dependsOn.some(id=>!ids.has(id)||id===n.id))throw Error('Invalid task dependency');
  return {id:n.id,title:String(n.title||n.instruction).slice(0,120),projectId:n.projectId,role:n.role,instruction:n.instruction.slice(0,4000),dependsOn,route:n.route&&typeof n.route.provider==='string'&&typeof n.route.model==='string'?{provider:n.route.provider,model:n.route.model}:null,status:'pending'};
 });
 const visited=new Set(),active=new Set();function visit(id){if(active.has(id))throw Error('Task dependencies contain a cycle');if(visited.has(id))return;active.add(id);for(const dep of nodes.find(n=>n.id===id).dependsOn)visit(dep);active.delete(id);visited.add(id);}nodes.forEach(n=>visit(n.id));return {title:String(raw.title||'Work plan').slice(0,160),nodes};
}
export function planNodeState(node,plan,doc,handoffs){
 if(node.status==='completed'&&doc.items.find(p=>p.id===node.projectId)?.outputs?.find(o=>o.id===node.outputId)?.status==='rejected')return 'returned';
 if(node.status==='running'||node.status==='failed'||node.status==='completed')return node.status;
 for(const id of node.dependsOn){const upstream=plan.nodes.find(n=>n.id===id);if(upstream.status!=='completed')return 'waiting';const p=doc.items.find(p=>p.id===upstream.projectId),out=p?.outputs?.find(o=>o.id===upstream.outputId);if(out?.status!=='confirmed')return 'needs_review';
  if(upstream.projectId!==node.projectId&&!handoffs.some(h=>h.from_item===upstream.projectId&&h.to_item===node.projectId&&(h.payload?.outputs||[]).some(o=>o.id===upstream.outputId)))return 'needs_handoff';
 }return 'ready';
}
export function readyPlanNodes(plan,doc,handoffs){return plan.nodes.filter(n=>planNodeState(n,plan,doc,handoffs)==='ready');}
