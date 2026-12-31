import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {finish} from './fleet-detail.js';
import {surfaceMaterial} from './fleet-materials.js';

// Reference thresholds at 720p, 55 degrees, looking along a passenger car.
// Use less than the full length broadside so a bus cannot monopolise LOD 0.
const cuts=[53,23,11,5.3];
export function chooseLevel(pixels,current=-1){
  let level=current<0?0:current;
  const slack=current<0?0:.08;
  while(level<4&&pixels<cuts[level]*(1-slack))level++;
  while(level>0&&pixels>cuts[level-1]*(1+slack))level--;
  return level;
}

function wheels(hubs,lod){
  const parts=[],segments=[0,0,20,12,12][lod];
  for(const {x,y:r,z,width} of hubs){
    const side=Math.sign(x),w=width/2;
    const tire=new T.CylinderGeometry(r,r,2*w,segments,1,false).rotateZ(Math.PI/2);
    tire.translate(x,r,z);
    parts.push(finish(tire,0x16171a,.91,0,13));
    const rim=new T.CircleGeometry(r*.626,segments).rotateY(side*Math.PI/2);
    rim.translate(x+side*(w+.003),r,z);
    parts.push(finish(rim,0x979b9e,.38,.48,14));
    if(lod===2){
      const hub=new T.CircleGeometry(r*.244,10).rotateY(side*Math.PI/2);
      hub.translate(x+side*(w+.005),r,z);
      parts.push(finish(hub,0x454549,.4,.5,13));
    }
  }
  return parts;
}

export function distantGeometry(parts,details,hubs,lod){
  const pieces=[];
  for(const {geometry:g,role} of parts){
    if(role==='glass'){
      const {position:p,uv}=g.attributes;
      g.computeBoundingBox();
      const {min,max}=g.boundingBox;
      for(let i=0;i<p.count;i++){
        const u=p.getX(i)/(2*max.x)+.5;
        const v=(p.getY(i)-min.y)/(max.y-min.y);
        uv.setXY(i,(6+500*u)/2048,(5+211*v)/1024);
      }
      finish(g,0xffffff,.17,.2,12);
    }else if(role==='paint')finish(g,0xffffff,.29,.34,8);
    else if(role==='mapped')finish(g,0xffffff,.41,.14,15);
    pieces.push(g);
  }
  const rolling=wheels(hubs,lod);
  pieces.push(details.far,...rolling);
  for(const piece of pieces){
    const mount=new T.BufferAttribute(new Float32Array(3*piece.attributes.position.count),3);
    const index=rolling.indexOf(piece);
    if(index!==-1){
      const h=hubs[Math.floor(index/(lod===2?3:2))];
      for(let j=0;j<mount.count;j++)mount.setXYZ(j,h.x,h.y,h.z);
    }
    piece.setAttribute('hub',mount);
  }
  const g=mergeGeometries(pieces);
  g.computeBoundingSphere();
  return g;
}

// One batch per body and reduction level. Load visible transforms into
// contiguous slots each frame. Only lamp attributes wait for the weather pass.
export function distanceBatches(scene,maps,env){
  const material=surfaceMaterial(maps,env);
  const batches=[];
  const frustum=new T.Frustum(),projection=new T.Matrix4(),sphere=new T.Sphere();
  const relative=new T.Vector3(),axis=new T.Vector3();
  let camera,focal;
  function register(geometry,capacity){
    const mesh=new T.InstancedMesh(geometry,material,capacity);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    const attr=(name,n)=>{
      const a=new T.InstancedBufferAttribute(new Float32Array(capacity*n),n);
      geometry.setAttribute(name,a.setUsage(T.DynamicDrawUsage));
      return a;
    };
    const lamps=attr('lampState',4),tint=attr('paintID',4),fade=attr('fadeValue',1);
    const rotation=attr('wheelPose',4),finish=attr('coatStyle',4),states=[];
    mesh.frustumCulled=false; // per-instance frustum tests in measure()
    mesh.visible=false;mesh.count=0;
    scene.add(mesh);
    batches.push({mesh,tint,lamps,fade,states,rotation,finish});
    return (car,coverage)=>{
      const i=mesh.count++,d=car.userData;
      mesh.setMatrixAt(i,car.matrixWorld);
      d.paintID.toArray(tint.array,4*i);
      d.coatStyle.toArray(finish.array,4*i);
      d.wheelPose.toArray(rotation.array,4*i);
      fade.setX(i,coverage);
      states[i]=d.lampState;
    };
  }
  function begin(view,height){
    camera=view;
    view.updateMatrixWorld();
    focal=height*.5*view.projectionMatrix.elements[5];
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse));
    for(const {mesh} of batches){mesh.count=0;mesh.visible=false}
  }
  function measure(car){
    const d=car.userData;
    if(!camera)return false;
    car.updateWorldMatrix(true,false);
    sphere.center.setFromMatrixPosition(car.matrixWorld);sphere.center.y+=d.height*.5;
    sphere.radius=.55*Math.hypot(d.length,d.height,d.width+.25);
    d.inView=frustum.intersectsSphere(sphere);
    relative.subVectors(sphere.center,camera.position);
    d.distance=relative.length();
    const cos=Math.abs(axis.setFromMatrixColumn(car.matrixWorld,2).dot(relative))/Math.max(.01,d.distance);
    const span=Math.min(3.2,d.width+.34*(1-Math.min(1,cos))*d.length);
    const depth=camera.isOrthographicCamera?1:Math.max(.1,-sphere.center.applyMatrix4(camera.matrixWorldInverse).z);
    d.pixels=focal*span/depth*[.74,1,1.08,1.16][d.meshTier];
    return d.inView;
  }
  function end(){
    for(const {mesh,tint,fade,rotation,finish} of batches)if(mesh.count){
      mesh.visible=true;
      mesh.instanceMatrix.needsUpdate=tint.needsUpdate=fade.needsUpdate=rotation.needsUpdate=finish.needsUpdate=true;
    }
  }
  function light(intensity,rotation,wet){
    material.envMapIntensity=intensity;
    material.envMapRotation.y=rotation;
    material.userData.wetness.value=wet;
    for(const {mesh,lamps,states} of batches)if(mesh.visible){
      for(let i=0;i<mesh.count;i++)states[i].toArray(lamps.array,i*4);
      lamps.needsUpdate=true;
    }
  }
  return {begin,measure,register,end,light,meshes:batches};
}
