import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {contour} from './coachwork.js';
import {models} from './survival.js';

// Decode the quantized vertex streams once. Fold the GLB hierarchy into
// shared batches, preserving the wheel pivots and textured body surfaces.
export function prepareFleetModel(root,type,near,sport=false){
  root.rotation.y=Math.PI;
  root.updateMatrixWorld(true);
  const bounds=new T.Box3().setFromObject(root,true);
  const center=bounds.getCenter(new T.Vector3()),size=bounds.getSize(new T.Vector3());
  const [,width,length,height]=models[type];
  const scale=new T.Vector3((type===7?width:width+.23)/size.x,(type===4?2.73:height)/size.y,length/size.z);
  const transform=new T.Matrix4().makeScale(...scale.toArray()).multiply(
    new T.Matrix4().makeTranslation(-center.x,-bounds.min.y,-center.z));
  const groups=new Map();
  root.traverse(node=>{
    if(!node.isMesh)return;
    const m=node.material, name=m.name;
    let hub=node;
    while(hub&&!/^wheel_[A-Z]+$/.test(hub.name))hub=hub.parent;
    const paint=/^paint(_body)?(\.001)?$/.test(name);
    const role=paint?'paint':name==='glass'?'glass':/^lens/.test(name)?name:m.map?'mapped':'trim';
    const key=(hub?hub.name:'')+role+(role==='mapped'?name:paint&&m.aoMap?'ao':'');
    if(!groups.has(key)){
      const pivot=hub?hub.getWorldPosition(new T.Vector3()).applyMatrix4(transform):null;
      groups.set(key,{pivot,role,source:m,parts:[]});
    }
    const {pivot,parts}=groups.get(key);
    const matrix=transform.clone().multiply(node.matrixWorld);
    if(pivot)matrix.setPosition(new T.Vector3().setFromMatrixPosition(matrix).sub(pivot));
    const g=new T.BufferGeometry(),src=node.geometry;
    const vertexCount=src.attributes.position.count;
    for(const [attr,count] of [['position',3],['normal',3],['uv',2]]){
      const input=src.attributes[attr],data=new Float32Array(vertexCount*count);
      if(input)for(let i=0;i<vertexCount;i++){
        data[i*count]=input.getX(i);data[i*count+1]=input.getY(i);
        if(count===3)data[i*count+2]=input.getZ(i);
      }
      g.setAttribute(attr,new T.BufferAttribute(data,count));
    }
    g.setIndex(src.index?src.index.clone():Array.from({length:vertexCount},(_,i)=>i));
    g.applyMatrix4(matrix);
    // Nonuniform body fitting must not make a spinning tire elliptical.
    if(hub){
      g.scale(1,1,scale.y/scale.z);
      if(!near)g.translate(pivot.x,pivot.y,pivot.z);
    }else contour(g,type,length,type===4?2.73:height,sport);
    if(matrix.determinant()<0){
      const a=g.index.array;
      for(let i=0;i<a.length;i+=3)[a[i],a[i+2]]=[a[i+2],a[i]];
    }
    if(role==='trim'){
      const rgb=new Float32Array(3*vertexCount),finish=new Float32Array(3*vertexCount);
      const light=/^tire$/.test(name)?5:/^rim_/.test(name)?6:/^lamp_amber/.test(name)?7:
        name==='roof_sign'?4:/^light_rear|^red$/.test(name)?2:
        /^light_front|^projector$|^lamp$/.test(name)?1:
        /^lamp_red|^lens_red/.test(name)?3:
        /interior|leather|seat|fabric|panel_gap|belt|spring|caliper|ceiling|screen/.test(name)?16:0;
      const cabin=/interior|seat|leather|fabric|belt/.test(name);
      for(let i=0;i<vertexCount;i++){
        m.color.toArray(rgb,3*i);
        if(light===5){
          // Cylinder projection in the wheel's rotating coordinate system.
          const {position:p,uv}=g.attributes;
          uv.setXY(i,.5+p.getX(i)*3,Math.atan2(p.getZ(i),p.getY(i))/(2*Math.PI));
          rgb.set([.015,.016,.018],3*i);
        }
        if(light===3)rgb.set([.122,.001,.003],3*i);
        if(cabin)for(let j=0;j<3;j++)rgb[3*i+j]*=.46;
        finish[3*i]=m.roughness;finish[3*i+1]=m.metalness;finish[3*i+2]=light;
      }
      g.setAttribute('color',new T.BufferAttribute(rgb,3));
      g.setAttribute('finish',new T.BufferAttribute(finish,3));
    }
    parts.push(g);
  });
  return [...groups.values()].map(({pivot,role,source,parts})=>({
    pivot:near?pivot:null,role,source,geometry:mergeGeometries(parts)
  }));
}


// Keep only the referenced vertices for each reduction level.
export function compact(geometry,index){
  const g=new T.BufferGeometry();
  const remap=new Uint32Array(geometry.attributes.position.count);
  const order=[];
  for(let i=0;i<index.length;i++){
    const v=index[i];
    if(!remap[v])remap[v]=order.push(v);
    index[i]=remap[v]-1;
  }
  for(const [name,{array,itemSize:n}] of Object.entries(geometry.attributes)){
    const a=new Float32Array(n*order.length);
    for(let i=0;i<order.length;i++)for(let j=0;j<n;j++)a[n*i+j]=array[n*order[i]+j];
    g.setAttribute(name,new T.BufferAttribute(a,n));
  }
  g.setIndex(new T.BufferAttribute(new Uint16Array(index),1));
  return g;
}

export function packGeometry(parts){
  return parts.map(({geometry:g,pivot,role})=>{
    const {position,normal,finish}=g.attributes;
    const index=g.index.array;
    // Interior door skins must never cut through a reduced exterior.
    const exterior=!pivot&&finish?index.filter(v=>finish.getZ(v)!==16):null;
    return {index,exterior,p:position.array,n:normal.array,wheel:!!pivot,role};
  });
}

