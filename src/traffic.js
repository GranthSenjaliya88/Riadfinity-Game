import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {models,hazards,createRun} from './survival.js';
import './survival.css';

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
    mesh.castShadow=mat===solid;mesh.receiveShadow=mat===solid;
    return mesh;
  }
  return {add,box,finish};
}

export function makeTraffic(type,paint){
  const car=new T.Group(),[name,w,l,h]=models[type];
  const body=builder(),head=builder(),rear=builder();
  const {box,add}=body;
  const glass=0x152634,trim=0x22272c,metal=0xa5aeb5;
  const big=type>=4,base=big?1.22:type>=2?1:.83;
  const radius=big?.48:.33;
  // Lower shell with inset bumpers, glazing and body-coloured pillars.
  box(w-.12,base-radius*.65,l-.08,0,(base+radius*.65)/2,0,paint);
  box(w-.06,.14,l,0,radius+.04,0,trim);
  const cabLength=type===4?2.3:type===5?l-.13:type===1?l*.59:l*.79;
  const center=type===4?(-l+cabLength)/2+.04:type===5?0:type===1?.07:l*.085;
  const cw=w-(type<=2?.26:.15);
  const roof=type===4?2.8:h;
  box(cw,roof-base,cabLength,0,(roof+base)/2,center,glass);
  box(cw+.035,.12,cabLength+.04,0,roof-.06,center,paint);
  const panes=type===5?9:2;
  for(let i=0;i<=panes;i++)box(cw+.025,roof-base,.1,0,(roof+base)/2,center+cabLength*(i/panes-.5),paint);
  if(type===3)box(w-.085,h-base,l*.58,0,(h+base)/2,l*.2,paint);
  if(type===4){
    box(w-.05,h-base,l-2.52,0,(h+base)/2,1.2,0xddddda);
    for(const x of [-.98,0,.98])box(.047,h-base,.045,x,(h+base)/2,l/2-.04,metal);
  }
  if(big)box(w-.08,.64,l-.09,0,base+.25,0,paint);
  for(const side of [-1,1]){
    for(const z of big?[-l*.34,l*.22,l*.355]:[-l*.32,l*.32]){
      add(new T.CylinderGeometry(radius,radius,.24,12).rotateZ(Math.PI/2),side*(w/2-.125),radius+.04,z,0x15191c);
      add(new T.CylinderGeometry(radius*.57,radius*.57,.025,10).rotateZ(Math.PI/2),side*(w/2-.012),radius+.04,z,metal);
    }
    box(.14,.12,.24,side*(w/2-.04),base+.1,center-cabLength*.37,trim);
    head.box(w*.21,.15,.08,side*w*.33,base-.14,-l/2,0xffffff);
    rear.box(w*.22,.14,.08,side*w*.33,base-.14,l/2,0xffffff);
    box(.12,.07,.09,side*w*.33,base-.27,l/2,0xff9c25);
  }
  box(.49,.15,.05,0,base-.25,l/2,0xf2ecd2);
  box(w*.48,.22,.07,0,base-.16,-l/2,trim);
  const lamp=new T.MeshStandardMaterial({color:0xfff4db,emissive:0xffecbf});
  const tail=new T.MeshStandardMaterial({color:0xc71614,emissive:0xff1306});
  car.add(body.finish(),head.finish(lamp),rear.finish(tail));
  Object.assign(car.userData,{type,name,width:w,length:l,height:h,lightY:base-.14,lamp,tail});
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
    for(const x of [-1.1,1.1])box(.16,.94,.16,x,.5,0,0xdededa);
    for(let i=0;i<10;i++)box(.3,.4,.13,-1.35+i*.3,.85,0,i%2?0xff6819:0xffffff);
    for(const x of [-1.24,0,1.24]){
      box(.44,.07,.44,x,.08,.78,0x242529);
      add(new T.ConeGeometry(.21,.71,10),x,.47,.78,0xff5606);
      add(new T.CylinderGeometry(.071,.108,.12,10),x,.53,.78,0xffffff);
    }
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
  return group;
}

export function createTraffic(scene,world,vehicle){
  const palette=[0x3b82a1,0xd9dad2,0x963d31,0xb2bfc9,0x42718c,0xe5a445,0x686e79,0x335254,0xd85c28];
  const fleet=palette.map((c,i)=>makeTraffic([0,2,1,3,4,5,1,0,2][i],c));
  const traffic=fleet.slice(),obstacles=hazards.map((_,i)=>obstacle(i));
  scene.add(...fleet,...obstacles);
  let run,oldLane=0;
  function reset(seed,relaxed){
    oldLane=0;
    traffic.length=0;
    for(const obj of [...fleet,...obstacles])obj.visible=false;
    if(!relaxed)traffic.push(...fleet);
    run=relaxed?null:createRun(seed,traffic.map(c=>c.userData));
  }
  function step(dt,s,speed,lane,severity){
    if(!run)return null;
    const result=run.step(dt,s,speed,oldLane,lane,vehicle.bounds,severity);
    oldLane=lane;
    for(const car of traffic){
      const d=car.userData;
      car.visible=d.ahead<450;
      if(car.visible)world.place(car,d.ahead,d.lane);
    }
    const e=result.event;
    obstacles.forEach((o,i)=>{
      o.visible=i===e.type&&!e.hit&&e.ahead<450&&e.ahead> -20;
      if(o.visible)world.place(o,e.ahead,e.lane);
    });
    return result;
  }
  return {traffic,step,reset,get stats(){return run?.stats}};
}
