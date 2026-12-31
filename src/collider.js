// Planar chassis coordinates in metres. +z is forward, positive heading turns right.
// Keep the model origin, including asymmetric bumper offsets.
export function hull(points){
  const turn=(a,b,c)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
  function chain(input){
    const out=[];
    for(const p of input){
      while(out.length>1&&turn(out.at(-2),out.at(-1),p)<=0)out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  }
  points.sort((a,b)=>a.x-b.x||a.z-b.z);
  const vertices=chain(points).concat(chain(points.reverse()));
  if(vertices.length<3)throw Error('Empty solid footprint');
  const x=vertices.map(p=>p.x),z=vertices.map(p=>p.z);
  const minX=Math.min(...x),maxX=Math.max(...x),minZ=Math.min(...z),maxZ=Math.max(...z);
  return {vertices,minX,maxX,minZ,maxZ,width:maxX-minX,length:maxZ-minZ,
    radius:Math.max(...vertices.map(p=>Math.hypot(p.x,p.z)))};
}

export function box(w,l){
  return hull([{x:-w,z:-l},{x:w,z:-l},{x:w,z:l},{x:-w,z:l}]);
}
export function shapeOf(d){
  return d.collider??(d.collider=box(d.halfWidth??d.width/2,d.halfLength??d.length/2));
}
export function polygon(shape,p){
  const c=Math.cos(p.h),s=Math.sin(p.h);
  return shape.vertices.map(v=>({x:p.x+c*v.x+s*v.z,z:p.z-s*v.x+c*v.z}));
}
const dot=(p,x,z)=>p.x*x+p.z*z;
const mix=(a,b,t)=>a+(b-a)*t;
const pose=(a,b,t)=>({x:mix(a.x,b.x,t),z:mix(a.z,b.z,t),h:mix(a.h,b.h,t)});

// Positive gap means a separating plane exists. Retain the least translation
// axis for penetrations and the greatest separation for conservative advancement.
function sat(a,b){
  let gap=-Infinity,x=0,z=0;
  for(const poly of [a,b]){
    let prev=poly.at(-1);
    for(const p of poly){
      let u=prev.z-p.z,v=p.x-prev.x;
      prev=p;
      const len=Math.hypot(u,v);
      if(len<1e-10)continue;
      u/=len;v/=len;
      let lo=Infinity,hi=-Infinity,min=Infinity,max=-Infinity;
      for(const q of a){
        const d=dot(q,u,v);lo=Math.min(lo,d);hi=Math.max(hi,d);
      }
      for(const q of b){
        const d=dot(q,u,v);min=Math.min(min,d);max=Math.max(max,d);
      }
      if(lo-max>gap){gap=lo-max;x=u;z=v}
      if(min-hi>gap){gap=min-hi;x=-u;z=-v}
    }
  }
  return {gap,normal:{x,z}};
}

// Euclidean surface distance for near misses, including corner-to-corner passes.
export function distance(a,b){
  let best=Infinity;
  for(const poly of [a,b]){
    let prev=poly.at(-1);
    for(const p of poly){
      const x=p.x-prev.x,z=p.z-prev.z;
      for(const q of poly===a?b:a){
        const dx=q.x-prev.x,dz=q.z-prev.z;
        const t=Math.min(1,Math.max(0,(dx*x+dz*z)/(x*x+z*z)));
        best=Math.min(best,(dx-t*x)**2+(dz-t*z)**2);
      }
      prev=p;
    }
  }
  return Math.sqrt(best);
}

// Midpoint of the overlapping support features. A flat face contact should
// not generate the artificial yaw that picking the first corner would cause.
function manifold(a,b,{x,z}){
  function feature(poly,sign){
    let d=-Infinity,lo=Infinity,hi=-Infinity;
    for(const p of poly)d=Math.max(d,sign*dot(p,x,z));
    for(const p of poly)if(sign*dot(p,x,z)>=d-1e-6){
      const t=dot(p,-z,x);lo=Math.min(lo,t);hi=Math.max(hi,t);
    }
    return {d:sign*d,lo,hi};
  }
  const l=feature(a,-1),r=feature(b,1);
  const t=(Math.max(l.lo,r.lo)+Math.min(l.hi,r.hi))/2,d=(r.d+l.d)/2;
  return {x:x*d-z*t,z:z*d+x*t};
}

export const NEAR=.55;
export const HARD=1.6; // m/s into the contact normal
// Sweep both rotating convex bodies. Each advance is bounded by projected
// translation plus the maximum arc travel of both sets of vertices.
export function sweep(a,p0,p1,b,q0,q1,range=NEAR){
  const vx=p1.x-p0.x-q1.x+q0.x,vz=p1.z-p0.z-q1.z+q0.z;
  const arc=a.radius*Math.abs(p1.h-p0.h)+b.radius*Math.abs(q1.h-q0.h);
  const endA=polygon(a,p1),endB=polygon(b,q1);
  const end=sat(endA,endB);
  let time=0;
  if(end.gap>arc+Math.hypot(vx,vz))
    return {touch:false,gap:end.gap>range?end.gap:distance(endA,endB)};
  for(let i=0;i<128&&time<=1;i++){
    const p=pose(p0,p1,time),q=pose(q0,q1,time);
    const A=polygon(a,p),B=polygon(b,q);
    const {gap,normal:n}=sat(A,B);
    const closing=arc-vx*n.x-vz*n.z;
    if(gap<=0){
      if(time===0&&end.gap>0&&closing<=0)break;
      const point=manifold(A,B,n);
      let lo=Infinity,hi=-Infinity;
      for(const v of endA)lo=Math.min(lo,dot(v,n.x,n.z));
      for(const v of endB)hi=Math.max(hi,dot(v,n.x,n.z));
      return {time,point,normal:n,p,q,depth:Math.max(0,hi-lo),gap:0,touch:true};
    }
    if(closing<=0||gap>closing*(1-time))break;
    // Roundoff can stall at a face. Advance the sample, never the collider.
    time+=Math.max(1e-12,gap/closing);
  }
  if(end.gap<=0)return {time:1,point:manifold(endA,endB,end.normal),normal:end.normal,
    p:p1,q:q1,depth:-end.gap,gap:0,touch:true};
  return {touch:false,gap:end.gap>range?end.gap:distance(endA,endB)};
}

// Transform world positions to the common road tangent plane for both
// the collision test and the impulse. Rendered yaw has the opposite sign.
export function tangent(path,s,yaw=path?.yaw(s)??0){
  const x0=path?.x(s)??0,c=Math.cos(yaw),sn=Math.sin(yaw);
  function local(x,z,h=0){
    return {x:x*c+z*sn,z:z*c-x*sn,h:h+yaw};
  }
  return {c,sn,local,at(at,lane,angle=0){
    return local(lane+(path?.x(at)??0)-x0,at-s,-angle-(path?.yaw(at)??0));
  }};
}
