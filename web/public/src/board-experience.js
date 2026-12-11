import {h,clear,modal,toast} from './ui.js';
import {S,projects,commit,canEdit} from './store.js';
import {W,button,download,copy} from './conversation.js';
import {collectEvents} from './journal.js';
import {activityRuns} from './activity.js';
import {replayScript} from '../../shared/board-insights.js';
export function commentaryDialog(){
 const inputs=projects().map(p=>({p,input:h('textarea.vb2-input',{rows:2,value:p.commentary||'',disabled:!canEdit(),'aria-label':p.title})}));
 modal({title:W('Explain this board','画板讲解层'),wide:true,body:h('div.vb2-stack',{},h('p.vb2-muted',{},W('Write a short explanation for each station. Presentation mode reads this layer, while the project brief stays intact.','给每一站写一句讲解，演示模式读取这些内容，项目说明单独保留。')),...inputs.map(({p,input})=>h('label.vb2-stack',{},p.title,input))),actions:[{label:W('Close','关闭')},...(canEdit()?[{label:W('Save explanations','保存讲解'),primary:true,onClick:()=>commit(()=>inputs.forEach(({p,input})=>{p.commentary=input.value.slice(0,2000);} ))}]:[])]});
}
export function presentation(focus){
 const list=projects();if(!list.length){toast(W('Add a project first.','请先添加项目。'));return;}let i=0;const body=h('div.vb2-presentation');let view;
 const draw=()=>{const p=list[i];focus(p.id);clear(body,h('small',{},`${i+1} / ${list.length} · ${S.board.name}`),h('h1',{'data-user-content':true},p.title),h('p.vb2-prose',{'data-user-content':true},p.commentary||p.brief||''),h('div.vb2-row',{},button(W('Previous','上一站'),()=>{i--;draw();},'',{disabled:i===0}),button(W('Next','下一站'),()=>{i++;draw();},'primary',{disabled:i===list.length-1}),button(W('Exit','退出'),()=>view.close())));};
 view=modal({title:W('Presentation','演示模式'),wide:true,className:'vb2-presentation-modal',body});draw();
}
export function sharingDialog(){
 const make=mode=>{const u=new URL(location.href);u.search='';u.hash='';u.searchParams.set('board',S.board.id);u.searchParams.set('view','canvas');u.searchParams.set('display',mode);return u.href;};
 const url=make('embed');
 modal({title:W('Board, anywhere','随处查看画板'),body:h('div.vb2-stack',{},h('p.vb2-muted',{},W('These views keep Supabase membership checks. A link grants no access; the viewer signs in with their own account.','所有视图保留 Supabase 成员校验。链接不会授予权限，查看者使用自己的账号登录。')),button(W('Copy status-wall link','复制大屏链接'),()=>copy(make('wall'))),button(W('Copy mobile overview link','复制手机速览链接'),()=>copy(make('mobile'))),button(W('Copy private embed code','复制私有嵌入代码'),()=>copy(`<iframe title="Vibe Board" src="${url.replace(/&/g,'&amp;')}" width="100%" height="640" loading="lazy"></iframe>`)),h('p.vb2-muted',{},W('A browser may require signing in in a separate tab before loading an embedded private board.','浏览器可能要求先在独立标签页登录，才能加载嵌入的私有画板。'))),actions:[{label:W('Close','关闭')}]});
}
export function dailyTheatre(focus){
 const date=h('input.vb2-input',{type:'date',value:new Date().toISOString().slice(0,10),'aria-label':W('Replay date (UTC)','回放日期（UTC）')}),canvas=h('canvas.vb2-theatre',{width:1280,height:720}),caption=h('p.vb2-prose'),ctx=canvas.getContext('2d');let script=[],i=0,timer=null,recorder=null,chunks=[],closed=false;
 const paint=()=>{const ps=projects(),e=script[i];ctx.fillStyle='#f5f6fb';ctx.fillRect(0,0,1280,720);ctx.fillStyle='#596579';ctx.font='20px sans-serif';ctx.fillText(`${S.board.name} · ${date.value}`,48,44);const locations=new Map(ps.map((p,n)=>[p.id,{x:60+(n%3)*405,y:100+Math.floor(n/3)*175}]));
  for(const l of S.doc.links){const a=locations.get(l.from),b=locations.get(l.to);if(a&&b){ctx.strokeStyle='#adb5cc';ctx.beginPath();ctx.moveTo(a.x+160,a.y+50);ctx.lineTo(b.x+160,b.y+50);ctx.stroke();}}
  ps.slice(0,9).forEach(p=>{const {x,y}=locations.get(p.id);ctx.fillStyle=p.id===e?.projectId?'#e0e6ff':'#fff';ctx.fillRect(x,y,365,125);ctx.fillStyle='#26314b';ctx.font='bold 20px sans-serif';ctx.fillText(p.title.slice(0,28),x+18,y+35);ctx.font='17px sans-serif';ctx.fillText(p.status||'idle',x+18,y+70);});ctx.fillStyle='#26314b';ctx.fillRect(0,635,1280,85);ctx.fillStyle='white';ctx.font='20px sans-serif';ctx.fillText((e?.label||W('No recorded events on this date.','当天没有记录。')).slice(0,90),40,684);caption.textContent=e?`${i+1}/${script.length} · ${e.at} · ${e.label}`:W('Choose a date with recorded work.','选择有实际记录的日期。');if(e?.projectId)focus(e.projectId);
 };
 const stop=()=>{clearInterval(timer);timer=null;if(recorder?.state==='recording')recorder.stop();};
 const play=()=>{stop();i=0;paint();if(!script.length)return;timer=setInterval(()=>{if(closed||i>=script.length-1){stop();return;}i++;paint();},1200);};
 const load=()=>{stop();script=replayScript(collectEvents(),activityRuns(),date.value);i=0;paint();};date.onchange=load;
 const record=()=>{if(!canvas.captureStream||!window.MediaRecorder){toast(W('This browser does not support video recording. Export the script instead.','此浏览器不支持视频录制，可导出回放脚本。'));return;}if(!script.length)return;stop();i=0;chunks=[];const stream=canvas.captureStream(25);recorder=new MediaRecorder(stream,{mimeType:MediaRecorder.isTypeSupported('video/webm;codecs=vp9')?'video/webm;codecs=vp9':'video/webm'});recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};recorder.onstop=()=>{stream.getTracks().forEach(t=>t.stop());if(chunks.length&&!closed){const u=URL.createObjectURL(new Blob(chunks,{type:'video/webm'}));const a=h('a',{href:u,download:`vibe-board-${date.value}.webm`});a.click();setTimeout(()=>URL.revokeObjectURL(u),5000);}};recorder.start();paint();timer=setInterval(()=>{if(i>=script.length-1){stop();return;}i++;paint();},1200);};
 modal({title:W('Daily theatre · recorded events','每日剧场 · 真实事件回放'),wide:true,body:h('div.vb2-stack',{},date,canvas,caption,h('div.vb2-row',{},button(W('Play','播放'),play),button(W('Pause','暂停'),stop),button(W('Export video (WebM)','导出视频（WebM）'),record),button(W('Export replay script','导出回放脚本'),()=>download('board-replay.json',JSON.stringify(script,null,2),'application/json')))),onClose:()=>{closed=true;stop();}});load();
}
