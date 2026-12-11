const idWeights=[7,9,10,5,8,4,2,1,6,3,7,9,10,5,8,4,2],idChecks='10X98765432';
export function validChineseId(value){if(!/^\d{17}[\dX]$/i.test(value))return false;const date=value.slice(6,14),iso=date.slice(0,4)+'-'+date.slice(4,6)+'-'+date.slice(6);if(Number.isNaN(Date.parse(iso))||new Date(iso).toISOString().slice(0,10)!==iso)return false;return idChecks[[...value.slice(0,17)].reduce((n,d,i)=>n+Number(d)*idWeights[i],0)%11]===value[17].toUpperCase();}
export function validCard(value){const digits=value.replace(/[ -]/g,'');if(!/^\d{13,19}$/.test(digits))return false;let sum=0,twice=false;for(let i=digits.length-1;i>=0;i--){let n=Number(digits[i]);if(twice){n*=2;if(n>9)n-=9;}sum+=n;twice=!twice;}return sum%10===0;}
export function redactMessages(messages){
 const values=new Map(),reverse=new Map();
 const protect=(value,type)=>{if(reverse.has(value))return reverse.get(value);const marker=`⟦VIBE_${type}_${values.size}⟧`;values.set(marker,value);reverse.set(value,marker);return marker;};
 const redact=value=>String(value)
  .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,s=>protect(s,'EMAIL'))
  .replace(/\b\d{17}[\dX]\b/gi,s=>validChineseId(s)?protect(s,'ID'):s)
  .replace(/\b(?:\d[ -]?){12,18}\d\b/g,s=>validCard(s)?protect(s,'CARD'):s)
  .replace(/(?<![\w])(?:\+\d{1,3}[ ()-]*(?:\d[ ()-]*){8,12}\d|1[3-9]\d{9}|0\d[\d ()-]{8,13}\d)(?![\w])/g,s=>{const digits=s.replace(/\D/g,'');return digits.length>=10&&digits.length<=15?protect(s,'PHONE'):s;})
  .replace(/(?:[$£€¥￥][ \t]*\d[\d,]*(?:\.\d{1,2})?|\b\d[\d,]*(?:\.\d{1,2})?[ \t]*(?:USD|GBP|EUR|CNY|RMB|元|万元)\b)/g,s=>protect(s,'AMOUNT'));
 const walk=(v,key='')=>{if(typeof v==='string')return /(?:^id$|Id$|_id$|^citations$|^sources$)/.test(key)&&!v.includes('@')?v:redact(v);if(Array.isArray(v))return v.map(x=>walk(x,key));if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,walk(x,k)]));return v;};
 const output=messages.map(m=>{let value;try{value=JSON.stringify(walk(JSON.parse(m.content)));}catch{value=redact(m.content);}return {...m,content:value};});
 return {messages:output,count:values.size,restore:text=>{let result=String(text);for(const [marker,value] of values)result=result.split(marker).join(value);return result;},auditSummary:{redactedValues:values.size,types:[...new Set([...values.keys()].map(x=>x.split('_')[1]))]}};
}
