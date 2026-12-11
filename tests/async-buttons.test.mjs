import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
test('async UI buttons retain their element before native events clear currentTarget',async()=>{
 const target=new EventTarget();let pending;
 target.addEventListener('click',e=>{const button=e.currentTarget;pending=(async()=>{await Promise.resolve();assert.equal(e.currentTarget,null);assert.equal(button,target);})();});
 target.dispatchEvent(new Event('click'));await pending;
 for(const file of ['roundtable.js','views.js','models.js'])assert.doesNotMatch(fs.readFileSync(new URL('../web/public/src/'+file,import.meta.url),'utf8'),/finally\s*\{\s*e\.currentTarget\./,file+' reads currentTarget after await');
});
