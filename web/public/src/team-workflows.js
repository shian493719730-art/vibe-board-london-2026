import {learn} from './first-steps.js';
import {S,ls,emit,canEdit} from './store.js';
import {client} from './cloud.js';
const key=()=>`vibe:team:${S.user?.id||'local'}:${S.board?.id}`;
const check=r=>{if(r.error)throw r.error;return r.data;};
export async function loadTeamWorkflows(){
 const board=S.board?.id,user=S.user?.id;if(!board)return;
 let questions=[],notifications=[],onboarding=[];
 if(S.repo?.kind==='cloud'){
  const c=client(),result=await Promise.all([c.from('workspace_questions').select('*').eq('board_id',board).order('created_at'),c.from('workspace_notifications').select('*').eq('board_id',board).order('created_at',{ascending:false}).limit(100),c.from('workspace_onboarding').select('*').eq('board_id',board)]);
  [questions,notifications,onboarding]=result.map(check);
 }else({questions=[],notifications=[],onboarding=[]}=ls.get(key(),{}));
 const members=S.repo.kind==='cloud'?await S.repo.members(board):[{user_id:'local',display_name:'You',role:'owner'}];
 if(board===S.board?.id&&user===S.user?.id){Object.assign(S,{questions,notifications,onboarding,members});emit('team-workflows');}
}
function localSave(){ls.set(key(),{questions:S.questions||[],notifications:S.notifications||[],onboarding:S.onboarding||[]});emit('team-workflows');}
export async function askMember({projectId=null,recipientId,body}){
 if(!canEdit())throw Error('Editor access required');
 if(S.repo?.kind==='cloud'){const q=check(await client().rpc('ask_team_member',{p_board:S.board.id,p_project:projectId,p_recipient:recipientId,p_body:body}));await loadTeamWorkflows();return q;}
 const q={id:crypto.randomUUID(),board_id:S.board.id,project_item:projectId,recipient_id:recipientId,body,asked_by:'local',created_at:new Date().toISOString()};S.questions||=[];S.questions.push(q);localSave();return q;
}
export async function answerQuestion(id,answer){
 const board=S.board?.id,user=S.user?.id;
 if(S.repo?.kind==='cloud'){const r=check(await client().rpc('answer_team_question',{p_id:id,p_answer:answer}));const d={...r.discussion,author_name:S.user?.email};if(board===S.board?.id&&user===S.user?.id){if(!S.discussions.some(x=>x.id===d.id))S.discussions.push(d);await loadTeamWorkflows();learn('answer');emit('discussions');}return r;}
 const q=S.questions?.find(q=>q.id===id);if(!q)throw Error('Question not found');Object.assign(q,{answer,answered_by:'local',answered_at:new Date().toISOString()});localSave();learn('answer');return q;
}
export async function notifyMember(recipient,body,kind='mention',ref=null){
 if(S.repo?.kind==='cloud')return check(await client().rpc('notify_member',{p_board:S.board.id,p_recipient:recipient,p_kind:kind,p_reference:ref,p_body:body}));
 S.notifications||=[];S.notifications.unshift({id:crypto.randomUUID(),recipient_id:recipient,body,kind,reference_id:ref,created_at:new Date().toISOString()});localSave();
}
export async function markRead(id){if(S.repo?.kind==='cloud')check(await client().rpc('mark_notification_read',{p_id:id}));const n=S.notifications?.find(n=>n.id===id);if(n)n.read_at=new Date().toISOString();emit('team-workflows');}
export async function markAllRead(){const board=S.board?.id,user=S.user?.id,ids=(S.notifications||[]).filter(n=>!n.read_at).map(n=>n.id);for(const id of ids){if(S.board?.id!==board||S.user?.id!==user)return;await markRead(id);}}
export function watchTeamWorkflows(){const c=client();if(!c||S.repo?.kind!=='cloud')return ()=>{};const id=S.board.id,channel=c.channel('team-workflows:'+id+':'+crypto.randomUUID());for(const table of ['workspace_notifications','workspace_questions','workspace_onboarding'])channel.on('postgres_changes',{event:'*',schema:'public',table,filter:'board_id=eq.'+id},()=>loadTeamWorkflows().catch(()=>{}));channel.subscribe();return ()=>c.removeChannel(channel);}
export async function saveQuiz(questions){const quiz={id:crypto.randomUUID(),board_id:S.board.id,created_by:S.user?.id,questions};if(S.repo?.kind==='cloud')check(await client().from('workspace_quizzes').insert(quiz));else ls.set('vibe:quiz:'+quiz.id,quiz);return quiz;}
export async function submitQuiz(quiz,answers){
 let result;if(S.repo?.kind==='cloud')result=check(await client().rpc('submit_onboarding_quiz',{p_quiz:quiz.id,p_answers:answers}));
 else{const score=quiz.questions.filter((q,i)=>q.correct===answers[i]).length;result={score,total:5,questions:quiz.questions};S.onboarding||=[];S.onboarding.push({quiz_id:quiz.id,user_id:'local',score,completed_at:new Date().toISOString()});localSave();}
 await loadTeamWorkflows();return result;
}
