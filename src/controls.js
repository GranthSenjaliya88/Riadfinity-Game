import {clamp} from './dynamics.js';

const bindings={ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',
  ArrowUp:'gas',KeyW:'gas',ArrowDown:'brake',KeyS:'brake',Space:'handbrake',KeyH:'horn'};

export function installControls(playing,pause,camera,lights){
  const held=new Set(),touch=new Set(),pointers=new Map();
  let padView=false,padLights=false;
  const clear=()=>{
    for(const button of pointers.values())button.classList.remove('pressed');
    pointers.clear();held.clear();touch.clear();
  };
  window.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey)return;
    if(e.code==='Escape'&&!e.repeat){pause();return;}
    if(!playing())return;
    if(e.code==='KeyC'&&!e.repeat)camera();
    if(e.code==='KeyL'&&!e.repeat)lights();
    if(bindings[e.code]){e.preventDefault();held.add(e.code);}
  });
  window.addEventListener('keyup',e=>held.delete(e.code));
  window.addEventListener('blur',()=>{clear();if(playing())pause();});
  window.screen?.orientation?.addEventListener('change',clear);
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing())pause();});
  for(const button of document.querySelectorAll('[data-key]')){
    const key=button.dataset.key;
    button.addEventListener('pointerdown',e=>{
      if(!playing())return;
      e.preventDefault();
      button.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId,button);
      touch.add(key);
      button.classList.add('pressed');
    });
    function release(e){
      if(!pointers.delete(e.pointerId))return;
      for(const other of pointers.values())if(other===button)return;
      touch.delete(key);
      button.classList.remove('pressed');
    }
    for(const name of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(name,release);
  }
  const pressed=key=>{
    for(const code of held)if(bindings[code]===key)return 1;
    return Number(touch.has(key));
  };
  function read(){
    const pad=navigator.getGamepads?.().find(p=>p?.mapping==='standard');
    const axis=pad?.axes[0]??0;
    const trigger=i=>pad?.buttons[i]?.value??0;
    const view=trigger(3)>.5,headlights=trigger(4)>.5;
    if(view&&!padView)camera();
    if(headlights&&!padLights)lights();
    padView=view;padLights=headlights;
    return {
      steer:pressed('right')-pressed('left')||Math.sign(axis)*clamp((Math.abs(axis)-.1)/.9,0,1),
      gas:Math.max(pressed('gas'),trigger(7)),brake:Math.max(pressed('brake'),trigger(6)),
      handbrake:pressed('handbrake')||trigger(0)>.5,horn:pressed('horn')||trigger(1)>.5
    };
  }
  return {clear,read};
}
