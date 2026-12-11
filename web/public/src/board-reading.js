import {relatedProject} from '../../shared/board-insights.js';
import {h,icon,modal,clear} from './ui.js';
import {S,projects} from './store.js';
import {W,button,pill,copy} from './conversation.js';
import {openRoom} from './room.js';
const text=(tag,value)=>h(tag,{'data-user-content':true},value||'');
const projectCard=p=>h('div.vb2-card.vb2-reading-card',{},h('div.vb2-row',{},pill(p.status||'idle',p.status==='done'?'ok':p.status==='failed'?'bad':'blue'),h('span.vb2-muted',{},p.due||'—')),button(p.title,()=>openRoom(p.id),'project-title'),text('p.vb2-muted',p.brief?.slice(0,180)),h('small.vb2-muted',{},W('Next handoff: ','下一棒：'),S.doc.links.filter(l=>l.from===p.id).map(l=>projects().find(x=>x.id===l.to)?.title).filter(Boolean).join(', ')||W('No downstream project','无下游项目')));
export const READING_VIEWS=[{id:'subway',name:'线路图',tip:'按阶段阅读项目主线'},{id:'story',name:'故事板',tip:'依次阅读项目目标、产出和下一棒'},{id:'people',name:'人员泳道',tip:'按负责人查看项目与待确认事项'}];
export function readingView(view){
 const ps=projects().filter(p=>!S.onlyMine||relatedProject(p,S.user)),root=h('div.vb2-page.vb2-reading-view');
 if(view==='people'){
  const names=[...new Set(ps.flatMap(p=>(p.members||[]).map(m=>m.name||m.role)))];
  root.append(h('h2',{},W('Work, by teammate','按成员查看工作')),...names.map(name=>h('section.vb2-card',{},h('h3',{},name),h('div.vb2-story-lane',{},ps.filter(p=>(p.members||[]).some(m=>(m.name||m.role)===name)).map(projectCard)))));
 }else if(view==='subway')root.append(h('h2',{},W('The path from brief to delivery','从需求到交付的主线')),h('div.vb2-subway',{},...['req','exec','accept'].map((stage,i)=>h('section',{},h('h3',{},h('span.vb2-step',{},i+1),W(...([['Brief & decide','需求与决策'],['Build together','执行与协作'],['Review & archive','验收与归档']][i]))),ps.filter(p=>p.stage===stage).map(projectCard)))));
 else root.append(h('h2',{},W('The project story','项目故事')),...['req','exec','accept'].flatMap(s=>ps.filter(p=>p.stage===s).map((p,i)=>h('div.vb2-story-row',{},h('span.vb2-step',{},icon(p.ownerRole||'project',17)),projectCard(p)))));
 return root;
}
export function startBoardTour(focus){
 const ps=['req','exec','accept'].flatMap(s=>projects().filter(p=>p.stage===s));if(!ps.length)return;
 let index=0,timer,playing=false;const body=h('div.vb2-stack');
 const draw=()=>{const p=ps[index];focus(p.id);clear(body,h('div.vb2-row',{},pill(`${index+1} / ${ps.length}`,'blue'),text('strong',p.title)),text('p.vb2-prose',p.commentary||p.brief||W('No project brief yet.','尚无项目说明。')),h('p.vb2-muted',{},W('Review the confirmed outputs and the next handoff before moving on.','继续前，核对已确认成果和下一棒。')),h('div.vb2-row',{},button(W('Previous','上一个'),()=>{index=Math.max(0,index-1);draw();},'',{disabled:index===0}),button(playing?W('Pause','暂停'):W('Play tour','播放导览'),()=>{playing=!playing;if(playing){timer=setInterval(()=>{if(index===ps.length-1){playing=false;clearInterval(timer);}else index++;draw();},4000);}else clearInterval(timer);draw();}),button(W('Next','下一个'),()=>{index=Math.min(ps.length-1,index+1);draw();},'',{disabled:index===ps.length-1}),button(W('Open project','打开项目'),()=>openRoom(p.id))));};
 modal({title:W('A quick board tour','画板快速导览'),body,onClose:()=>clearInterval(timer),actions:[{label:W('Close','关闭')}]});draw();
}
export function copyViewLink(){const u=new URL(location.href);u.search='';u.hash='';u.searchParams.set('board',S.board?.id);u.searchParams.set('view',S.boardView||'canvas');if(S.sel.size===1)u.searchParams.set('project',[...S.sel][0]);copy(u.href);}
