export function healthAlerts(doc,{discussions=[],handoffs=[],now=Date.now()}={}){
 const rules={inactiveDays:7,rejectionLimit:2,pendingPerOwner:5,...doc.healthRules},alerts=[],pending=new Map();
 for(const p of doc.items.filter(p=>p.type==='project')){
  const outputs=p.outputs||[],at=[p.updatedAt,p.createdAt,...outputs.map(o=>o.at),...discussions.filter(d=>d.project_item===p.id).map(d=>d.created_at),...handoffs.filter(h=>h.to_item===p.id||h.from_item===p.id).map(h=>h.created_at)].map(Date.parse).filter(Number.isFinite);
  if(at.length&&p.status!=='done'&&now-Math.max(...at)>rules.inactiveDays*86400000)alerts.push({projectId:p.id,kind:'inactive',count:Math.floor((now-Math.max(...at))/86400000),owner:p.ownerRole});
  const rejected=outputs.filter(o=>o.status==='rejected').length;if(rejected>=rules.rejectionLimit)alerts.push({projectId:p.id,kind:'rejected',count:rejected,owner:p.ownerRole});
  if(p.status==='failed')alerts.push({projectId:p.id,kind:'failed',count:1,owner:p.ownerRole});
  const owner=(p.members||[]).filter(m=>m.kind==='human').map(m=>m.userId||m.email||m.name).join(', ')||p.ownerRole;
  const n=outputs.filter(o=>o.status==='pending').length;pending.set(owner,(pending.get(owner)||0)+n);
 }
 for(const [owner,count] of pending)if(count>=rules.pendingPerOwner)alerts.push({kind:'overloaded',owner,count});return alerts;
}
export function groupQuestions(messages,{since=0}={}){
 const groups=[];const tokens=s=>new Set((s.toLowerCase().match(/[a-z0-9]+|[\u3400-\u9fff]/g)||[]).filter(t=>t.length>1||/[\u3400-\u9fff]/.test(t)));
 for(const m of messages.filter(m=>m.role==='user'&&(!since||Date.parse(m.at||m.created_at)>=since))){const t=tokens(m.text||'');const group=groups.find(g=>{const overlap=[...t].filter(x=>g.tokens.has(x)).length;return overlap/Math.max(1,t.size+g.tokens.size-overlap)>.6;});if(group){group.count++;group.ids.push(m.id);}else groups.push({title:m.text,tokens:t,count:1,ids:[m.id]});}
 return groups.map(({tokens,...g})=>g).sort((a,b)=>b.count-a.count);
}
export function handoverChecklist(doc,person,{questions=[],handoffs=[]}={}){
 return doc.items.filter(p=>p.type==='project'&&(p.ownerRole===person||(p.members||[]).some(m=>[m.id,m.userId,m.email,m.name,m.role].includes(person)))).map(p=>({projectId:p.id,title:p.title,brief:p.brief||'',pending:(p.outputs||[]).filter(o=>o.status==='pending').map(o=>({id:o.id,kind:o.kind})),questions:questions.filter(q=>q.project_item===p.id&&!q.answer).map(q=>q.body),waiting:(doc.links||[]).filter(l=>l.from===p.id&&!handoffs.some(h=>h.link_id===l.id)).map(l=>l.to)}));
}
export function validateQuiz(raw,sources){
 const ids=new Set(sources.map(s=>s.id));if(!Array.isArray(raw.questions)||raw.questions.length!==5)throw Error('A quiz must contain exactly five questions');
 return raw.questions.map(q=>{if(typeof q.question!=='string'||!Array.isArray(q.options)||q.options.length!==4||q.options.some(o=>typeof o!=='string')||!Number.isInteger(q.correct)||q.correct<0||q.correct>3||!Array.isArray(q.sources)||!q.sources.length||q.sources.some(id=>!ids.has(id)))throw Error('Invalid quiz options or sources');return {question:q.question.slice(0,1000),options:q.options.map(s=>s.slice(0,500)),correct:q.correct,sources:q.sources,explanation:String(q.explanation||'').slice(0,2000)};});
}
