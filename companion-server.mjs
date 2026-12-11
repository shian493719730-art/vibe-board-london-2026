import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
const publicOrigin=process.env.VIBE_BOARD_ORIGIN||'https://vibe-board-london-2026.shian493719370.chatgpt.site';
export function createCompanion({officeBrowser,origin}){
 const sessions=new Map();
 return async function handle(req,res,path){
  const json=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
  if(req.method==='GET'&&path==='/companion/'){
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; connect-src 'self'"});res.end(readFileSync('companion/index.html'));return true;
  }
  if(req.method==='GET'&&path==='/companion/app.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'});res.end(readFileSync('companion/app.js'));return true;}
  if(req.method==='GET'&&path==='/fixtures/job-application'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; form-action 'none'"});res.end(readFileSync('companion/fixture.html'));return true;}
  if(req.method==='GET'&&path==='/companion/fixture.js'){res.writeHead(200,{'Content-Type':'text/javascript'});res.end(readFileSync('companion/fixture.js'));return true;}
  if(!path.startsWith('/companion-api/'))return false;
  try{
   if(req.method!=='POST'||req.headers.origin!==origin)return json(403,{error:'Same-origin request required'}),true;
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>150000)throw Error('Request too large');}const b=JSON.parse(raw);
   if(path==='/companion-api/pair'){
    if(!b.confirmed||![publicOrigin,origin].includes(b.origin)||!/^[a-zA-Z0-9_-]{20,100}$/.test(b.nonce||'')||!/^[0-9a-f-]{36}$/i.test(b.board||''))throw Error('Invalid pairing request');
    const headers={apikey:process.env.SUPABASE_PUBLISHABLE_KEY,Authorization:'Bearer '+b.access};
    const auth=await fetch(process.env.SUPABASE_URL+'/auth/v1/user',{headers,signal:AbortSignal.timeout(10000)});if(!auth.ok)throw Error('Sign in to Vibe Board first');const user=await auth.json();
    const membership=await fetch(process.env.SUPABASE_URL+'/rest/v1/board_members?board_id=eq.'+b.board+'&user_id=eq.'+user.id+'&select=role',{headers,signal:AbortSignal.timeout(10000)});
    const members=membership.ok?await membership.json():[];if(!members.some(x=>['owner','editor'].includes(x.role)))throw Error('An owner or editor account is required');
    for(const [oldToken,old] of sessions){if(old.expiresAt<Date.now()||(old.user===user.id&&old.board===b.board)){sessions.delete(oldToken);await officeBrowser(old.id,{action:'stop'}).catch(()=>{});}}
    const token=randomBytes(32).toString('hex');const expiresAt=Date.now()+30*60000;
    sessions.set(token,{id:randomBytes(16).toString('hex'),user:user.id,email:user.email,board:b.board,expiresAt,pending:null});
    return json(200,{token,expiresAt,scope:['fictional-application:keyboard-mouse','codex:selected-import']}),true;
   }
   const s=sessions.get(req.headers.authorization?.replace(/^Bearer /,''));if(!s||Date.now()>s.expiresAt)throw Error('Local companion authorization expired');
   if(path==='/companion-api/import'){
    if(!process.env.RELAY_CODEX_IMPORT_OWNER||s.email?.toLowerCase()!==process.env.RELAY_CODEX_IMPORT_OWNER.toLowerCase())throw Error('This private Codex handoff belongs to a different account');
    return json(200,JSON.parse(readFileSync('work/live-workspace/codex-resume-handoff.json','utf8'))),true;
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
   if(path==='/companion-api/revoke'){sessions.delete(req.headers.authorization?.replace(/^Bearer /,''));await officeBrowser(s.id,{action:'stop'}).catch(()=>{});return json(200,{revoked:true}),true;}
   return json(404,{error:'Not found'}),true;
  }catch(error){return json(400,{error:error.message}),true;}
 };
}
