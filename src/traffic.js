import {surface} from './dynamics.js';
import {hull} from './collider.js';
import {loadFleet} from './fleet.js';
import {model} from './assets.js';
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {models,hazards,createRun,fleetTypes} from './survival.js';

const contactPlane=new T.PlaneGeometry().rotateX(-Math.PI/2);
const shadows=new Map();
function groundShadow(type,w,l,hubs){
  if(!shadows.has(type)){
    const tile=document.createElement('canvas');tile.width=128;tile.height=256;
    const ctx=tile.getContext('2d');
    function patch(x,z,rx,rz,power){
      ctx.save();
      ctx.translate(64+x*128/(w*1.55),128+z*256/(l*1.27));ctx.scale(rx,rz);
      const fade=ctx.createRadialGradient(0,0,0,0,0,1);
      fade.addColorStop(0,'rgba(0,0,0,'+power+')');
      fade.addColorStop(.61,'rgba(0,0,0,'+power*.76+')');fade.addColorStop(1,'#0000');
      ctx.fillStyle=fade;ctx.fillRect(-1,-1,2,2);ctx.restore();
    }
    for(const z of [-.21,0,.21])patch(0,l*z,63,83,.72);
    for(const {x,z} of hubs)patch(x,z,16,19,.98);
    shadows.set(type,new T.MeshBasicMaterial({map:new T.CanvasTexture(tile),
      depthWrite:false,transparent:true,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));
  }
  const mesh=new T.Mesh(contactPlane,shadows.get(type));
  mesh.position.y=.009;mesh.scale.set(w*1.55,1,l*1.27);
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
  car.userData.fitShadow=hubs=>{
    const contact=groundShadow(type,w,l,hubs);
    car.add(contact);
    car.userData.shadow=contact;
  };
  Object.assign(car.userData,{type,name,color:paint,finishes:new Set(),width:w,length:l,height:h,lamp,tail});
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
  // A permutation of 100 paint tickets. Separate from all gameplay RNG.
  function color(i,type){
    if(type===7)return [0xefad12,0xffc42c,0xf3b323][i%3];
    const p=(37*i+13)%100;
    const palette=p<25?[0xe3e3df,0xf1f1e9,0xdadad4]:p<43?[0xadb3b9,0xc4c8ca,0xb6bdbe]:
      p<61?[0x575d64,0x71767b,0x494e50]:p<78?[0x171b21,0x252627,0x191c21]:
      p<86?[0x244465,0x234e75,0x1a395e]:p<92?[0x962828,0xb22d31,0x72202b]:
      [0x29564d,0x937245,0x8f6049];
    return palette[(i+type)%3];
  }
  // Relax Mode never spawns traffic. Leave its pool and obstacle geometry unallocated.
  if(!enabled)return {ready:Promise.resolve(),traffic:[],reset(){},draw(){},step(){return null},stats:null};
  const serials=new Uint8Array(models.length);
  const fleet=[...fleetTypes,...fleetTypes.slice(0,26)].map((type,i)=>{
    const car=makeTraffic(type,color(i,type));
    car.userData.sport=type===1&&i%20===9;
    car.userData.style=type*3+7*serials[type]++;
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
  let batches;
  const ready=loadFleet(vehicles,renderer,vehicle,tier,scene).then(result=>{
    batches=result;
    return result;
  });
  function setTier(next){
    for(const car of vehicles)car.userData.meshTier=next;
  }
  scene.add(...fleet,...obstacles);
  let run,oldLane=0;
  function reset(seed,relaxed){
    oldLane=0;
    traffic.length=0;
    for(const obj of [...fleet,...obstacles])obj.visible=false;
    for(const {mesh} of batches?.meshes??[])mesh.visible=false;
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
        d.renderAhead=ahead;
      }
    }
    const e=run.event;
    obstacles.forEach((o,i)=>{
      o.visible=i===e.type&&!e.hit&&e.ahead<visibleRange&&e.ahead> -20;
      if(o.visible)world.place(o,e.at-s,e.lane);
    });
  }
  // Pose placement precedes camera collision checks. Choose detail once
  // the current camera (including F3 overhead) has its final projection.
  function detail(camera,s,alpha,dt){
    if(!batches)return;
    batches.begin(camera,renderer.domElement.height);
    for(const car of traffic)if(car.visible){
      const d=car.userData;
      d.updateModel(d.renderAhead,alpha,s+d.renderAhead,dt);
    }
    if(obstacles[3].visible){
      const d=wreck.userData;
      d.lampState.set(.1,.3,0,0);
      d.updateModel(run.event.at-s,alpha,run.event.at,dt);
    }
    batches.end();
  }
  return {ready,traffic,step,draw,reset,setTier,detail,get stats(){return run?.stats},get event(){return run?.event}};
}
