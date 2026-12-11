// SSE parsing shared by the provider transport and browser client; chunks can split UTF-8.
export async function readSSE(body,onEvent){
  const reader=body.getReader(),decoder=new TextDecoder();let pending='';
  try{
    while(true){const {value,done}=await reader.read();pending=(pending+decoder.decode(value,{stream:!done})).replace(/\r\n/g,'\n');if(pending.length>1000000)throw Error('Stream event is too large');let end;
      while((end=pending.indexOf('\n\n'))>=0){const block=pending.slice(0,end);pending=pending.slice(end+2);const lines=block.split('\n'),data=lines.filter(l=>l.startsWith('data:')).map(l=>l.slice(5).trimStart()).join('\n');if(!data)continue;const event=lines.find(l=>l.startsWith('event:'))?.slice(6).trim()||'message';await onEvent(event,data);}
      if(done)break;
    }
  }finally{reader.releaseLock();}
}
export function partialReply(raw){
  const match=/"reply"\s*:\s*"/.exec(raw);if(!match)return '';
  let result='';
  for(let i=match.index+match[0].length;i<raw.length;i++){
    if(raw[i]==='"')break;
    if(raw[i]!=='\\'){result+=raw[i];continue;}
    const length=raw[i+1]==='u'?6:2;if(i+length>raw.length)break;
    try{result+=JSON.parse('"'+raw.slice(i,i+length)+'"');}catch{break;}i+=length-1;
  }
  return result;
}
export function coordinatorStream(run,{signal}={}){
  const ac=new AbortController(),encoder=new TextEncoder();let closed=false;
  const body=new ReadableStream({
    async start(controller){const emit=(event,value)=>{if(!closed)controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(value)}\n\n`));};
      try{emit('step',{text:'Checking relevant board sources'});const result=await run({signal:signal?AbortSignal.any([ac.signal,signal]):ac.signal,onDelta:delta=>emit('delta',{text:delta})});emit('answer',result);}catch(e){if(!ac.signal.aborted)emit('error',{message:e.status?e.message:'The response did not complete. Please retry.'});}finally{if(!closed){closed=true;controller.close();}}
    },cancel(){closed=true;ac.abort();}
  });
  return new Response(body,{headers:{'content-type':'text/event-stream; charset=utf-8','cache-control':'no-cache, no-transform'}});
}
