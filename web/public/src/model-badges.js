import {h} from './ui.js';
import {S} from './store.js';
import {routeFor} from './api.js';
const logos={gpt:['#10A37F','<path d="M10 3l6 3.5v7L10 17l-6-3.5v-7z" fill="none" stroke="white" stroke-width="2"/>'],claude:['#D97757','<path d="M10 3v14M3 10h14M5 5l10 10M15 5L5 15" stroke="white" stroke-width="2.2"/>'],gemini:['#4285F4','<path d="M10 2C11 7 13 9 18 10 13 11 11 13 10 18 9 13 7 11 2 10 7 9 9 7 10 2z" fill="white"/>'],deepseek:['#4D6BFE','<path d="M3 11c2-4 4-4 6 0s4 4 8-1" fill="none" stroke="white" stroke-width="2.2"/>'],qwen:['#615CED','<circle cx="9" cy="9" r="5" fill="none" stroke="white" stroke-width="2"/><path d="M13 13l4 4" stroke="white" stroke-width="2"/>'],grok:['#16181D','<path d="M5 16L15 4M4 9l4 4" stroke="white" stroke-width="2.4"/>'],codex:['#0F9D76','<path d="M7 7l-4 3 4 3M13 7l4 3-4 3" fill="none" stroke="white" stroke-width="2"/>']};
export const effectiveRoute=(role,project)=>project?.modelRoutes?.[role]||routeFor(role)||S.assignment?.[role];
export const displayRoute=(role,project)=>project?.modelRoutes?.[role]||routeFor(role)||project?.lastModelRoutes?.[role]||S.doc.lastRoleModels?.[role]||S.assignment?.[role];
export function modelGlyph(route,className='model-glyph'){
 if(!route)return null;
 const brand=Object.keys(logos).reverse().find(k=>route.model.toLowerCase().includes(k));const [color,shape]=logos[brand]||['#64748b','<text x="10" y="13" fill="white" font-size="8" text-anchor="middle">AI</text>'];
 const provider=S.modelProviders?.find(p=>p.id===route.provider)?.name||route.provider;
 return h('span.'+className,{tip:route.model+' · '+provider,'aria-label':route.model,html:'<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10" fill="'+color+'"/>'+shape+'</svg>'});
}
export function modelBadge(role,project){return modelGlyph(displayRoute(role,project),'vb-model-badge');}
