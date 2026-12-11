export function createCompanionDriver(control){
 let owner=null,busy=false;
 return async function run(session,input){
  const action=input.action,fixture=process.env.RELAY_COMPANION_FIXTURE;
  if(!fixture)throw Error('Companion fixture is not configured');
  if(owner&&owner!==session)throw Error('Another companion owns this browser');
  if(!owner){if(action!=='open')throw Error('Open the test browser first');if(control.status().open)throw Error('An existing browser session is in use');owner=session;}
  if(busy)throw Error('Wait for the current action to finish');
  if(['pause','resume','stop','observe'].includes(action)){
   const result=await control.action({action});if(action==='stop')owner=null;
   return result;
  }
  busy=true;
  try{
   if(action==='open'){const result=await control.action({action:'open',url:fixture});return {...result,...await snapshot()};}
   if(control.phase==='paused')throw Error('Browser is paused');
   const page=control.activePage();if(!page||page.url()!==fixture)throw Error('This session only controls the fictional application test page');
   if(action==='snapshot')return await snapshot();
   let target,confirmation=false;
   if(action==='fill'){
    if(!['Full name','Email','Resume summary'].includes(input.label)||typeof input.text!=='string'||input.text.length>5000)throw Error('Unsupported form field');
    target=page.getByLabel(input.label,{exact:true});
   }else if(action==='clickLabel'){
    if(!['Preview application','Submit simulation'].includes(input.label))throw Error('Unsupported button');
    target=page.getByRole('button',{name:input.label,exact:true});confirmation=input.label==='Submit simulation';
   }else if(action==='click'){
    if(!Number.isFinite(input.x)||!Number.isFinite(input.y)||input.x<0||input.x>1280||input.y<0||input.y>820)throw Error('Coordinates are outside the browser');
    confirmation=await page.evaluate(({x,y})=>!!document.elementFromPoint(x,y)?.closest('[data-confirm]'),{x:input.x,y:input.y});
   }else if(action==='key'){
    if(!['Tab','Shift+Tab','Enter','Escape','Backspace','Delete','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','ControlOrMeta+A'].includes(input.key))throw Error('Unsupported key');
    confirmation=input.key==='Enter';
   }else if(action==='type'){
    if(typeof input.text!=='string'||input.text.length>5000)throw Error('Text is too long');
   }else if(action==='scroll'){
    if(!Number.isFinite(input.dy)||Math.abs(input.dy)>1200)throw Error('Scroll is outside the allowed range');
   }else throw Error('Unsupported computer action');
   if(confirmation&&!input.approved)return {requiresConfirmation:true,proposal:{...input,approved:undefined},...await snapshot()};
   control.record('running','Computer action: '+action, input.label||input.key||'Visible keyboard / mouse action');
   if(action==='fill')await target.fill(input.text);
   if(action==='clickLabel')await target.click();
   if(action==='click')await page.mouse.click(input.x,input.y);
   if(action==='type')await page.keyboard.insertText(input.text);
   if(action==='key')await page.keyboard.press(input.key);
   if(action==='scroll')await page.mouse.wheel(0,input.dy);
   control.record('completed','Computer action finished: '+action,input.label||input.key||'');
   return await snapshot();
  }finally{busy=false;}
  async function snapshot(){
   const page=control.activePage();
   const text=page?await page.locator('body').innerText():'';
   const fields=page?await page.locator('input,textarea').evaluateAll(nodes=>nodes.map(n=>({label:n.getAttribute('aria-label'),value:n.value}))):[];
   return {...await control.action({action:'observe'}),snapshot:{text:text.slice(0,16000),fields}};
  }
 };
}
