import {unified} from 'unified';import remarkParse from 'remark-parse';import remarkGfm from 'remark-gfm';import {h} from './ui.js';
const parser=unified().use(remarkParse).use(remarkGfm);
export function safeHref(value){try{const u=new URL(value,location.origin);return ['https:','http:','mailto:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}}
export function markdown(value,{text=s=>document.createTextNode(s),citation}={}){
 const inline=value=>{if(!citation)return text(value);const out=document.createDocumentFragment();let from=0;for(const m of value.matchAll(/\[(\d+)\]/g)){out.append(text(value.slice(from,m.index)),citation(Number(m[1]))||text(m[0]));from=m.index+m[0].length;}out.append(text(value.slice(from)));return out;};
 const render=node=>{const kids=()=>node.children?.map(render)||[];switch(node.type){
 case'root':return h('div.vb2-markdown',{'data-user-content':true},kids());case'text':return inline(node.value);case'paragraph':return h('p',{},kids());case'heading':return h('h'+Math.max(2,Math.min(6,node.depth+1)),{},kids());case'strong':return h('strong',{},kids());case'emphasis':return h('em',{},kids());case'delete':return h('del',{},kids());case'inlineCode':return h('code',{'data-user-content':true},node.value);case'code':return h('pre',{},h('code',{'data-user-content':true},node.value));case'blockquote':return h('blockquote',{},kids());case'break':return h('br');case'thematicBreak':return h('hr');case'list':return h(node.ordered?'ol':'ul',node.ordered?{start:node.start||1}:{},kids());case'listItem':return h('li',{},typeof node.checked==='boolean'?h('input',{type:'checkbox',checked:node.checked,disabled:true}):null,kids());
 case'link':{const href=safeHref(node.url);return href?h('a',{href,target:'_blank',rel:'noopener noreferrer',title:node.title||href},kids()):h('span',{},kids());}
 case'image':{const href=safeHref(node.url);return href?h('a',{href,target:'_blank',rel:'noopener noreferrer'},node.alt||'Image'):text(node.alt||'');}
 case'table':return h('div.vb2-table-wrap',{},h('table',{},node.children.map((row,i)=>h('tr',{},row.children.map(cell=>h(i?'td':'th',{},cell.children.map(render)))))));case'html':return text(node.value);default:return h('span',{},kids());
 }};return render(parser.parse(String(value||'')));
}
