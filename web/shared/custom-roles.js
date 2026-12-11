import {AI_ROLES} from './roles.js';
const customIds=new Set();
export function validateRole(raw){
 if(!raw||!/^custom_[a-z0-9_]{1,48}$/.test(raw.id||''))throw Error('Invalid custom role ID');
 const field=(value,max=1000)=>typeof value==='string'?value.trim().slice(0,max):'';
 const name=field(raw.name,80),duty=field(raw.duty,2000);if(!name||!duty)throw Error('A name and responsibility are required');
 const fields=(raw.fields||[]).slice(0,12).map(x=>({key:field(x.key,50),label:field(x.label,200),type:x.type==='list'?'list':'text'}));
 if(!fields.length||fields.some(x=>!x.label||!/^[a-z][a-z0-9_]*$/.test(x.key))||new Set(fields.map(f=>f.key)).size!==fields.length)throw Error('Use unique lower-case output field names');
 const role={id:raw.id,name,nameEn:field(raw.nameEn,80),duty,stage:['req','exec','accept'].includes(raw.stage)?raw.stage:'accept',icon:['reviewer','analyst','maker','planner','coordinator','archivist'].includes(raw.icon)?raw.icon:'reviewer',kind:field(raw.kind,80)||name,
  does:(raw.does||[duty]).slice(0,8).map(x=>field(x)),doesNot:(raw.doesNot||[]).slice(0,8).map(x=>field(x)),fields,tier:['fast','balanced','strong'].includes(raw.tier)?raw.tier:'balanced',color:/^#[a-f0-9]{6}$/i.test(raw.color||'')?raw.color:'#afe2ff'};
 role.schema=Object.fromEntries(fields.map(f=>[f.key,f.type==='list'?[f.label]:f.label]));return role;
}
export function resolveRole(id,definition){if(Object.hasOwn(AI_ROLES,id)&&!id.startsWith('custom_'))return AI_ROLES[id];const r=validateRole(definition);if(r.id!==id)throw Error('Role definition does not match');return r;}
export function installCustomRoles(definitions=[]){for(const id of customIds)delete AI_ROLES[id];customIds.clear();for(const raw of definitions){try{const r=validateRole(raw);AI_ROLES[r.id]=r;customIds.add(r.id);}catch{/* invalid imported definitions are not executable */}}}
export function validateRoleOutput(role,data){
 const validate=(schema,value,path)=>{
  if(Array.isArray(schema)){if(!Array.isArray(value))throw Error('Expected a list: '+path);for(const row of value)if(schema.length)validate(schema[0],row,path+'[]');}
  else if(schema&&typeof schema==='object'){if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Expected an object: '+path);for(const [key,type] of Object.entries(schema))validate(type,value[key],path+'.'+key);}
  else {if(typeof value!=='string')throw Object.assign(Error('Missing or invalid text field: '+path),{code:'format'});if(!role.id.startsWith('custom_')&&schema.includes('|')&&!schema.split('|').includes(value))throw Object.assign(Error('Invalid enum value: '+path+'; use '+schema),{code:'format'});}
 };
 validate(role.schema,data,role.id);
}
