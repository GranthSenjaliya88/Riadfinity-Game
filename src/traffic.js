import {surface} from './dynamics.js';
import {footprint} from './footprint.js';
import {hull} from './collider.js';
import {loadFleet} from './fleet.js';
import {model,finishVehicle} from './assets.js';
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {models,hazards,createRun,fleetTypes,fallbackTypes} from './survival.js';

const contactPlane=new T.PlaneGeometry().rotateX(-Math.PI/2);
const fallbackShapes=new Map();
let shadowMat;
function contact(w,l){
  if(!shadowMat){
    const tile=document.createElement('canvas');tile.width=tile.height=64;
    const ctx=tile.getContext('2d');
    const fade=ctx.createRadialGradient(32,32,1,32,32,32);
    fade.addColorStop(0,'#000e');fade.addColorStop(.62,'#0009');fade.addColorStop(1,'#0000');
    ctx.fillStyle=fade;ctx.fillRect(0,0,64,64);
    shadowMat=new T.MeshBasicMaterial({map:new T.CanvasTexture(tile),depthWrite:false,transparent:true});
  }
  const mesh=new T.Mesh(contactPlane,shadowMat);
  mesh.position.y=.055;mesh.scale.set(w*1.5,1,l*1.32);
  return mesh;
}
const solid=new T.MeshStandardMaterial({vertexColors:true,roughness:.54,metalness:.16});
function builder(){
  const pieces=[];
  function add(g,x,y,z,color){
    if(g.index)g=g.toNonIndexed();
    g.deleteAttribute('uv');
    g.translate(x,y,z);
    const colors=new T.BufferAttribute(new Float32Array(g.attributes.position.count*3),3);
    const c=new T.Color(color);
    for(let i=0;i<colors.count;i++)colors.setXYZ(i,c.r,c.g,c.b);
    g.setAttribute('color',colors);pieces.push(g);
  }
  const box=(w,h,l,x,y,z,color)=>add(new T.BoxGeometry(w,h,l),x,y,z,color);
  function finish(mat=solid){
    const mesh=new T.Mesh(mergeGeometries(pieces),mat);
    mesh.castShadow=mesh.receiveShadow=true;
    return mesh;
  }
  return {add,box,finish};
}

export function makeTraffic(type,paint){
  const car=new T.Group(),[name,w,l,h]=models[type];
  const lamp={emissiveIntensity:0},tail={emissiveIntensity:.07};
  const body=new T.Mesh(model('vehicle'+fallbackTypes[type]),finishVehicle(paint,lamp,tail));
  const [,baseWidth,baseLength,baseHeight]=models[fallbackTypes[type]];
  body.scale.set(w/baseWidth,h/baseHeight,l/baseLength);
  if(!fallbackShapes.has(type)){
    const fit=footprint(type);
    body.updateMatrix();
    fit.add(body.geometry,body.matrix);
    fallbackShapes.set(type,fit.build());
  }
  car.userData.collider=fallbackShapes.get(type);
  body.castShadow=body.receiveShadow=true;
  car.add(body,contact(w,l));
  Object.assign(car.userData,{type,name,color:paint,finishes:new Set([body.material]),width:w,length:l,height:h,lightY:[.99,.94,1.17,1.13,.66,1.24,1.115,.795,.65][type],lamp,tail});
  car.visible=false;
  return car;
}

function obstacle(type){
  const group=new T.Group(),b=builder(),{box,add}=b;
  if(type===0){
    for(const [x,y,z,r] of [[-.58,.46,0,.84],[.55,.32,.56,.65],[.72,.28,-.85,.59],[-.74,.15,1,.41]]){
      add(new T.DodecahedronGeometry(r).rotateY(x),x,y,z,0x88735e);
    }
  }else if(type===1){
    const mat=new T.MeshStandardMaterial({vertexColors:true});
    for(const x of [-1.15,0,1.15]){
      const cone=new T.Mesh(model('construction-cone'),mat);
      cone.scale.set(.52,.79,.52);cone.position.set(x,.04,.71);
      cone.castShadow=true;group.add(cone);
    }
    const barrier=new T.Mesh(model('construction-barrier'),mat);
    barrier.rotation.y=Math.PI/2;barrier.scale.set(.54,1.19,2.96);
    barrier.position.y=.04;barrier.castShadow=true;group.add(barrier);
    for(let i=0;i<10;i++)box(.3,.24,.075,-1.35+i*.3,.91,.18,i%2?0xff6819:0xffffff);
  }else if(type===2){
    const water=new T.Mesh(new T.CircleGeometry(1,32),new T.MeshPhongMaterial({color:0x457e9a,transparent:true,opacity:.88,shininess:90}));
    water.rotation.x=-Math.PI/2;water.scale.set(1.57,4.5,1);water.position.y=.069;group.add(water);
    for(const z of [-2,0,1.7])box(1.34,.008,.045,z*.17,.078,z,0xc1dce3);
  }else if(type===3){
    const wreck=makeTraffic(1,0xd57738);wreck.visible=true;group.add(wreck);
    const hood=new T.BoxGeometry(1.6,.07,1.23).rotateX(.86);
    add(hood,0,1.29,-1.63,0xd57738);
  }else{
    add(new T.CylinderGeometry(.24,.34,3.12,10).rotateZ(1.57),0,.34,0,0x613e26);
    for(const x of [.5,.95])add(new T.IcosahedronGeometry(.61,1),x,.55,.05,0x40592d);
    add(new T.CylinderGeometry(.27,.27,.06,10).rotateZ(1.57),-1.55,.34,0,0xe4b47f);
  }
  group.add(b.finish());group.visible=false;
  if(type!==3){
    const points=[],v=new T.Vector3();
    group.updateMatrixWorld(true);
    group.traverse(o=>{
      if(!o.isMesh)return;
      const p=o.geometry.attributes.position;
      for(let i=0;i<p.count;i++){
        v.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld);
        points.push({x:v.x,z:-v.z});
      }
    });
    group.userData.collider=hull(points);
  }
  return group;
}

export function createTraffic(scene,world,vehicle,renderer,tier,enabled=true){
  const palette=[0x204967,0x94452b,0x9dabb8,0xf8b318,0x35544e,0xa91f22,
    0xd8d9d6,0x676979,0x42718c,0x626a88,0x136066,0xd5d2c8];
  // Relax Mode never spawns traffic. Leave its pool and obstacle geometry unallocated.
  if(!enabled)return {ready:Promise.resolve(),traffic:[],reset(){},draw(){},step(){return null},stats:null};
  const fleet=[...fleetTypes,...fleetTypes.slice(0,26)].map((type,i)=>{
    const car=makeTraffic(type,palette[i%palette.length]);
    car.userData.oncoming=i>=fleetTypes.length;
    return car;
  });
  vehicle.ready.then(rig=>{
    if(!rig)return;
    const facade=world.environment.materials.tower;
    facade.envMap=rig.environment;facade.needsUpdate=true;
  });
  const traffic=fleet.slice(),obstacles=hazards.map((_,i)=>obstacle(i));
  const wreck=obstacles[3].children.find(child=>child.userData.lamp);
  const vehicles=[...fleet,wreck];
  for(const car of vehicles)car.userData.meshTier=tier;
  const ready=loadFleet(vehicles,renderer,vehicle,tier);
  let detailed=tier>0;
  function setTier(next){
    for(const car of vehicles){
      car.userData.meshTier=next;
      car.userData.updateModel?.(car.userData.ahead??0,0);
    }
    if(next&&!detailed){
      detailed=true;
      return loadFleet(vehicles,renderer,vehicle,next).catch(error=>console.warn('Traffic detail unavailable',error));
    }
  }
  scene.add(...fleet,...obstacles);
  let run,oldLane=0;
  function reset(seed,relaxed){
    oldLane=0;
    traffic.length=0;
    for(const obj of [...fleet,...obstacles])obj.visible=false;
    if(!relaxed)traffic.push(...fleet);
    run=relaxed?null:createRun(seed,traffic.map(c=>c.userData),world.route,
      obstacles.map((o,i)=>i===3?wreck.userData:o.userData));
  }
  function step(dt,s,speed,lane,severity,motion){
    if(!run)return null;
    const result=run.step(dt,s,speed,oldLane,lane,vehicle.bounds,severity,motion);
    oldLane=result.lane;
    return result;
  }
  function draw(s,alpha){
    if(!run)return;
    const visibleRange=Math.min(455,scene.fog.far+12);
    for(const car of traffic){
      const d=car.userData;
      const facing=Math.cos(vehicle.root.userData.yaw??0);
      car.visible=d.active&&d.ahead<(facing<-.6?24:visibleRange)&&d.ahead>(facing>.6?-24:-visibleRange);
      if(car.visible){
        const ahead=T.MathUtils.lerp(d.prevAhead,d.ahead,alpha);
        const x=T.MathUtils.lerp(d.prevLane,d.lane,alpha);
        world.place(car,ahead,x);
        car.rotation.y+=T.MathUtils.lerp(d.prevYaw,d.yaw,alpha);
        car.position.y+=.04+surface(s+ahead,x);
        d.updateModel?.(ahead,alpha,s+ahead);
      }
    }
    const e=run.event;
    obstacles.forEach((o,i)=>{
      o.visible=i===e.type&&!e.hit&&e.ahead<visibleRange&&e.ahead> -20;
      if(o.visible)world.place(o,e.at-s,e.lane);
    });
  }
  return {ready,traffic,step,draw,reset,setTier,get stats(){return run?.stats},get event(){return run?.event}};
}
