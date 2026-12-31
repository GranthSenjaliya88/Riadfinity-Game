import * as T from 'three';
import {polygon,NEAR} from './collider.js';
import {sections} from './barriers.js';
import {STEP,lerp} from './route.js';
import {worldContact} from './impact-history.js';

const green=0x38ff8e,yellow=0xffe143,red=0xff3448,blue=0x419bff;
const metres=n=>Number.isFinite(n)&&n<=16?n.toFixed(3)+' m':'>16 m';
export function collisionDebug(scene,world,vehicle,run,options,initial=false,review){
  const overhead=new T.OrthographicCamera();
  const panel=document.createElement('pre');
  panel.id='collision-debug';
  panel.style.cssText='position:absolute;z-index:22;left:12px;top:24%;padding:10px;color:white;background:#06101ce6;border-left:3px solid #419bff;font:12px/1.5 monospace;pointer-events:none';
  document.querySelector('#app').append(panel);
  let mode=initial?1:0,lines,count,positions,colors;
  const color=new T.Color();
  Object.defineProperty(options,'debugColliders',{get:()=>mode>0||!!review?.armed});
  function setup(){
    const geometry=new T.BufferGeometry();
    positions=new T.BufferAttribute(new Float32Array(3*8192),3);
    colors=new T.BufferAttribute(new Float32Array(3*8192),3);
    geometry.setAttribute('position',positions);
    geometry.setAttribute('color',colors);
    lines=new T.LineSegments(geometry,new T.LineBasicMaterial({
      vertexColors:true,depthTest:false,depthWrite:false,toneMapped:false,fog:false
    }));
    lines.frustumCulled=false;lines.renderOrder=10000;
    scene.add(lines);
  }
  panel.hidden=true;
  addEventListener('keydown',e=>{
    if(e.code!=='F3'||e.ctrlKey||e.metaKey||e.altKey)return;
    e.preventDefault();
    if(!e.repeat)mode=(mode+1)%3;
  });
  function point(x,y,z){
    positions.setXYZ(count,x,y,3-z);
    colors.setXYZ(count++,color.r,color.g,color.b);
  }
  function outline(shape,lane,ahead,y,angle,tint){
    color.set(tint);
    const path=world.route,s=renderS+ahead;
    const points=polygon(shape,{x:lane+path.x(s)-path.x(renderS),z:ahead,h:-angle});
    let prev=points.at(-1);
    for(const p of points){
      point(prev.x,y,prev.z);point(p.x,y,p.z);prev=p;
    }
  }
  let renderS;
  return (motion,render,alpha,camera)=>{
    if(lines)lines.visible=!!mode;
    panel.hidden=!options.debugColliders;
    if(!mode){
      if(review?.armed)panel.textContent='F4 · Recording next contact';
      return null;
    }
    if(!lines)setup();
    count=0;
    renderS=render.s;
    const path=world.route,y0=path.y(renderS),x0=path.x(renderS);
    for(let z=Math.floor((renderS-22)/STEP)*STEP;z<renderS+22;z+=STEP){
      for(const r of sections(path,z)){
        color.set(blue);
        for(const dir of [-1,1]){
          point(r.x0+dir*r.w0-x0,r.y0-y0,z-renderS);
          point(r.x1+dir*r.w1-x0,r.y1-y0,z+STEP-renderS);
        }
      }
    }
    for(const car of run.traffic){
      const d=car.userData;
      if(!car.visible||Math.abs(d.ahead)>25||!d.collider)continue;
      const contact=(d.driver??d).contact;
      outline(d.collider,lerp(d.prevLane,d.lane,alpha),3-car.position.z,car.position.y+.35,
        car.rotation.y,contact?red:d.gap<NEAR?yellow:green);
    }
    const e=run.event;
    if(e?.collider&&!e.hit&&Math.abs(e.at-renderS)<22)
      outline(e.collider,e.lane,e.at-renderS,path.y(e.at)-y0+.3,path.yaw(e.at),green);
    const event=motion.contactEvents.find(e=>e.hard)??motion.contactEvents.find(e=>e.point);
    const y=render.lift+.36;
    outline(vehicle.bounds.collider,render.lane,0,y,render.roadYaw+render.yaw,
      event?red:Math.min(motion.vehicleGap??Infinity,motion.gap)<NEAR?yellow:green);
    for(const hit of motion.contactEvents){
      if(!hit.point)continue;
      const {point:p,normal:n}=worldContact(hit,path,motion.s);
      const x=p.x-x0,z=p.z-renderS;
      const dx=n.x,dz=n.z;
      color.set(red);
      point(x,y,z);point(x+dx*1.5,y,z+dz*1.5);
      for(const side of [-1,1]){
        point(x+dx*1.5,y,z+dz*1.5);
        point(x+dx*1.15+side*dz*.18,y,z+dz*1.15-side*dx*.18);
        point(x-.12,y,z+side*.12);point(x+.12,y,z-side*.12);
      }
    }
    lines.geometry.setDrawRange(0,count);
    positions.needsUpdate=colors.needsUpdate=true;
    panel.textContent=[
      'F3  '+(mode===1?'Colliders → top view':'Top view → off'),
      review?.armed?'F4 · Recording next contact':review?.history.clip?'F4 · Review last impact':'F4 · Arm slow replay',
      'Green clear · Yellow near',
      'Red contact · Blue rail',
      'Vehicle gap  '+metres(motion.vehicleGap),
      'Rail gap     '+metres(motion.gap),
      'Depth        '+((event?.depth??0)*1000).toFixed(2)+' mm',
      'Impact       '+((event?.closing??0)*3.6).toFixed(2)+' km/h',
      event?event.kind+' / '+event.state:motion.contactEvents.at(-1)?.state??'Clear'
    ].join('\n');
    if(mode!==2)return null;
    const size=Math.max(10,8/camera.aspect);
    overhead.left=-size*camera.aspect;overhead.right=-overhead.left;
    overhead.top=size;overhead.bottom=-size;
    overhead.position.set(render.lane,render.lift+28,3);
    overhead.rotation.x=-Math.PI/2;
    overhead.updateProjectionMatrix();
    return overhead;
  };
}
