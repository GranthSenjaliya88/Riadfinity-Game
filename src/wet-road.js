import * as T from 'three';

// Reflect the visible scene across a plane tangent to the road at the car.
// The wet shader breaks up the projection with the asphalt grain. Low
// quality uses a sky reflection and projected headlights and skips the offscreen pass.
export function createWetRoad(renderer,scene,camera,world,player){
  const target=new T.WebGLRenderTarget(384,216,{depthBuffer:true});
  const mirror=new T.PerspectiveCamera(), projection=new T.Matrix4();
  const normal=new T.Vector3(),point=new T.Vector3(),look=new T.Vector3(),up=new T.Vector3();
  const plane=new T.Plane();
  const uniforms={
    headlightPower:{value:0},laneOffset:{value:0},surfaceWater:{value:0}, reflectedView:{value:target.texture},
    mirrorMatrix:{value:projection}, mirrorMix:{value:0},
    skyTint:{value:scene.fog.color}, roadSnow:{value:0}
  };
  const road=world.chunks[0].road.mesh.material;
  road.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader='varying vec3 roadWorld;\n'+shader.vertexShader.replace('#include <worldpos_vertex>',
      '#include <worldpos_vertex>\nroadWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
    shader.fragmentShader=`
      varying vec3 roadWorld;
      uniform sampler2D reflectedView;
      uniform float surfaceWater,mirrorMix,roadSnow,headlightPower,laneOffset;
      uniform vec3 skyTint;
      uniform mat4 mirrorMatrix;
    `+shader.fragmentShader.replace('#include <opaque_fragment>',`
      float grain=texture2D(map,vMapUv).g;
      float shoulder=smoothstep(.38,.42,abs(vMapUv.x-.5));
      float paint=smoothstep(.18,.64,grain);
      float water=surfaceWater*(1.-paint*.88);
      vec4 reflected=mirrorMatrix*vec4(roadWorld,1.);
      vec2 uv=reflected.xy/max(.001,reflected.w)*.5+.5;
      uv.y+=(grain-.08)*.08;
      float visible=step(.0,uv.x)*step(uv.x,1.)*step(.0,uv.y)*step(uv.y,1.);
      vec3 roadReflection=mix(skyTint*.57,texture2D(reflectedView,clamp(uv,0.,1.)).rgb,mirrorMix*visible);
      float grazing=1.-clamp(abs(normalize(cameraPosition-roadWorld).y),0.,1.);
      float pools=smoothstep(.04,.11,grain+.024*sin(vMapUv.y*19.+vMapUv.x*37.));
      outgoingLight*=1.-water*.38;
      outgoingLight+=water*roadReflection*(.055+.47*pow(grazing,3.))*(.45+.55*pools);
      // Two overlapping beams in road coordinates follow the grade on every quality.
      float forward=1.-roadWorld.z;
      float across=(vMapUv.x-.5)*14.-laneOffset;
      float spread=.52+.126*max(forward,0.);
      float cone=1.-smoothstep(.24,1.,abs(abs(across)-.78)/spread);
      float lengthFade=smoothstep(0.,5.,forward)*(1.-smoothstep(8.,42.,forward));
      float streak=1.-smoothstep(.0,.48,abs(abs(across)-.78));
      outgoingLight+=vec3(1.,.92,.76)*lengthFade*headlightPower*
        (cone*(.065+.67*grain)+water*streak*(.05+.18*pools));
      outgoingLight=mix(outgoingLight,skyTint*.82,roadSnow*(.055+.76*shoulder));
      #include <opaque_fragment>`);
  };
  let frame=0,previousQuality=-1;
  function render(w,quality,open){
    uniforms.headlightPower.value=Math.min(1,world.environment.beams.intensity/110);
    uniforms.laneOffset.value=player.position.x;
    uniforms.surfaceWater.value=w.wet;
    uniforms.roadSnow.value=w.snow*open;
    if(quality===0||w.wet<.1){
      uniforms.mirrorMix.value=0;frame=0;return;
    }
    if(previousQuality!==quality){
      const size=quality===2?640:352;
      target.setSize(size,Math.max(128,Math.round(size/camera.aspect)));
      previousQuality=quality;frame=0;
    }
    uniforms.mirrorMix.value=T.MathUtils.smoothstep(w.wet,.1,.38);
    if(frame++%(quality===2?1:3))return;
    normal.set(0,1,0).applyQuaternion(player.quaternion);
    point.copy(player.position).addScaledVector(normal,.04);
    plane.setFromNormalAndCoplanarPoint(normal,point);
    mirror.position.copy(camera.position).addScaledVector(normal,-2*plane.distanceToPoint(camera.position));
    look.set(0,0,-1).applyQuaternion(camera.quaternion).reflect(normal).add(mirror.position);
    up.set(0,1,0).applyQuaternion(camera.quaternion).reflect(normal);
    mirror.up.copy(up);
    mirror.lookAt(look);
    mirror.projectionMatrix.copy(camera.projectionMatrix);
    mirror.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    mirror.updateMatrixWorld();
    projection.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
    const saved=renderer.getRenderTarget(), shadows=renderer.shadowMap.autoUpdate;
    try{
      road.visible=false;
      renderer.shadowMap.autoUpdate=false;
      renderer.setRenderTarget(target);
      renderer.render(scene,mirror);
    }finally{
      road.visible=true;
      renderer.shadowMap.autoUpdate=shadows;
      renderer.setRenderTarget(saved);
    }
  }
  return {render};
}

