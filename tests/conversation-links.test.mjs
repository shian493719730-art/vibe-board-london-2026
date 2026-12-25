import test from 'node:test';
import assert from 'node:assert/strict';
import {conversationLinkKey,nativeConversation,externalConversation,addConversationLink,removeConversationLink,projectConversationLinks,prepareHandoffDraft} from '../web/shared/conversation-links.js';

test('only original allowlisted HTTPS conversation URLs are accepted',()=>{
 assert.equal(externalConversation('https://claude.ai/chat/example123/').url,'https://claude.ai/chat/example123');
 assert.equal(externalConversation('https://chatgpt.com/c/example123').provider,'chatgpt');
 assert.equal(externalConversation('https://gemini.google.com/app/example123').provider,'gemini');
 for(const url of ['javascript:alert(1)','https://chatgpt.com.evil.example/c/example123','https://user@chatgpt.com/c/example123','https://chatgpt.com/c/example123?secret=1','https://claude.ai/chat/example123#private','https://chatgpt.com/','http://chatgpt.com/c/example123'])assert.throws(()=>externalConversation(url));
});
test('reference keys isolate board, account and repository type',()=>{
 const key=(kind,boardId,userId)=>conversationLinkKey({kind,boardId,userId});
 assert.notEqual(key('cloud','board1','user1'),key('cloud','board1','user2'));
 assert.notEqual(key('cloud','board1','user1'),key('cloud','board2','user1'));
 assert.notEqual(key('cloud','board1','user1'),key('local','board1','user1'));
 assert.throws(()=>key('cloud','board1',null));
});
test('project links contain references only; attach is idempotent; unlink is not deletion',()=>{
 const ref=nativeConversation('thread1');
 const links=addConversationLink([],'p1',{...ref,messages:[{text:'SECRET'}]},'title');
 assert.equal(JSON.stringify(links).includes('SECRET'),false);
 assert.equal(addConversationLink(links,'p1',ref),links);
 const other=addConversationLink(links,'p2',ref);
 assert.equal(projectConversationLinks(other,'p1').length,1);
 assert.equal(removeConversationLink(other,links[0].key).length,1);
 assert.equal(other.length,2);
});
test('handoff draft keeps provenance and previous draft without silently truncating',()=>{
 const message={id:'m1',role:'assistant',at:'2026-12-26T00:00:00Z',text:'SELECTED'};
 const draft=prepareHandoffDraft({sourceId:'thread1',sourceTitle:'Original',selectedMessages:[message,message],instruction:'Review',existingDraft:'KEEP'});
 assert.ok(draft.startsWith('KEEP\n\n'));
 assert.equal(draft.match(/SELECTED/g).length,1);
 assert.ok(draft.includes('"id": "m1"')&&draft.includes('"id": "thread1"')&&draft.includes('Review'));
 assert.throws(()=>prepareHandoffDraft({sourceId:'thread1',selectedMessages:[]}));
 assert.throws(()=>prepareHandoffDraft({sourceId:'thread1',selectedMessages:[{...message,text:'x'.repeat(8000)}]}),/8000/);
});
