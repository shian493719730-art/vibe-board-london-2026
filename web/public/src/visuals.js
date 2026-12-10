import {S,on,ls} from './store.js';
export function installVisuals(){
 const canvas=document.querySelector('.canvas');if(!canvas)return;
 const layer=document.createElement('div');layer.className='vb-flow-layer';layer.setAttribute('aria-hidden','true');canvas.before(layer);
 const waves=document.createElement('div');waves.className='vb-flow-waves';layer.append(waves);
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');let effect=null,ready=false;
 const sync=()=>{const hidden=reduced.matches||document.hidden||S.view!=='board'||S.boardView&&S.boardView!=='canvas'||!ls.get('vibe:motion',true);if(hidden){effect?.destroy();effect=null;return;}if(ready&&!effect){try{effect=window.VANTA.WAVES({el:waves,THREE:window.THREE,mouseControls:false,touchControls:false,gyroControls:false,scale:2,scaleMobile:3,color:0x8678df,shininess:26,waveHeight:7,waveSpeed:.23,zoom:1.05});}catch{effect=null;}}};
 const load=src=>new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=src;s.onload=resolve;s.onerror=reject;document.head.append(s)});
 (async()=>{try{await load('/design-v2/assets/relay-visual/three-r134.min.js');await load('/design-v2/assets/relay-visual/vanta-waves-0.5.24.min.js');ready=true;sync()}catch{}})();
 const button=document.createElement('button');button.type='button';button.className='vb-motion-toggle';button.textContent='◌';button.title='Motion / 动效';button.setAttribute('aria-label','Motion / 动效');button.onclick=()=>{ls.set('vibe:motion',!ls.get('vibe:motion',true));button.setAttribute('aria-pressed',String(ls.get('vibe:motion',true)));sync()};document.querySelector('.canvas-corner')?.append(button);
 on(sync);document.addEventListener('visibilitychange',sync);reduced.addEventListener('change',sync);new MutationObserver(sync).observe(canvas.parentElement,{attributes:true,attributeFilter:['hidden','class']});window.addEventListener('pagehide',()=>effect?.destroy());
}
