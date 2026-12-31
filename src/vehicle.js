import {loadVehicle} from './vehicle-resource.js';
import {playerCollider} from './footprint.js';
import {read} from './progress.js';
import {selectedPhysics} from './vehicle-profiles.js';
import {buildCockpit} from './gtr-cockpit.js';
import * as THREE from 'three';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { finishCar, reflections } from './lighting.js';

// Fallback dimensions while the selected mesh is loading.
const handling={
  wheelbase:2.556652132534519,frontTrack:1.6465028616772337,rearTrack:1.5757279546431286,
  frontRadius:.32293064161904256,rearRadius:.33735545069927836,halfWidth:.961527695767883,halfLength:2.25
};

function group(parent, name) {
  const node = new THREE.Group();
  node.name = name;
  parent.add(node);
  return node;
}

function contactShadow(wheels) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(64,64,5,64,64,64);
  gradient.addColorStop(0,'rgba(0,0,0,.95)');
  gradient.addColorStop(.65,'rgba(0,0,0,.75)');
  gradient.addColorStop(1,'rgba(0,0,0,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0,0,128,128);
  // Soft occlusion concentrated under each tire, baked into the same draw.
  for (const {steering} of wheels) {
    const {x,z} = steering.parent.position;
    ctx.save();
    ctx.translate(64+x*128/2.85,64+z*128/5.7);
    const patch = ctx.createRadialGradient(0,0,1,0,0,15);
    patch.addColorStop(0,'rgba(0,0,0,.83)');
    patch.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle=patch;
    ctx.fillRect(-16,-16,32,32);
    ctx.restore();
  }
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.85,5.7),
    new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(canvas),transparent:true,depthWrite:false}));
  shadow.rotation.x = -Math.PI/2;
  shadow.position.y = .047;
  shadow.name = 'ContactShadow';
  return shadow;
}

// Prepare away from the moving player. GLTFLoader keeps shared materials intact.
export function rigVehicle(model, environment,car='bugatti') {
  const gtr=car==='gtr';
  const chassis = new THREE.Group();
  chassis.name = 'Chassis';
  model.name = 'Body';
  model.rotation.y = Math.PI;
  chassis.add(model);
  const measure = node => new THREE.Box3().setFromObject(node,true);
  const center = box => box.getCenter(new THREE.Vector3());
  const size = box => box.getSize(new THREE.Vector3());
  model.scale.setScalar(4.5 / size(measure(model)).z);
  chassis.updateMatrixWorld(true);
  const box = measure(model);
  model.position.copy(center(box)).negate();
  model.position.y = .04 - box.min.y;
  chassis.updateMatrixWorld(true);
  const collider=playerCollider(model,car);

  const wheels = [];
  for (const id of ['FL','FR','RL','RR']) {
    const suffix = id[1]+id[0];
    const wheel = model.getObjectByName('Wheel_01_'+suffix);
    let tire;
    wheel?.traverse(o=>{if(o.material?.name.endsWith('_Tire'))tire=o});
    if (!tire) throw new Error('Missing tire '+id);
    const bounds = measure(tire);
    const radius = size(bounds).y/2;
    const mount = group(chassis,'Suspension_'+id);
    mount.position.copy(center(bounds));
    const steering = group(mount,id[0]==='F'?'Steering_'+id:'Axle_'+id);
    const spin = group(steering,'Wheel_'+id);
    spin.attach(wheel);
    steering.attach(model.getObjectByName('Caliper'+suffix));
    mount.position.y = .04+radius;
    wheels.push({mount,steering,spin,radius,front:id[0]==='F'});
  }

  const parts = {};
  for (const name of ['Headlights','Taillights','BrakeLights','Windows','Interior'])
    parts[name] = group(chassis,name);
  const meshes = [];
  model.traverse(o=>{if(o.isMesh) meshes.push(o)});
  const brakes = new Set();
  const lamps = {'Park light':'Headlights',headlight:'Headlights',
    'brake park light':'Taillights','brake light':'BrakeLights'};
  for (const mesh of meshes) {
    const m = mesh.material;
    const part = lamps[m.name] || (m.name==='Window'||(gtr&&m.name==='tint')?'Windows':
      /Interior|SteeringWheel|SeatBelt/.test(mesh.name)?'Interior':null);
    if (part) parts[part].attach(mesh);
    if (lamps[m.name]) {
      const front = part==='Headlights';
      m.emissive.set(front?0xdaf2ff:0xff0601);
      m.emissiveIntensity = front?2:1;
      if (!front) brakes.add(m);
    }
  }
  // Place a fresh pivot on the steering column in measured chassis space.
  const column=group(parts.Interior,'Column');
  column.position.set(-.368,.74,-.595);
  column.rotation.x=-.21;
  const rim=group(column,'Handwheel');
  for(const mesh of meshes)if(mesh.name.startsWith('SteeringWheel_'))rim.attach(mesh);
  // Keep the hubs fixed to the road while the sprung mass pitches and banks.
  const sprung=group(chassis,'SprungBody');
  sprung.position.y=.49;
  for(const node of [model,...Object.values(parts)])sprung.attach(node);
  const indicators=[-1,1].map(side=>{
    const signal=group(sprung,'Signal_'+(side<0?'L':'R'));
    const amber=new THREE.MeshBasicMaterial({color:0xff8108,toneMapped:false});
    const lights=gtr?[[.63,.70,2.12,.11,.15],[.785,.705,-1.82,.1,-.62]]:
      [[.687,.652,2.065,.156,.38],[.746,.597,-1.817,.106,-.36]];
    for(const [x,y,z,length,yaw] of lights){
      const strip=new THREE.Mesh(new THREE.BoxGeometry(length,.019,.023),amber);
      strip.position.set(x*side,y-.49,z);strip.rotation.y=yaw*side;
      signal.add(strip);
    }
    signal.visible=false;
    return {signal,side};
  });
  const [fl,fr,rl,rr]=wheels.map(w=>w.mount.position);
  const geometry={wheelbase:rl.z-fl.z,frontTrack:fr.x-fl.x,rearTrack:rr.x-rl.x,
    frontRadius:wheels[0].radius,rearRadius:wheels[2].radius};
  chassis.traverse(o=>{
    if(!o.isMesh||/Glass|Window|light/i.test(o.material.name))return;
    o.receiveShadow=true;
    o.castShadow=!/Interior|Seat|Steering|Badge/i.test(o.name);
  });
  const finish = finishCar(chassis,environment);
  const instruments=gtr?buildCockpit(parts.Interior,column,rim):null;
  for (const m of brakes) m.emissiveIntensity = m.name==='brake light' ? .06 : .85;
  const dimensions = size(box);
  const bounds = group(chassis,'CollisionBounds');
  Object.assign(bounds.userData,{collider,halfWidth:collider.width/2,halfLength:collider.length/2});
  Object.assign(geometry,bounds.userData);
  return {...finish,chassis,dimensions,wheels,bounds,geometry,update(motion) {
    if(motion?.chassis)chassis.quaternion.copy(motion.chassis);
    else chassis.rotation.y=motion?.yaw??0;
    rim.rotation.z=-(motion?.wheels[0].angle+motion?.wheels[1].angle||0)*(motion?.profile?.steeringRatio??13.5)/2;
    if(instruments&&parts.Interior.visible)instruments(motion);
    for(const {signal,side} of indicators)signal.visible=motion?.signal===side;
    if(motion?.sprung)sprung.quaternion.copy(motion.sprung);
    else sprung.rotation.set(motion?.body.pitch??0,0,motion?.body.roll??0);
    sprung.position.y=.49+(motion?.body.heave??0);
    for (let i=0;i<wheels.length;i++) {
      const {mount,steering,spin,radius}=wheels[i],w=motion?.wheels[i];
      mount.position.y=.04+radius+(w?.road??0);
      steering.rotation.y=-(w?.angle??0);
      spin.rotation.x=(w?.spin??0)%(Math.PI*2);
    }
    for(const m of brakes)m.emissiveIntensity=motion?.braking?6.3:(m.name==='brake light'?.06:.85);
  }};
}

export function createPlayerVehicle(fallback, renderer, progress, car=read().car, physics=selectedPhysics({car})) {
  const root = new THREE.Group();
  root.name = 'PlayerCar';
  root.userData.car=car;
  fallback.name = 'Fallback';
  fallback.visible = false;
  root.add(fallback);
  let rig;
  const ready = Promise.all([
    loadVehicle(new GLTFLoader().setMeshoptDecoder(MeshoptDecoder),progress,car), reflections(renderer)
  ]).then(([{scene},environment])=>{
    rig = rigVehicle(scene,environment,car);
    rig.environment=environment;
    try { rig.setPaint(localStorage.getItem('roadfinity-paint')) } catch {}
    rig.chassis.add(contactShadow(rig.wheels));
    root.add(rig.chassis);
    root.userData.loaded = true;
    return rig;
  }).catch(error=>{
    console.error('Vehicle unavailable',error);
    fallback.visible = true;
  });
  return {root,ready,
    update(motion){rig?.update(motion);root.userData.yaw=motion?.yaw??0;},
    reset(){
      rig?.update();
      root.userData.yaw=0;
    },
    physics,
    get geometry(){return rig?.bounds.userData??handling},
    get bounds(){return rig?.bounds.userData??handling}
  };
}
