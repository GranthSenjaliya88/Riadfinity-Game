import * as T from 'three';
import {sampleRelief} from './relief.js';

// Reflect the visible scene across a plane tangent to the road at the car.
// The wet shader breaks up the projection with the asphalt grain. Low
// quality uses a sky reflection and projected headlights and skips the offscreen pass.
export function createWetRoad(renderer,scene,camera,world,player,options,fleet){
  const target=new T.WebGLRenderTarget(384,216,{depthBuffer:true,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
  const mirror=new T.PerspectiveCamera(), projection=new T.Matrix4();
  const normal=new T.Vector3(),point=new T.Vector3(),look=new T.Vector3(),up=new T.Vector3();
  const plane=new T.Plane();
  const nearby=[];
  const uniforms={
    tails:{value:Array.from({length:4},()=>new T.Vector4())},
    rainTime:{value:0},drops:{value:0},roadOffset:{value:0},headlightPower:{value:0},laneOffset:{value:0},surfaceWater:{value:0}, reflectedView:{value:target.texture},
    mirrorMatrix:{value:projection}, mirrorMix:{value:0},
    skyTint:{value:scene.fog.color}, roadSnow:{value:0}
  };
  const road=world.chunks[0].road.mesh.material;
  road.onBeforeCompile=shader=>{
    sampleRelief(shader);
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader='attribute float opening; varying float rampSide; varying vec3 roadWorld;\n'+shader.vertexShader.replace('#include <worldpos_vertex>',
      '#include <worldpos_vertex>\nrampSide=opening;roadWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
    shader.fragmentShader=`
      varying vec3 roadWorld;
      varying float rampSide;
      uniform sampler2D reflectedView;
      uniform float rainTime,drops,roadOffset;
      uniform float surfaceWater,mirrorMix,roadSnow,headlightPower,laneOffset;
      uniform vec3 skyTint;
      uniform vec4 tails[4];
      uniform mat4 mirrorMatrix;
    `+shader.fragmentShader.replace('#include <map_fragment>',`
      // Reuse the white lane dashes at both openings. Sample the paint
      // per pixel so perspective never pulls a stripe into a triangle.
      vec2 paintUv=vMapUv;
      float edgeX=(paintUv.x-.5)*14.*sign(rampSide);
      if(abs(rampSide)>.5&&edgeX>5.2&&edgeX<5.55)
        paintUv.x-=sign(rampSide)*3.6/14.;
      ${T.ShaderChunk.map_fragment.replaceAll('vMapUv','paintUv')}
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      vec2 meters=vec2((vMapUv.x-.5)*14.,roadOffset-roadWorld.z);
      float basin=.5+.19*sin(meters.x*2.35+meters.y*.78)+.17*sin(meters.y*1.46-meters.x*2.6)
        +.1*sin(meters.x*4.3+meters.y*3.)+.07*cos(meters.y*5.+meters.x*8.);
      float pools=smoothstep(.47,.84,basin+surfaceWater*.27);
      float film=surfaceWater*(.45+.55*pools);
      roughnessFactor=mix(roughnessFactor,.18,film);
    `).replace('#include <opaque_fragment>',`
      float grain=sampledDiffuseColor.g;
      float shoulder=smoothstep(.38,.42,abs(vMapUv.x-.5));
      float paint=smoothstep(.18,.64,grain);
      float water=film*(1.-paint*.88);
      vec3 roadReflection=skyTint*.57;
      float grazing=0.;
      if(surfaceWater>0.){
        if(mirrorMix>0.){
          vec4 reflected=mirrorMatrix*vec4(roadWorld,1.);
          vec2 uv=reflected.xy/max(.001,reflected.w)*.5+.5;
          vec2 cell=fract(meters*2.)-.5;
          float age=fract(rainTime*1.7+dot(floor(meters*2.),vec2(.531,.773)));
          float ripple=sin((length(cell)-age*.47)*62.)*(1.-age)*(1.-smoothstep(.29,.49,length(cell)));
          uv+=normal.xy*.006*(1.-.7*pools)+cell*ripple*drops*.009;
          uv.y+=(grain-.08)*.06;
          float visible=step(.0,uv.x)*step(uv.x,1.)*step(.0,uv.y)*step(uv.y,1.);
          roadReflection=mix(skyTint*.57,textureLod(reflectedView,clamp(uv,0.,1.),roughnessFactor*3.4).rgb,mirrorMix*visible);
        }
        grazing=1.-clamp(abs(normalize(cameraPosition-roadWorld).y),0.,1.);
      }
      // Paired wheel paths polish the aggregate inside each lane.
      float track=abs(abs(mod(meters.x+1.8,3.6)-1.8)-.82-.065*sin(.13*meters.y));
      float worn=(1.-smoothstep(.08,.54,track))*(1.-shoulder)*(1.-paint);
      outgoingLight*=1.-water*.38-worn*(.085+.04*basin);
      // Retroreflective inserts. Filter their edges at oblique viewing angles.
      vec2 edge=vec2(abs(abs(meters.x)-1.8),abs(mod(meters.y+4.,8.)-4.));
      vec2 aa=max(fwidth(meters),vec2(.001));
      vec2 studs=1.-smoothstep(vec2(.062)-aa,vec2(.062)+aa,edge);
      outgoingLight+=vec3(1.,.96,.83)*studs.x*studs.y*(.24+headlightPower*1.85)
        *(1.-smoothstep(.35,1.5,aa.y));
      if(water>.01){
        for(int i=0;i<4;i++){
          vec4 tail=tails[i];
          float behind=roadWorld.z-tail.y;
          float range=smoothstep(-.25,.85,behind)*(1.-smoothstep(1.,8.,behind));
          float dx=abs(abs(meters.x-tail.x)-tail.z);
          float glint=1.-smoothstep(.015,.19+.045*max(behind,0.),dx);
          outgoingLight+=vec3(.82,.026,.009)*tail.w*glint*range*water*(.06+.47*pools+grain)*(.65+.35*basin);
        }
      }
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
  function render(w,quality,open,meters,prepare){
    uniforms.roadOffset.value=meters+3;uniforms.rainTime.value=w.clock;uniforms.drops.value=w.rain*open;
    uniforms.headlightPower.value=Math.min(1,world.environment.beams.intensity/110);
    uniforms.laneOffset.value=player.position.x;
    uniforms.surfaceWater.value=w.wet;
    uniforms.roadSnow.value=w.snow*open;
    const tails=uniforms.tails.value;
    for(const t of tails)t.w=0;
    if(w.wet>.01){
      nearby.length=0;
      const origin=world.route.x(meters);
      let count=0;
      for(const car of fleet){
        if(!car.visible||car.position.z>8||car.position.z< -90)continue;
        nearby.push(car);
      }
      nearby.sort((a,b)=>b.position.z-a.position.z);
      for(const car of nearby){
        const d=car.userData;
        const lane=car.position.x-world.route.x(meters+3-car.position.z)+origin;
        tails[count++].set(lane,car.position.z+d.length*.5,d.tailWidth,d.tail.emissiveIntensity*.21);
        if(count===tails.length)break;
      }
    }
    if(quality===0||w.wet<.1){
      uniforms.mirrorMix.value=0;frame=0;return;
    }
    if(previousQuality!==quality||target.height!==Math.min(900,Math.max(128,Math.round(target.width/camera.aspect)))){
      const size=quality===2?(options.graphics==="Ultra"?704:576):352;
      target.setSize(size,Math.min(900,Math.max(128,Math.round(size/camera.aspect))));
      previousQuality=quality;frame=0;
    }
    uniforms.mirrorMix.value=T.MathUtils.smoothstep(w.wet,.1,.38);
    if(frame++%(quality===2?2:3))return;
    prepare?.();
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
    return true;
  }
  function resetQuality(){
    previousQuality=-1;
    uniforms.mirrorMix.value=0;
    if(!options.tier)target.dispose();
  }
  return {render,resetQuality,dispose:()=>target.dispose()};
}
