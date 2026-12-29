import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { finishCar, reflections } from './lighting.js';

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
  gradient.addColorStop(0,'rgba(0,0,0,.78)');
  gradient.addColorStop(.65,'rgba(0,0,0,.45)');
  gradient.addColorStop(1,'rgba(0,0,0,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0,0,128,128);
  // Soft occlusion concentrated under each tire, baked into the same draw.
  for (const {steering} of wheels) {
    const {x,z} = steering.parent.position;
    ctx.save();
    ctx.translate(64+x*128/2.85,64+z*128/5.7);
    const patch = ctx.createRadialGradient(0,0,1,0,0,10);
    patch.addColorStop(0,'rgba(0,0,0,.83)');
    patch.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle=patch;
    ctx.fillRect(-10,-10,20,20);
    ctx.restore();
  }
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.85,5.7),
    new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(canvas),transparent:true,depthWrite:false}));
  shadow.rotation.x = -Math.PI/2;
  shadow.position.y = .074;
  shadow.name = 'ContactShadow';
  return shadow;
}

// Prepare away from the moving player. GLTFLoader keeps shared materials intact.
export function rigVehicle(model, environment) {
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

  const wheels = [];
  for (const id of ['FL','FR','RL','RR']) {
    const suffix = id[1]+id[0];
    const wheel = model.getObjectByName('Wheel_01_'+suffix);
    const tire = wheel?.children.find(o=>o.material?.name.endsWith('_Tire'));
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
    wheels.push({steering,spin,radius,front:id[0]==='F'});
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
    const part = lamps[m.name] || (m.name==='Window'?'Windows':
      /Interior|SteeringWheel|SeatBelt/.test(mesh.name)?'Interior':null);
    if (part) parts[part].attach(mesh);
    if (lamps[m.name]) {
      const front = part==='Headlights';
      m.emissive.set(front?0xdaf2ff:0xff0601);
      m.emissiveIntensity = front?2:1;
      if (!front) brakes.add(m);
    }
  }
  const finish = finishCar(chassis,environment);
  for (const m of brakes) m.emissiveIntensity = m.name==='brake light' ? .06 : .85;
  const dimensions = size(box);
  const width = size(measure(model.getObjectByName('Carbon1'))).x;
  const bounds = group(chassis,'CollisionBounds');
  bounds.userData.halfWidth = width/2;
  bounds.userData.halfLength = dimensions.z/2;
  return {...finish,chassis,dimensions,wheels,bounds,update(speed, steer, dt, braking) {
    for (const {spin,steering,radius,front} of wheels) {
      spin.rotation.x = (spin.rotation.x-speed*dt/(3.6*radius))%(2*Math.PI);
      if (front) steering.rotation.y = THREE.MathUtils.damp(steering.rotation.y,-steer*.24,9,dt);
    }
    for (const m of brakes) m.emissiveIntensity = braking ? 4.4 : (m.name==='brake light' ? .06 : .85);
  }};
}

export function createPlayerVehicle(fallback, renderer, progress) {
  const root = new THREE.Group();
  root.name = 'PlayerCar';
  fallback.name = 'Fallback';
  fallback.visible = false;
  root.add(fallback);
  let rig;
  const ready = Promise.all([
    new GLTFLoader().loadAsync('/models/cars/bugatti.glb',progress), reflections(renderer)
  ]).then(([{scene},environment])=>{
    rig = rigVehicle(scene,environment);
    try { rig.setPaint(localStorage.getItem('roadfinity-paint')) } catch {}
    root.add(rig.chassis,contactShadow(rig.wheels));
    root.userData.loaded = true;
    return rig;
  }).catch(error=>{
    console.error('Vehicle unavailable',error);
    fallback.visible = true;
  });
  return {root,ready,
    update(...args){rig?.update(...args)},
    reset(){
      for (const wheel of rig?.wheels??[]) wheel.spin.rotation.x = wheel.steering.rotation.y = 0;
      rig?.update(0,0,0,false);
    },
    get bounds(){return rig?.bounds.userData??{halfWidth:.97,halfLength:2.425}}
  };
}
