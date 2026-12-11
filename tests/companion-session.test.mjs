import test from 'node:test';import assert from 'node:assert/strict';import {canUseCompanion} from '../web/shared/companion-session.js';
test('browser relay is isolated by account, board, expiry, revocation and popup lifetime',()=>{
 const s={paired:true,user:'owner',board:'a',expiresAt:200,popup:{closed:false}};
 assert.equal(canUseCompanion(s,'owner','a',100),true);
 for(const [user,board,now]of [['other','a',100],['owner','other',100],['owner','a',200],[undefined,'a',100]])assert.equal(canUseCompanion(s,user,board,now),false);
 assert.equal(canUseCompanion({...s,paired:false},'owner','a',100),false);assert.equal(canUseCompanion({...s,popup:{closed:true}},'owner','a',100),false);
});
