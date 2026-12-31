// Contact coordinates in the road tangent plane, +x right, +z along the road.
// The normal points from B into A. A static barrier has zero inverse mass.
export function resolveImpact(a,b,n,restitution=.08,friction=.32){
  const arm=(p,x,z)=>p.rz*x-p.rx*z;
  const inverse=(p,x,z)=>p?1/p.mass+arm(p,x,z)**2/p.inertia:0;
  const velocity=(p,x,z)=>p?p.x*x+p.z*z+p.yaw*arm(p,x,z):0;
  function apply(p,x,z){
    if(!p)return;
    p.x+=x/p.mass;p.z+=z/p.mass;p.yaw+=arm(p,x,z)/p.inertia;
  }
  function push(x,z,e,limit){
    const closing=velocity(b,x,z)-velocity(a,x,z);
    const j=(1+e)*closing/(inverse(a,x,z)+inverse(b,x,z));
    const impulse=limit==null?Math.max(0,j):Math.max(-limit,Math.min(limit,j));
    apply(a,impulse*x,impulse*z);apply(b,-impulse*x,-impulse*z);
    return impulse;
  }
  const closing=Math.max(0,velocity(b,n.x,n.z)-velocity(a,n.x,n.z));
  const sliding=Math.abs(velocity(b,-n.z,n.x)-velocity(a,-n.z,n.x));
  const normal=push(n.x,n.z,restitution);
  const tangent=push(-n.z,n.x,0,normal*friction);
  return {normal:n,x:normal*n.x-tangent*n.z,z:normal*n.z+tangent*n.x,magnitude:normal,closing,sliding};
}
