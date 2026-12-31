import {Vector3} from 'three';
import {hull} from './collider.js';

// Upper edge of each model's solid side panels in fitted metres, below
// projecting mirror housings. Preserve the full bonnet and bumper lengths.
const belt={bugatti:.77,gtr:.93,0:.98,1:.87,2:1.1,3:1.1,4:1.56,5:.87,6:1.1,7:.87,8:.74};
const decoration=/light|lamp|mirror|glass|window|interior|badge|shadow|particle|projector|lens|flare|glow/i;

// Retain extrema exactly and omit intermediate vertices within 1 mm of
// the chord. Every chord stays inside the original convex silhouette.
function simplify(shape){
  const v=shape.vertices,keep=new Set([0]);
  for(const axis of ['x','z'])for(const sign of [-1,1]){
    let index=0;
    for(let i=1;i<v.length;i++)if(sign*(v[i][axis]-v[index][axis])>0)index=i;
    keep.add(index);
  }
  function split(i,j){
    const a=v[i],b=v[j%v.length],x=b.x-a.x,z=b.z-a.z;
    let max=.001*Math.hypot(x,z),k=-1;
    for(let n=i+1;n<j;n++){
      const d=Math.abs(x*(v[n].z-a.z)-z*(v[n].x-a.x));
      if(d>max){max=d;k=n}
    }
    if(k!==-1){keep.add(k);split(i,k);split(k,j)}
  }
  let i=0;
  for(const j of [...keep,v.length].sort((a,b)=>a-b)){split(i,j);i=j}
  return hull([...keep].map(i=>v[i]));
}

export function footprint(type){
  const v=new Vector3(),points=[];
  let left=Infinity,right=-Infinity;
  function add(geometry,matrix,offset,name=''){
    if(decoration.test(name))return;
    const {position,finish}=geometry.attributes;
    for(let i=0;i<position.count;i++){
      const code=finish?.getZ(i);
      if(code>0&&code!==5&&code!==6)continue;
      v.fromBufferAttribute(position,i);
      if(matrix)v.applyMatrix4(matrix);
      if(offset)v.add(offset);
      if(v.y<=belt[type]){
        left=Math.min(left,v.x);right=Math.max(right,v.x);
      }
      points.push({x:v.x,z:-v.z});
    }
  }
  function build(){
    return simplify(hull(points.filter(p=>p.x>=left&&p.x<=right)));
  }
  return {add,build};
}
export function playerCollider(model,id){
  const fit=footprint(id);
  model.updateMatrixWorld(true);
  model.traverseVisible(o=>{
    if(o.isMesh)fit.add(o.geometry,o.matrixWorld,null,o.name+' '+o.material.name);
  });
  return fit.build();
}
export function fleetCollider(parts,type){
  const fit=footprint(type);
  for(const {geometry,pivot,role} of parts)fit.add(geometry,null,pivot,role);
  return fit.build();
}
