import JSZip from 'jszip';
const xml=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
export async function makeDocx({title,text}){
 const zip=new JSZip();
 zip.file('[Content_Types].xml','<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
 zip.file('_rels/.rels','<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
 const paragraph=(s,bold=false)=>`<w:p><w:r>${bold?'<w:rPr><w:b/><w:sz w:val="32"/></w:rPr>':''}<w:t xml:space="preserve">${xml(s)}</w:t></w:r></w:p>`;
 zip.file('word/document.xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraph(title||'Vibe Board',true)}${String(text||'').split(/\r?\n/).map(s=>paragraph(s)).join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`);
 return zip.generateAsync({type:'uint8array',compression:'DEFLATE'});
}
export async function extractDocument(file){
 if(file.size>8*1024*1024)throw Error('Choose a document under 8 MB.');
 if(!/\.docx$/i.test(file.name))return file.text();
 const arrayBuffer=await file.arrayBuffer(),zip=await JSZip.loadAsync(arrayBuffer);
 const files=Object.values(zip.files);if(files.length>2000||files.reduce((n,f)=>n+(f._data?.uncompressedSize||0),0)>32*1024*1024)throw Error('Expanded document exceeds 32 MB.');
 const mammoth=await import('mammoth/mammoth.browser.js');
 const result=await (mammoth.default||mammoth).extractRawText({arrayBuffer});return result.value;
}
export function documentSources(name,value){
 if(value.length>55000)throw Error('Choose up to 55,000 characters for this import.');
 const chunks=[];for(let i=0;i<value.length;i+=5500)chunks.push({id:`import:${crypto.randomUUID()}`,kind:'imported_document',title:`${name} · ${chunks.length+1}`,text:value.slice(i,i+5500)});return chunks;
}
export function calendarInvite({title,description,start,durationMinutes=30}){
 const escape=s=>String(s).replace(/\\/g,'\\\\').replace(/\n/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;');
 const date=d=>new Date(d).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z/,'Z');
 if(!Number.isFinite(Date.parse(start)))throw Error('Choose a valid meeting time');
 return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Vibe Board//Handover//EN','BEGIN:VEVENT','UID:'+crypto.randomUUID()+'@vibeboard','DTSTAMP:'+date(Date.now()),'DTSTART:'+date(start),'DTEND:'+date(Date.parse(start)+durationMinutes*60000),'SUMMARY:'+escape(title),'DESCRIPTION:'+escape(description),'END:VEVENT','END:VCALENDAR'].join('\r\n')+'\r\n';
}
