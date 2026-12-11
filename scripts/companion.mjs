import http from 'node:http';
import {createCompanion} from '../companion-server.mjs';
import {standaloneBrowser} from '../companion-browser.mjs';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('..',import.meta.url)));
const origin='http://127.0.0.1:49382';
if(!process.env.SUPABASE_URL||!process.env.SUPABASE_PUBLISHABLE_KEY)throw Error('Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in .env');
process.env.RELAY_COMPANION_FIXTURE=origin+'/fixtures/job-application';
const handle=createCompanion({officeBrowser:standaloneBrowser(),origin});
const server=http.createServer(async(req,res)=>{
 if(req.headers.host!=='127.0.0.1:49382'||(req.headers.origin&&req.headers.origin!==origin)){res.writeHead(403);return res.end('Forbidden origin');}
 if(!await handle(req,res,new URL(req.url,origin).pathname)){res.writeHead(404);res.end('Not found');}
});
server.listen(49382,'127.0.0.1',()=>console.log('Vibe Board companion: '+origin+'/companion/'));
