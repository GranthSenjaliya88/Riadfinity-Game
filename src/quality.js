export const tiers=['Low','Medium','High','Ultra'];
export const graphicsPresets=['Auto',...tiers];
const shadowSizes=[0,1024,1536,2048];
const cache='roadfinity-auto-tier';

export function chooseTier(request,cores,memory,stored){
  if(tiers.includes(request))return request;
  if(tiers.includes(stored))return stored;
  return cores<=4||memory<=3?'Low':cores>=8&&memory>=8?'High':'Medium';
}

export function resolveGraphics(options){
  let cached;
  try{cached=localStorage.getItem(cache)}catch{}
  options.automatic=options.graphics==='Auto';
  options.graphics=chooseTier(options.graphics,navigator.hardwareConcurrency||4,navigator.deviceMemory||6,cached);
  // Mobile hardware reports don't capture thermal or GPU limits. Start conservatively.
  if(options.automatic&&globalThis.matchMedia?.('(pointer: coarse)').matches){
    options.graphics=cached==='Medium'?'Medium':'Low';
  }
  options.tier=tiers.indexOf(options.graphics);
  return options.tier;
}

// Filter stalls and require sustained headroom before increasing resolution.
export function adapt(scale,fps){
  if(fps<29)return Math.max(.62,scale-.13);
  if(fps<43)return Math.max(.62,scale-.06);
  if(fps>56)return Math.min(1,scale+.04);
  return scale;
}

export function performanceBudget(renderer,world,options){
  const {tier}=options;
  const shadow=world.lights.sun.shadow;
  renderer.shadowMap.enabled=tier>0;
  if(!tier&&shadow.map){
    shadow.map.dispose();
    shadow.map=null;
  }
  if(tier)shadow.needsUpdate=true;
  let scale=1,frames=0,elapsed=0,windows=0,slow=0,fast=0;
  function resize(){
    const limit=[.78,1.25,1.5,2][tier];
    const pixels=[750000,1500000,2300000,3700000][tier];
    const host=renderer.domElement?.closest?.('#app > #game');
    const width=host?.clientWidth||innerWidth,height=host?.clientHeight||innerHeight;
    const dpr=Math.min(devicePixelRatio,limit,Math.sqrt(pixels/(width*height)));
    renderer.setPixelRatio(dpr*scale);
    renderer.setSize(width,height);
    const size=shadowSizes[scale<.78&&tier>1?tier-1:tier];
    if(size&&size!==shadow.mapSize.x){
      shadow.mapSize.set(size,size);
      shadow.map?.dispose();
      shadow.map=null;
      shadow.needsUpdate=true;
    }
  }
  resize();
  function sample(seconds){
    // Explicit presets keep the selected resolution and shadow map.
    if(options.automatic===false)return;
    if(seconds>.3||seconds<=0)return;
    elapsed+=seconds;frames++;
    if(elapsed<2.5)return;
    const fps=frames/elapsed;
    elapsed=frames=0;
    windows++;
    slow=fps<31?slow+1:0;
    fast=fps>56&&scale>.97?fast+1:0;
    if(options.automatic&&windows>=3&&(slow>=2||fast>=3)){
      // Change shader families between drives only. Avoid compiling mid-race.
      const max=globalThis.matchMedia?.('(pointer: coarse)').matches?1:3;
      const next=Math.max(0,Math.min(max,tier+(slow>=2?-1:1)));
      try{localStorage.setItem(cache,tiers[next])}catch{}
    }
    const adjusted=adapt(scale,fps);
    if(adjusted!==scale){scale=adjusted;resize()}
  }
  return {resize,sample};
}
