let cache;
export async function publicAuthSettings(url,publicKey,raw='[]'){
 if(!url||!publicKey)return {known:false,phone:false,providers:[]};if(cache?.url===url&&cache.raw===raw&&cache.until>Date.now())return cache.value;
 let configured=[];try{configured=JSON.parse(raw);}catch{/* invalid configuration is not published */}
 configured=(Array.isArray(configured)?configured:[]).filter(p=>/^custom:[a-zA-Z0-9_-]{1,80}$/.test(p.id)&&typeof p.label==='string').slice(0,3).map(p=>({id:p.id,label:p.label.slice(0,80),enabled:p.enabled===true}));
 let value;try{const r=await fetch(url+'/auth/v1/settings',{headers:{apikey:publicKey},signal:AbortSignal.timeout(5000)});if(!r.ok)throw Error('Settings unavailable');const s=await r.json();value={known:true,phone:s.external?.phone===true,saml:s.saml_enabled===true,providers:configured.map(p=>({...p,enabled:p.enabled===true,configurationListed:true,status:'configured-unverified'}))};}catch{value={known:false,phone:false,providers:configured.map(p=>({...p,enabled:false}))};}cache={url,raw,value,until:Date.now()+60000};return value;
}
