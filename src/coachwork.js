import * as T from 'three';

// All dimensions in fitted metres. Work above the wheel openings and keep
// the belt line attached to the glass. Use the same warp for every material.
export function contour(geometry,type,length,height,sport=false){
  const {position:p,normal:n}=geometry.attributes;
  const normal=new T.Vector3(),matrix=new T.Matrix3();
  const half=length/2;
  const belt=[.9,.84,1.06,1.15,1.7,2.45,1.1,.91,.79][type];
  const lean=[.24,.09,.23,.07,.055,.015,.035,.1,.085][type];
  const roofTaper=[.077,.072,.062,.025,.021,.012,.04,.05,.04][type];
  const corners=[.16,.098,.116,.055,0,.019,.048,.065,.061][type];
  const shoulder=[.013,.009,.015,.009,0,.004,.018,.012,.015][type];
  const drop=sport?.138:[.035,.022,.048,.015,0,0,.02,.021,.02][type];
  const stretch=sport?.49:0;
  // Preserve the tow rig and the bus' separate front mirror supports.
  const dy=1/(height-belt);
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const end=z/half,rear=Math.max(0,end),r=Math.max(0,(y-belt)*dy);
    const dr=r>0?dy:0;
    const line=(y-belt+.29)*5;
    const inset=shoulder*Math.exp(-line*line);
    const taper=1-roofTaper*r*r-corners*.42*end**6-inset;
    const dz=corners*end**5;
    const slope=lean*rear-stretch*(1-rear*.33);
    const rake=slope*r*r;
    const low=sport?.112:0;
    const sink=drop*rear*rear+low;
    p.setXYZ(i,x*taper,y-sink*r,z-rake-x*x*dz);
    matrix.set(
      taper,x*(10*line*inset-2*roofTaper*r*dr),-x*corners*2.52*end**5/half,
      0,1-sink*dr,-2*drop*r*rear/half,
      -2*x*dz,-2*r*dr*slope,1-((rear>0?(lean+stretch*.33)*r*r:0)+5*corners*x*x*end**4)/half
    ).invert().transpose();
    normal.fromBufferAttribute(n,i).applyMatrix3(matrix).normalize();
    n.setXYZ(i,normal.x,normal.y,normal.z);
  }
}
