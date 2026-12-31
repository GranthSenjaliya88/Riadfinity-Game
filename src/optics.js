import * as T from 'three';
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js';

const vertexShader=`
  varying vec2 st;
  void main(){
    st=uv;
    gl_Position=vec4(position.xy,0.,1.);
  }`;

// Single linear scene buffer with hardware depth, then one display transform.
// Keep the HTML interface outside all optical effects.
export function createOptics(renderer,scene,camera,world,options){
  const advanced=['High','Ultra'].includes(options.graphics);
  const direct=()=>renderer.render(scene,camera);
  if(options.graphics==='Low'||!renderer.extensions.has('EXT_color_buffer_float'))return direct;
  // All tiers depth-test the scene. Only atmospheric passes sample resolved depth.
  const target=new T.WebGLRenderTarget(1,1,{
    samples:Math.min(options.tier===3?4:2,renderer.capabilities.maxSamples),
    type:T.HalfFloatType,resolveDepthBuffer:advanced,
    depthTexture:advanced?new T.DepthTexture(1,1):null
  });
  const glow=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
  const size=new T.Vector2(),sun=new T.Vector3();
  const u={
    glow:{value:glow.texture},picture:{value:target.texture},depthMap:{value:target.depthTexture},
    invSize:{value:new T.Vector2()},clip:{value:new T.Vector2()},
    invProj:{value:camera.projectionMatrixInverse},eye:{value:camera.matrixWorld},
    fogLight:{value:scene.fog.color},sunPoint:{value:sun},lumens:{value:0},
    grade:{value:new T.Vector3()},saturation:{value:1},shutter:{value:0},damp:{value:0},haze:{value:0},head:{value:world.environment.beams.position},
    axis:{value:new T.Vector3()},lamp:{value:new T.Vector3()},lampPower:{value:0}
  };
  const extract=new FullScreenQuad(new T.ShaderMaterial({
    uniforms:{picture:u.picture,invSize:u.invSize},depthWrite:false,depthTest:false,vertexShader,
    fragmentShader:`
      uniform sampler2D picture;
      uniform vec2 invSize;
      varying vec2 st;
      void main(){
        vec3 energy=vec3(0.);
        for(int i=0;i<4;i++){
          vec2 d=vec2(i%2,i/2)*2.-1.;
          vec3 c=texture2D(picture,st+d*invSize).rgb;
          energy+=min(c,vec3(6.))*smoothstep(.85,1.8,max(c.r,max(c.g,c.b)));
        }
        gl_FragColor=vec4(.25*energy,1.);
      }`
  }));
  const pass=new FullScreenQuad(new T.ShaderMaterial({
    uniforms:u,depthWrite:false,depthTest:false,vertexShader,
    defines:{ATMOSPHERE:advanced?1:0,ULTRA:options.graphics==='Ultra'?1:0},
    fragmentShader:`
      uniform sampler2D picture,depthMap,glow;
      uniform mat4 invProj,eye;
      uniform vec2 invSize,clip;
      uniform float saturation;
      uniform vec3 grade;
      uniform vec3 fogLight,sunPoint,head,axis,lamp;
      uniform float lumens,shutter,damp,haze,lampPower;
      varying vec2 st;
      float distanceAt(vec2 p){
        float z=texture2D(depthMap,p).x;
        return clip.x*clip.y/(clip.y-z*(clip.y-clip.x));
      }
      void main(){
        vec3 col=texture2D(picture,st).rgb;
        #if ATMOSPHERE
          float depth=distanceAt(st);
          // Conservative lateral tracking blur, protect the lane corridor and nearby car.
          float edge=smoothstep(.19,.45,abs(st.x-.5));
          if(edge*shutter>.001 && depth>3.){
            vec2 offset=vec2(sign(st.x-.5),-.23)*invSize*shutter*edge*min(1.,16./depth);
            vec3 sum=col;
            for(int i=1;i<=3;i++){
              vec2 d=offset*float(i);
              sum+=texture2D(picture,st+d).rgb+texture2D(picture,st-d).rgb;
            }
            col=sum/7.;
          }
          vec4 v=invProj*vec4(st*2.-1.,1.,1.);
          vec3 ray=mat3(eye)*v.xyz/(-v.z);
          vec3 pos=eye[3].xyz;
          float ground=exp(-max(0.,pos.y+ray.y*depth*.55)*.16);
          float air=(1.-exp(-depth*haze*.005))*ground;
          col=mix(col,fogLight,min(.42,air));
          if(lumens>.005){
            float scatter=0.;
            for(int i=1;i<=8;i++){
              vec2 p=mix(st,sunPoint.xy,.099*float(i));
              scatter+=smoothstep(125.,490.,distanceAt(p));
            }
            col+=vec3(1.,.79,.49)*scatter*lumens*.017*exp(-3.8*distance(st,sunPoint.xy));
          }
          // Integrate forward scattering only along the visible segment of the ray.
          if(damp>.01){
            float stride=min(42.,depth)/10.;
            vec2 light=vec2(0.);
            for(int i=0;i<10;i++){
              vec3 point=pos+ray*(float(i)+.5)*stride;
              vec3 diff=point-head;
              float along=dot(diff,axis);
              float radius=length(diff-along*axis);
              light.x+=smoothstep(.1,4.,along)*(1.-smoothstep(6.,33.,along))*
                  (1.-smoothstep(.12,1.,radius/(.84+.24*max(along,0.))));
              if(lampPower>0.){
                vec3 bulb=point-lamp;
                light.y+=smoothstep(-8.,-3.,bulb.y)*(1.-smoothstep(-1.,.5,bulb.y))*
                    (1.-smoothstep(.1,1.,length(bulb.xz)/(.4+abs(bulb.y)*.52)));
              }
            }
            col+=stride*damp*(light.x*vec3(.004,.0041,.0045)+lampPower*light.y*vec3(.011,.008,.005));
          }
        #endif
        #if ULTRA
          if(depth<65.){
            float occ=0.;
            vec2 delta=vec2(1.,0.);
            for(int i=0;i<10;i++){
              delta=mat2(-.737,.676,-.676,-.737)*delta;
              vec2 shift=delta*invSize*(2.+float(i)*1.5)*clamp(9./depth,.32,2.);
              float dz=depth-distanceAt(st+shift);
              float opposite=depth-distanceAt(st-shift);
              occ+=smoothstep(.012,.15,dz+opposite)*(1.-smoothstep(.15,.83,max(abs(dz),abs(opposite))));
            }
            col*=1.-.028*occ*(1.-smoothstep(30.,65.,depth));
          }
        #endif
        col+=textureLod(glow,st,.65).rgb*.093+textureLod(glow,st,2.1).rgb*.055;
        col*=grade;
        float luma=dot(col,vec3(.2126,.7152,.0722));
        col=mix(vec3(luma),col,saturation);
        col+=vec3(.0016,.0021,.0026)/(1.+luma*14.);
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  function present(w,speed){
    renderer.getDrawingBufferSize(size);
    if(target.width!==size.x||target.height!==size.y)target.setSize(size.x,size.y);
    u.invSize.value.set(1/size.x,1/size.y);
    u.clip.value.set(camera.near,camera.far);
    const {sky,beams,night,tunnel}=world.environment;
    camera.updateMatrixWorld();
    sun.copy(sky.sunDir.value).multiplyScalar(150).add(camera.position).project(camera);
    sun.x=sun.x*.5+.5;sun.y=sun.y*.5+.5;
    u.lumens.value=(1-night)*(1-tunnel)*(1-w.cloud)*(.32+sky.warmth.value);
    const warm=sky.warmth.value*(1-w.cloud*.84);
    u.grade.value.set(1.02+.09*warm-.04*w.storm,1-.024*night,.976-.1*warm+.07*w.snow+.05*w.rain);
    u.saturation.value=.94-.11*w.mist-.09*w.cloud+.055*warm;
    u.shutter.value=options.motionBlur&&!options.reducedMotion?T.MathUtils.smoothstep(speed,75,155)*size.x/545:0;
    u.damp.value=(w.mist+w.rain*.57+w.snow*.42)*(1-tunnel);
    u.haze.value=.13+w.mist*3+w.dust*1.25+w.snow+.22*sky.warmth.value;
    u.axis.value.subVectors(beams.target.position,beams.position).normalize();
    let nearest=43;
    for(const chunk of world.chunks)for(const pos of chunk.bulbs){
      const ahead=-chunk.group.position.z-pos.z;
      if(ahead>=0&&ahead<nearest){
        nearest=ahead;u.lamp.value.copy(pos).add(chunk.group.position);
      }
    }
    u.lampPower.value=night*(1-T.MathUtils.smoothstep(nearest,28,43))*T.MathUtils.smoothstep(nearest,0,5);
    renderer.setRenderTarget(target);
    renderer.render(scene,camera);
    glow.setSize(Math.max(1,size.x>>2),Math.max(1,size.y>>2));
    // Both quads overwrite every pixel with depth tests disabled.
    const clear=renderer.autoClear;
    renderer.autoClear=false;
    try{
      renderer.setRenderTarget(glow);
      extract.render(renderer);
      renderer.setRenderTarget(null);
      pass.render(renderer);
    }finally{renderer.autoClear=clear;}
  }
  present.prepare=objects=>{
    const saved=renderer.getRenderTarget();
    try{
      renderer.setRenderTarget(target);
      return renderer.compileAsync(objects,camera,scene);
    }finally{renderer.setRenderTarget(saved);}
  };
  present.dispose=()=>{
    target.dispose();glow.dispose();
    for(const quad of [extract,pass]){quad.material.dispose();quad.dispose()}
  };
  return present;
}
