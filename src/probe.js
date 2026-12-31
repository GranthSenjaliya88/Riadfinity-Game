import * as T from 'three';

// Keep PMREM for broad reflections. Update one local specular face per frame.
export function localReflections(renderer,scene,player,vehicle,options,traffic){
  if(!['High','Ultra'].includes(options.graphics))return ()=>{};
  const ultra=options.graphics==='Ultra';
  const cube=new T.WebGLCubeRenderTarget(ultra?192:96,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
  const cam=new T.CubeCamera(.16,680,cube);
  cam.coordinateSystem=renderer.coordinateSystem;
  cam.updateCoordinateSystem();
  const weight={value:0};
  const localSky={value:cube.texture};
  const hooks=new Map();
  function attach(m){
    if(hooks.has(m))return;
    // Drop cached programs before changing the set of sampler uniforms.
    // Three keeps the material and its textures available for the next draw.
    m.dispose();
    hooks.set(m,{onBeforeCompile:m.onBeforeCompile,customProgramCacheKey:m.customProgramCacheKey});
    const compile=m.onBeforeCompile,key=m.customProgramCacheKey();
    m.customProgramCacheKey=()=>key+'-local';
    m.onBeforeCompile=(shader,r)=>{
      compile.call(m,shader,r);
      shader.uniforms.localSky=localSky;
      shader.uniforms.probeWeight=weight;
      shader.fragmentShader='uniform samplerCube localSky; uniform float probeWeight;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 sight=normalize(vViewPosition);
        vec3 ray=inverseTransformDirection(reflect(-sight,normal),viewMatrix);
        float edge=pow(1.-clamp(dot(normal,sight),0.,1.),4.);
        vec3 reflectedScene=textureLod(localSky,ray,roughnessFactor*2.5).rgb;
        outgoingLight=outgoingLight*(1.-probeWeight*.26)+reflectedScene*probeWeight*(.095+.41*edge);
        #include <opaque_fragment>`);
    };
    m.needsUpdate=true;
  }
  for(const car of traffic){
    car.userData.reflect=attach;
    for(const m of car.userData.finishes)if(m.userData.localReflection)attach(m);
  }
  vehicle.ready.then(()=>{
    const seen=new Set();
    player.traverse(o=>{
      const m=o.material;
      if(!m||seen.has(m)||!(/Carbon1|Coloured|CarPaint|^Window$|Mirrors/.test(m.name)))return;
      seen.add(m);attach(m);
    });
  });
  let frame=0;
  const render=prepare=>{
    if(!ultra && frame++%2)return;
    prepare?.();
    const face=(ultra?frame++:Math.floor(frame/2))%6;
    const prev=renderer.getRenderTarget(),shadows=renderer.shadowMap.autoUpdate;
    cam.position.copy(player.position);cam.position.y+=1.02;cam.updateMatrixWorld();
    try{
      // Never sample the same cube face while rendering into it.
      localSky.value=null;
      player.visible=false;
      renderer.shadowMap.autoUpdate=false;
      renderer.setRenderTarget(cube,face);
      renderer.render(scene,cam.children[face]);
      if(frame>=6)weight.value=Math.min(.87,weight.value+.14);
    }finally{
      localSky.value=cube.texture;
      player.visible=true;
      renderer.setRenderTarget(prev);renderer.shadowMap.autoUpdate=shadows;
    }
  };
  render.dispose=()=>{
    for(const car of traffic)delete car.userData.reflect;
    for(const [material,original] of hooks){
      material.dispose();
      Object.assign(material,original);
      material.needsUpdate=true;
    }
    hooks.clear();
    cube.dispose();
  };
  return render;
}
