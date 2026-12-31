import * as T from 'three';
import {random} from './route.js';

const capacity={rain:5400,snow:3300,dust:1300,mist:210};
const density=[.25,.58,1];
export function createParticles(scene,player,traffic,tier=2){
  const rng=random(84964);
  const layers=[];
  for(const [kind,count] of Object.entries(capacity)){
    const isRain=kind==='rain',vertices=isRain?2:1;
    const limit=Math.floor(count*density[Math.min(tier,2)]);
    const positions=new Float32Array(limit*3*vertices);
    for(let i=0;i<limit;i++){
      const offset=i*3*vertices;
      positions.set([rng(),rng(),rng()],offset);
      if(isRain)positions.set(positions.subarray(offset,offset+3),offset+3);
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.BufferAttribute(positions,3));
    const uniforms={
      clock:{value:0},advance:{value:0},wind:{value:0},power:{value:0},
      tint:{value:new T.Color(kind==='dust'?0xffca87:kind==='snow'?0xffffff:0xdceaf7)},
      scale:{value:1},light:{value:1}
    };
    const mat=new T.ShaderMaterial({
      uniforms,transparent:true,depthWrite:false,
      defines:{[kind.toUpperCase()]:1},
      vertexShader:`
        uniform float clock,advance,wind,power,scale;
        varying float alpha;
        void main(){
          vec3 p=position;
          float life=fract(clock*.05+position.y);
          float drift=wind*2.7+sin(clock*.91+p.z*47.)*.53;
          float depth=mod(position.z*76.-advance,76.);
          p.x=p.x*48.-24.;
          p.z=5.-depth;
          #ifdef RAIN
            p.y=mod(p.y*17.-clock*20.,17.);
            float tip=float(gl_VertexID%2);
            float splash=1.-smoothstep(.0,.38,p.y);
            p.y+=tip*mix(.37,.12,splash);
            p.x+=tip*splash*(position.x-.5)*.42;
            p.x+=drift*(.6-p.y*.046);
            p.z-=tip*.14;
            alpha=(.27+.37*splash)*power*(1.-tip*.68);
          #elif defined(SNOW)
            p.y=mod(p.y*13.-clock*(1.2+.74*position.x),13.);
            p.x+=drift*(2.-.19*p.y)+sin(clock*1.4+position.z*62.);
            alpha=power*.82;
          #elif defined(DUST)
            p.x=mod(p.x+clock*7.+drift*1.7,48.)-24.;
            p.y=position.y*8.+.7*sin(clock+p.x*.17);
            alpha=power*.37;
          #else
            p.x=mod(p.x+clock*.92+drift,48.)-24.;
            p.y=position.y*5.;
            alpha=power*.075;
          #endif
          // Keep the passenger compartment and the lens clear.
          alpha*=smoothstep(1.8,3.1,length(p.xz))*smoothstep(.0,.135,p.y);
          vec4 mv=modelViewMatrix*vec4(p,1.);
          alpha*=smoothstep(1.5,4.,-mv.z)*(1.-smoothstep(36.,69.,-mv.z));
          #ifdef MIST
            gl_PointSize=clamp(1950.*scale/max(1.,-mv.z),10.,190.);
          #elif defined(DUST)
            gl_PointSize=clamp(65.*scale/max(1.,-mv.z),1.,18.);
          #else
            gl_PointSize=clamp((22.+position.y*14.)*scale/max(1.,-mv.z),1.,7.);
          #endif
          gl_Position=projectionMatrix*mv;
        }`,
      fragmentShader:`
        varying float alpha;
        uniform vec3 tint;
        uniform float light;
        void main(){
          float a=alpha;
          #ifndef RAIN
            float radius=length(gl_PointCoord-.5);
            a*=1.-smoothstep(.03,.5,radius);
          #endif
          gl_FragColor=vec4(tint*light,a);
          #include <colorspace_fragment>
        }`
    });
    const obj=isRain?new T.LineSegments(g,mat):new T.Points(g,mat);
    obj.frustumCulled=false;obj.renderOrder=5;
    obj.visible=false;player.add(obj);layers.push({kind,obj,uniforms,count,vertices});
  }

  const sprayGeo=new T.BufferGeometry(),cars=[player,...traffic],perCar=72;
  const coords=new T.BufferAttribute(new Float32Array(cars.length*Math.floor(perCar*density[Math.min(tier,2)])*3),3);
  coords.setUsage(T.DynamicDrawUsage);sprayGeo.setAttribute('position',coords);
  const spray=new T.Points(sprayGeo,new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{strength:{value:0}},
    vertexShader:`
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        gl_PointSize=clamp(185./max(1.,-mv.z),2.,46.);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      uniform float strength;
      void main(){
        gl_FragColor=vec4(.78,.85,.91,strength*(1.-smoothstep(.02,.5,length(gl_PointCoord-.5))));
      }`
  }));
  spray.visible=false;spray.frustumCulled=false;scene.add(spray);
  const p=new T.Vector3();
  const boltPoints=new Float32Array(33*3);
  const boltGeometry=new T.BufferGeometry();
  boltGeometry.setAttribute('position',new T.BufferAttribute(boltPoints,3));
  const bolt=new T.Line(boltGeometry,new T.LineBasicMaterial({color:0xe1ecff,transparent:true,depthWrite:false,fog:false}));
  bolt.visible=false;bolt.frustumCulled=false;scene.add(bolt);
  function update(w,distance,speed,open,night,quality){
    for(const {kind,obj,uniforms:u,count,vertices} of layers){
      const power=w[kind]*open;
      obj.visible=power>.005;
      if(!obj.visible)continue;
      obj.geometry.setDrawRange(0,vertices*Math.floor(count*density[quality]));
      u.clock.value=w.clock;
      u.advance.value=distance%76;
      u.wind.value=w.wind*w.gust;
      u.power.value=power*(quality===0?1.4:1);
      u.light.value=1-night*.64+w.flash*.35;
      u.scale.value=Math.min(1.7,innerHeight/720);
    }
    spray.visible=w.wet>.16&&speed>9;
    if(spray.visible){
      let index=0;
      const count=Math.floor(perCar*density[quality]);
      for(const car of cars){
        if(!car.visible||car.position.z<-63||car.position.z>10)continue;
        const pace=(car===player?speed:car.userData.speed)/150;
        for(let i=0;i<count;i++){
          const f=(i*.618034+w.clock*2.6)%1;
          const side=i%2?1:-1;
          p.set(side*(.84+f*(.48+.4*Math.sin(i*17))),.15+f*pace*(.7+.6*Math.sin(i*32)),(car===player?1.9:car.userData.length/2-.25)+f*pace*3.8);
          p.applyQuaternion(car.quaternion).add(car.position);
          coords.setXYZ(index++,p.x,p.y,p.z);
        }
      }
      sprayGeo.setDrawRange(0,index);
      if(index){coords.clearUpdateRanges();coords.addUpdateRange(0,index*3);coords.needsUpdate=true;}
      spray.material.uniforms.strength.value=.044*w.wet*speed/150;
    }
    if(w.strike){
      let x=(rng()-.5)*92;
      for(let i=0;i<=32;i++){
        x+=(rng()-.5)*6;
        bolt.geometry.attributes.position.setXYZ(i,x,76-i*2.5,-113);
      }
      bolt.geometry.attributes.position.needsUpdate=true;
    }
    bolt.visible=w.flash>.15&&open>.5;
    bolt.material.opacity=w.flash*.92;
  }
  function dispose(){
    for(const obj of [...layers.map(layer=>layer.obj),spray,bolt]){
      obj.removeFromParent();
      obj.geometry.dispose();
      obj.material.dispose();
    }
  }
  return {update,dispose};
}
