import {CodexBridge} from './server/codex-bridge.js';
import {speechStatus,transcribeLocal} from './server/speech.js';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
const publicOrigin=process.env.VIBE_BOARD_ORIGIN||'https://vibe-board-london-2026.shian493719370.chatgpt.site';
export function createCompanion({officeBrowser,origin}){
 const sessions=new Map();
 const codexOwner=s=>process.env.RELAY_CODEX_IMPORT_OWNER&&s.email?.toLowerCase()===process.env.RELAY_CODEX_IMPORT_OWNER.toLowerCase();
 return async function handle(req,res,path){
  const json=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
  if(req.method==='GET'&&path==='/companion/'){
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; connect-src 'self'"});res.end(readFileSync('companion/index.html'));return true;
  }
  if(req.method==='GET'&&path==='/companion/app.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'});res.end(readFileSync('companion/app.js','utf8').replace("'https://vibe-board-london-2026.shian493719370.chatgpt.site'",JSON.stringify(publicOrigin)));return true;}
  if(req.method==='GET'&&path==='/fixtures/job-application'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; form-action 'none'"});res.end(readFileSync('companion/fixture.html'));return true;}
  if(req.method==='GET'&&path==='/companion/fixture.js'){res.writeHead(200,{'Content-Type':'text/javascript'});res.end(readFileSync('companion/fixture.js'));return true;}
  if(!path.startsWith('/companion-api/'))return false;
  try{
   if(req.method!=='POST'||req.headers.origin!==origin)return json(403,{error:'Same-origin request required'}),true;
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>(path==='/companion-api/speech'?3000000:150000))throw Error('Request too large');}const b=JSON.parse(raw);
   if(path==='/companion-api/pair'){
    if(!b.confirmed||![publicOrigin,origin].includes(b.origin)||!/^[a-zA-Z0-9_-]{20,100}$/.test(b.nonce||'')||!/^[0-9a-f-]{36}$/i.test(b.board||''))throw Error('Invalid pairing request');
    const headers={apikey:process.env.SUPABASE_PUBLISHABLE_KEY,Authorization:'Bearer '+b.access};
    const auth=await fetch(process.env.SUPABASE_URL+'/auth/v1/user',{headers,signal:AbortSignal.timeout(10000)});if(!auth.ok)throw Error('Sign in to Vibe Board first');const user=await auth.json();
    const membership=await fetch(process.env.SUPABASE_URL+'/rest/v1/board_members?board_id=eq.'+b.board+'&user_id=eq.'+user.id+'&select=role',{headers,signal:AbortSignal.timeout(10000)});
    const members=membership.ok?await membership.json():[];if(!members.some(x=>['owner','editor'].includes(x.role)))throw Error('An owner or editor account is required');
    for(const [oldToken,old] of sessions){if(old.expiresAt<Date.now()||(old.user===user.id&&old.board===b.board)){sessions.delete(oldToken);clearTimeout(old.expiry);await old.bridge?.stop().catch(()=>{});old.bridge?.close();await officeBrowser(old.id,{action:'stop'}).catch(()=>{});}}
    const token=randomBytes(32).toString('hex');const expiresAt=Date.now()+30*60000;
    const codex=!!b.codex&&process.env.RELAY_CODEX_THREAD_ID&&process.env.RELAY_CODEX_IMPORT_OWNER?.toLowerCase()===user.email?.toLowerCase();
    if(b.codex&&!codex)throw Error('The selected private Codex conversation is not configured for this account.');
    const speech=!!b.speech&&speechStatus().available;
    const paired={id:randomBytes(16).toString('hex'),user:user.id,email:user.email,board:b.board,expiresAt,pending:null,access:b.access,codex:!!codex,speech,bridge:null};sessions.set(token,paired);
    const expiry=setTimeout(()=>{sessions.delete(token);paired.bridge?.stop().catch(()=>{}).finally(()=>paired.bridge?.close());},30*60000);paired.expiry=expiry;expiry.unref();
    return json(200,{token,expiresAt,scope:['fictional-application:keyboard-mouse','codex:selected-import',...(codex?['codex:selected-thread','codex:visible-keyboard-mouse']:[]),...(speech?['speech:local-whisper']:[])]}),true;
   }
   const s=sessions.get(req.headers.authorization?.replace(/^Bearer /,''));if(!s||Date.now()>s.expiresAt)throw Error('Local companion authorization expired');
   const allowed=await fetch(process.env.SUPABASE_URL+'/rest/v1/board_members?board_id=eq.'+s.board+'&user_id=eq.'+s.user+'&select=role',{headers:{apikey:process.env.SUPABASE_PUBLISHABLE_KEY,Authorization:'Bearer '+s.access},signal:AbortSignal.timeout(10000)});const roles=allowed.ok?await allowed.json():[];if(!roles.some(m=>['owner','editor'].includes(m.role))){sessions.delete(req.headers.authorization?.replace(/^Bearer /,''));s.bridge?.close();throw Error('Team access was revoked.');}
   if(path==='/companion-api/speech'){
    if(!s.speech)throw Error('Enable local speech in the companion scope before recording.');
    return json(200,await transcribeLocal(b.input||{})),true;
   }
   if(path==='/companion-api/codex'){
    if(!s.codex||!codexOwner(s))throw Error('Confirm selected-thread access in the companion first.');
    s.bridge||=new CodexBridge({autoStart:true,threadId:process.env.RELAY_CODEX_THREAD_ID,boardId:s.board,userId:s.user});
    const op=b.input?.op||'status';let result;
    if(op==='status')result=await s.bridge.status(Number(b.input?.since)||0);
    else if(op==='history')result=await s.bridge.history();
    else if(op==='send')result=await s.bridge.send(b.input.text);
    else if(op==='control')result=await s.bridge.control(b.input.action);
    else if(op==='stop')result=await s.bridge.stop();
    else if(op==='respond')result=await s.bridge.respond(b.input.requestId,b.input.answer||{});
    else throw Error('Unsupported Codex operation');
    return json(200,result),true;
   }
   if(path==='/companion-api/import'){
    if(!process.env.RELAY_CODEX_IMPORT_OWNER||s.email?.toLowerCase()!==process.env.RELAY_CODEX_IMPORT_OWNER.toLowerCase())throw Error('This private Codex handoff belongs to a different account');
    return json(200,JSON.parse(readFileSync(process.env.RELAY_CODEX_IMPORT_PATH||'work/live-workspace/codex-resume-handoff.json','utf8'))),true;
   }
   if(path==='/companion-api/action'){
    let input=b.input||{};
    if(input.action==='confirm'){
     if(!s.pending||input.ticket!==s.pending.ticket)throw Error('Confirmation is no longer available');
     const pending=s.pending;s.pending=null;if(!input.approve)return json(200,{cancelled:true}),true;input={...pending.proposal,approved:true};
    }else{input={...input,approved:false};if(input.action==='stop')s.pending=null;else if(s.pending)throw Error('Confirm or cancel the pending action first');}
    const result=await officeBrowser(s.id,input);
    if(result.requiresConfirmation){const ticket=randomBytes(16).toString('hex');s.pending={ticket,proposal:result.proposal};result.ticket=ticket;delete result.proposal;}
    return json(200,result),true;
   }
   if(path==='/companion-api/revoke'){clearTimeout(s.expiry);await s.bridge?.stop().catch(()=>{});s.bridge?.close();sessions.delete(req.headers.authorization?.replace(/^Bearer /,''));await officeBrowser(s.id,{action:'stop'}).catch(()=>{});return json(200,{revoked:true}),true;}
   return json(404,{error:'Not found'}),true;
  }catch(error){return json(400,{error:error.message}),true;}
 };
}
