import {createCompanionDriver} from './companion-driver.mjs';
export function standaloneBrowser(){
 let browser,page,phase='idle',frameId=0,events=[];
 const control={get phase(){return phase;},activePage:()=>page,status:()=>({open:!!page,phase,url:page?.url()||'',title:'Vibe Board test browser',events}),record(kind,label,detail){events.push({kind,label,detail,time:Date.now()});events=events.slice(-200);},async action({action,url}){
  if(action==='open'){
   if(!browser){const {chromium}=await import('playwright');browser=await chromium.launch({channel:'chrome',headless:false});const context=await browser.newContext({viewport:{width:1280,height:820}});page=await context.newPage();}
   await page.goto(url,{waitUntil:'domcontentloaded'});phase='completed';
  }
  if(action==='pause')phase='paused';if(action==='resume')phase='completed';
  if(action==='stop'){await browser?.close();browser=null;page=null;phase='stopped';}
  const frame=page?{id:++frameId,time:Date.now(),src:'data:image/jpeg;base64,'+(await page.screenshot({type:'jpeg',quality:65,scale:'css'})).toString('base64'),url:page.url(),title:await page.title()}:null;
  return {...control.status(),frame};
 }};
 return createCompanionDriver(control);
}
