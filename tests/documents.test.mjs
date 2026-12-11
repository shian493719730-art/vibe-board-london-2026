import test from 'node:test';import assert from 'node:assert/strict';import JSZip from 'jszip';
import {makeDocx,extractDocument,documentSources,calendarInvite} from '../shared/documents.js';
test('native Word export round trips text and escapes markup',async()=>{
 const data=await makeDocx({title:'团队 & review',text:'First line\n<untrusted> & details'});const zip=await JSZip.loadAsync(data);assert.ok(zip.file('_rels/.rels'));
 const document=await zip.file('word/document.xml').async('string');assert.match(document,/&lt;untrusted&gt;/);
 const raw=await extractDocument({name:'brief.docx',size:data.length,arrayBuffer:async()=>data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength)});assert.match(raw,/团队 & review/);assert.match(raw,/<untrusted> & details/);
});
test('document imports preserve all accepted text and handover calendar is valid UTC',()=>{
 const value='a'.repeat(14000);assert.equal(documentSources('meeting',value).map(s=>s.text).join(''),value);assert.throws(()=>documentSources('large','x'.repeat(56000)));
 const ics=calendarInvite({title:'Handover, team',description:'Line 1\nLine 2',start:'2026-12-11T14:00:00Z'});assert.match(ics,/DTSTART:20261211T140000Z/);assert.match(ics,/DTEND:20261211T143000Z/);assert.match(ics,/SUMMARY:Handover\\, team/);
});
