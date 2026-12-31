// Optional F6 graphics overlay. Count every pass, including shadow, planar
// reflection and postprocessing work, until the frame has been submitted.
function textureEstimate(cars){
  const seen=new Set();
  let bytes=0;
  function count(tex){
    if(!tex?.isTexture||seen.has(tex.source)||tex.isRenderTargetTexture)return;
    seen.add(tex.source);
    if(tex.isCompressedTexture){
      for(const level of tex.mipmaps)bytes+=level.data.byteLength;
    }else if(tex.image?.width){
      bytes+=tex.image.width*tex.image.height*4*(tex.generateMipmaps?4/3:1);
    }
  }
  for(const car of cars){
    count(car.userData.shadow?.material.map);
    for(const m of car.userData.finishes){
      for(const value of Object.values(m))count(value);
    }
  }
  return (bytes/1048576).toFixed(1);
}

export function trafficInspection(renderer,cars,initial){
  const panel=document.createElement('pre');
  panel.id='traffic-inspection';
  panel.style.cssText='position:absolute;z-index:24;right:12px;top:19%;padding:12px 15px;color:#edf5ff;background:#07131def;border-top:2px solid #72d6ed;font:12px/1.45 monospace;pointer-events:none;max-height:68vh;overflow:hidden';
  document.querySelector('#app').append(panel);
  const gl=renderer.getContext();
  let ext,enabled=false,pending=[],open,frames,time,cpu,gpu,started,memory;
  function toggle(on){
    enabled=on;
    panel.hidden=!enabled;
    renderer.info.autoReset=!enabled;
    ext=on?gl.getExtension('EXT_disjoint_timer_query_webgl2'):null;
    for(const query of pending)gl.deleteQuery(query);
    pending=[];
    frames=time=cpu=0;
    memory=gpu=null;
  }
  toggle(initial);
  addEventListener('keydown',e=>{
    if(e.code==='F6'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
      e.preventDefault();
      if(!e.repeat)toggle(!enabled);
    }
  });
  function begin(){
    if(!enabled)return;
    renderer.info.reset();
    started=performance.now();
    if(!ext)return;
    if(gl.getParameter(ext.GPU_DISJOINT_EXT)){
      for(const query of pending)gl.deleteQuery(query);
      pending.length=0;gpu=null;
    }
    while(pending.length&&gl.getQueryParameter(pending[0],gl.QUERY_RESULT_AVAILABLE)){
      const q=pending.shift();
      gpu=gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6;
      gl.deleteQuery(q);
    }
    if(pending.length<4){
      open=gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT,open);
    }
  }
  function end(seconds){
    if(!enabled)return;
    if(open){gl.endQuery(ext.TIME_ELAPSED_EXT);pending.push(open);open=null}
    cpu+=performance.now()-started;
    time+=seconds;frames++;
    if(time<.3)return;
    const active=cars.filter(c=>c.userData.active);
    const visible=active.filter(c=>c.visible&&c.userData.inView).map(c=>c.userData)
      .sort((a,b)=>a.distance-b.distance);
    const levels=[0,0,0,0,0];
    for(const d of visible)levels[d.lod]++;
    const {render,memory:resources}=renderer.info;
    memory??=textureEstimate(cars);
    const count=n=>n.toLocaleString('en-US');
    panel.textContent=[
      'F6   TRAFFIC INSPECTION',
      (frames/time).toFixed(1)+' FPS   CPU '+(cpu/frames).toFixed(2)+' ms   GPU '+(gpu===null?'n/a':gpu.toFixed(2)+' ms'),
      renderer.domElement.width+' × '+renderer.domElement.height+'   '+render.calls+' draws   '+count(render.triangles)+' tris',
      resources.textures+' textures   Fleet ≈ '+memory+' MiB',
      visible.length+' visible / '+active.length+' active   '+count(visible.reduce((n,d)=>n+d.triangles,0))+' tris',
      'LOD 0–4   '+levels.join(' / '),'',
      'NEAREST        LEVEL   RANGE   TRIANGLES',
      ...visible.slice(0,7).map(d=>d.name.padEnd(15)+(d.lod+(d.transition<1?'*':' ')).padEnd(6)
        +d.distance.toFixed(1).padStart(5)+' m '+count(d.triangles).padStart(9))
    ].join('\n');
    frames=time=cpu=0;
  }
  return {begin,end,dispose:()=>toggle(false)};
}
