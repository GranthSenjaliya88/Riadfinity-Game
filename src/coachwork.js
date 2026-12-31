import * as T from 'three';

// Round the shoulders of the passenger bodies and sweep the rear glass
// forward. Apply the same continuous profile to trim, lights and glazing.
export function contour(geometry,type,length,height){
  if(type>2)return;
  const {position:p,normal:n}=geometry.attributes;
  const lean=[.36,.095,.38][type],drop=[.072,.039,.1][type];
  const normal=new T.Vector3(),matrix=new T.Matrix3();
  const half=length/2;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const rear=Math.max(0,z/half),end=z/half;
    const roof=Math.max(0,(y/height-.57)/.43);
    const taper=.09*roof*roof+.062*end**6;
    const dy=1/(height*.43);
    const bend=.16*x*x*end**5;
    p.setXYZ(i,x*(1-taper),y-drop*roof*rear*rear,z-lean*roof*roof*rear-bend);
    // Inverse-transpose of the local derivative keeps highlights smooth.
    matrix.set(
      1-taper,-x*.18*roof*dy,-x*.372*end**5/half,
      0,1-(roof>0?drop*dy*rear*rear:0),-2*drop*roof*rear/half,
      -.32*x*end**5,-2*lean*roof*dy*rear,1-(rear>0?lean*roof*roof/half:0)-.8*x*x*end**4/half
    ).invert().transpose();
    normal.fromBufferAttribute(n,i).applyMatrix3(matrix).normalize();
    n.setXYZ(i,normal.x,normal.y,normal.z);
  }
}

const panel=new T.PlaneGeometry();
const plates=[
  [0,.774,1.829,.17],[0,.627,2.286,.09],[0,.948,2.417,.10],
  [0,.676,2.728,.06],[0,.695,4.045,0],[-.04,.708,5.29,0],
  [0,.755,2.61,0],[0,.554,2.351,0],[0,.471,2.387,0]
];
const insignia=new T.TorusGeometry(.032,.006,5,18).scale(1.28,.77,1);
const alloy=new T.MeshStandardMaterial({color:0xd9dddd,roughness:.18,metalness:.68});

export function personalize(group,data,id,environment){
  const [x,y,z,tilt]=plates[data.type];
  const canvas=document.createElement('canvas');
  canvas.width=256;canvas.height=72;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#151719';ctx.fillRect(0,0,256,72);
  ctx.fillStyle='#ebeae1';ctx.fillRect(4,4,248,64);
  ctx.fillStyle='#244674';ctx.fillRect(4,4,24,64);
  ctx.fillStyle='#151719';ctx.textAlign='center';ctx.font='bold 46px monospace';
  ctx.fillText('RF '+String(1328+id*317),140,53);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  const plate=new T.Mesh(panel,new T.MeshStandardMaterial({map,roughness:.4}));
  plate.position.set(x,y,z);plate.scale.set(data.type===7?.38:data.type===2?.52:.5,data.type===7?.095:data.type===1?.11:.136,1);plate.rotation.x=-tilt;
  group.add(plate);
  if(data.type<3){
    alloy.envMap=environment;
    const badge=new T.Mesh(insignia,alloy);
    badge.position.set(0,[.957,.907,1.105][data.type],[1.797,2.265,2.392][data.type]);
    badge.rotation.x=-tilt;
    group.add(badge);
  }
}
