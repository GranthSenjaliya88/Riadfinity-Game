import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';

// Left/right pairs, in fitted vehicle coordinates. Measurements correspond
// to the lamp pockets in each donor, not a generic fraction of body length.
export const lenses=[
  // rear inner/outer/height, front inner/outer/height, plate height, grille centre
  [.425,.78,.95, .39,.73,.76,.77,.614],
  [.526,.814,.954, .415,.787,.744,.625,.535],
  [.465,.853,1.144, .46,.808,1,.95,.84],
  [.794,.884,1.13, .57,.827,.856,.677,.704],
  [.71,.954,1.01, .58,.877,.674,.69,.95],
  [.93,1.084,1.249, .68,.986,.835,.71,.66],
  [.812,.89,1.087, .58,.856,1.02,.758,.825],
  [.475,.806,.796, .475,.638,.59,.554,.617],
  [.225,.755,.65, .605,.699,.56,.471,.552]
];

export function finish(g,color,roughness,metalness,kind=17){
  const c=new T.Color(color);
  const count=g.attributes.position.count;
  const rgb=new Float32Array(count*3),params=new Float32Array(count*3);
  for(let i=0;i<count;i++){
    c.toArray(rgb,i*3);
    params[i*3]=roughness;params[i*3+1]=metalness;params[i*3+2]=kind;
  }
  g.setAttribute('color',new T.BufferAttribute(rgb,3));
  g.setAttribute('finish',new T.BufferAttribute(params,3));
  if(!g.index)g.setIndex(Array.from({length:count},(_,i)=>i));
  return g;
}

const satin=0x9da4a7,rubber=0x11171e;

// Alternate wheel faces fit the measured tyre width, including the inside
// rear wheels of the heavy vehicles. The same local X axis drives both rigs.
export function alloyFace(hub,type,sport){
  const side=Math.sign(hub.x),r=hub.y*(type===4||type===5?.54:.605);
  const x=side*(hub.width/2+.002);
  const parts=[];
  const disc=(radius,depth,color,metal)=>{
    const g=new T.CircleGeometry(radius,24).rotateY(side*Math.PI/2);
    parts.push(finish(g.translate(x+side*depth,0,0),color,.32,metal));
  };
  disc(r,0,0x282b2e,.34);
  const count=sport?8:type===7?9:6;
  for(let k=0;k<count;k++){
    const angle=2*Math.PI*k/count;
    const spoke=new T.BoxGeometry(.013,r*.83,r*(sport?.115:.19));
    spoke.rotateX(.13*side).translate(x+side*.008,r*.575,0).rotateX(angle);
    parts.push(finish(spoke,sport?0x84898b:0xaeb3b7,.24,.73));
  }
  const lip=new T.TorusGeometry(r,.009,5,24).rotateY(Math.PI/2);
  parts.push(finish(lip.translate(x,0,0),0xcbd1d4,.21,.76));
  disc(r*.28,.016,satin,.64);
  disc(r*.15,.018,0x3a4045,.54);
  return mergeGeometries(parts);
}

// Index the fascia triangles in horizontal bands for cheap repeated
// intersections along the longitudinal axis during model preparation.
function fascia(parts){
  const bands=new Map();
  for(const {geometry,role,pivot} of parts){
    if(pivot||role==='glass')continue;
    const {position:p}=geometry.attributes,index=geometry.index.array;
    for(let i=0;i<index.length;i+=3){
      const a=index[i],b=index[i+1],c=index[i+2];
      const z=p.getZ(a),u=p.getZ(b),v=p.getZ(c);
      if(Math.max(Math.abs(z),Math.abs(u),Math.abs(v))<1.2)continue;
      const x=p.getX(a),y=p.getY(a),s=p.getY(b),t=p.getY(c);
      const dx=p.getX(b)-x,ex=p.getX(c)-x,dy=s-y,ey=t-y;
      const det=dx*ey-ex*dy;
      if(Math.abs(det)<1e-10)continue;
      const tri={x,y,z,dx,dy,ex,ey,det,dz:u-z,ez:v-z};
      for(let band=Math.floor(64*Math.min(y,s,t));band<=64*Math.max(y,s,t);band++){
        if(!bands.has(band))bands.set(band,[]);
        bands.get(band).push(tri);
      }
    }
  }
  return (x,y,dir)=>{
    let depth=-Infinity;
    for(const t of bands.get(Math.floor(64*y))??[]){
      const u=((x-t.x)*t.ey-(y-t.y)*t.ex)/t.det;
      if(u<0||u>1)continue;
      const v=((y-t.y)*t.dx-(x-t.x)*t.dy)/t.det;
      if(v>=0&&u+v<=1)depth=Math.max(depth,dir*(t.z+t.dz*u+t.ez*v));
    }
    return depth*dir;
  };
}
// Conform the light guides, brightwork and registration mounts to the actual
// double-curved fascia. Cast once per template, never during a drive.
export function coachDetails(parts,type,sport){
  const [a,b,height,f,g,h,plate,grille]=lenses[type];
  const y=sport?.891:height;
  const skin=fascia(parts);
  const near=[],common=[],far=[];
  function strip(list,dir,x1,x2,y1,y2,width,color,code,offset=.008,n=5){
    const p=[],uv=[],indices=[];
    for(let i=0;i<=n;i++){
      const t=i/n,x=T.MathUtils.lerp(x1,x2,t),y=T.MathUtils.lerp(y1,y2,t);
      const z=skin(x,y,dir);
      if(!Number.isFinite(z)||dir*z<1.2||i&&Math.abs(z-p.at(-1))>.16)return;
      for(const side of [-1,1]){
        p.push(x,y+side*width*.5,z+dir*offset);uv.push(t,(side+1)*.5);
      }
      const v=2*i;
      if(i)indices.push(v-2,v,v-1,v-1,v,v+1);
    }
    if((x2<x1)!==(dir<0))indices.reverse();
    const shape=new T.BufferGeometry();
    shape.setAttribute('position',new T.Float32BufferAttribute(p,3));
    shape.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    shape.setIndex(indices);
    shape.computeVertexNormals();
    list.push(finish(shape,color,code?.18:.29,code?.18:.55,code||17));
  }
  const vertical=[3,5,6].includes(type);
  const lift=sport?.024:type<3?.018:0;
  for(const side of [-1,1]){
    const x=a*side,z=b*side;
    const inner=f*side,outer=g*side;
    const tail=(list,dy,w,color,code,offset)=>strip(list,1,x,z,y+dy,y+dy+lift,w,color,code,offset);
    const head=(list,dy,w,color,code,offset)=>strip(list,-1,inner,outer,h+dy,h+dy+.014,w,color,code,offset);
    tail(common,0,vertical?.151:.088,0x4d040b,0,.005);
    tail(common,.024,.015,0xff2432,2,.009);
    tail(common,-.009,.012,0xda0416,2,.01);
    strip(common,1,x,(a+(b-a)*.34)*side,y-.033,y-.031,.015,0xc2cbd0,10,.018,2);
    strip(common,1,(a+(b-a)*.65)*side,z,y-.027+lift*.7,y-.027+lift,.023,0x892505,7,.022,2);
    if(vertical)for(let j=1;j<=4;j++)tail(near,-j*.043,.017,0xdd0e14,2,.012);
    head(common,.023,.016,0xe9f4ff,9,.016);
    strip(common,-1,outer,(g-.042)*side,h-.012,h-.02,.027,0xfc7617,7,.018,2);
    if(type!==1){
      head(near,-.017,.041,0x1a2028,0,.01);
      for(const t of [.27,.53]){
        const u=(f+(g-f)*t)*side;
        strip(near,-1,u-.029,u+.029,h-.015,h-.015,.027,0xcbdcea,1,.018,2);
      }
    }
    strip(far,1,x,z,y,y+lift,vertical?.25:.097,0xc3060f,2,.028,2);
    strip(far,-1,inner,outer,h,h+.014,.08,0xc6d1dc,1,.027,2);
    const edge=[.69,.73,.77,.74,.75,.92,.78,.74,.78][type];
    const bottom=[.415,.397,.507,.39,.43,.52,.48,.388,.349][type];
    if(type!==4){
      if(type>2&&type!==8)strip(common,1,(edge-.19)*side,edge*side,bottom,bottom+.018,.025,0x9d0410,3,.017,3);
      if(type!==1&&type!==8&&(side===-1||sport||type===2)){
        const outlet=skin(edge-.08,bottom,1);
        if(outlet>1.2){
          const pipe=new T.CylinderGeometry(.047,.045,.22,16,1,true).rotateX(Math.PI/2);
          const x=(edge-.08)*side;
          near.push(finish(pipe.translate(x,bottom-.127,outlet-.109),satin,.25,.8));
          const hole=new T.CircleGeometry(.044,16);
          near.push(finish(hole.translate(x,bottom-.127,outlet-.009),0x070808,.8,0));
        }
      }
    }
  }
  if(type!==5&&type!==1){
    const width=[.345,.35,.35,.45,.4,0,.465,.405,.553][type];
    for(let i=-3;i<=3;i++)strip(near,-1,-width,width,grille+i*.023,grille+i*.023,.009,i===3?satin:0x343b42,0,.012,12);
  }
  if([0,1,2,6].includes(type)){
    const by=[.939,.897,1.11,0,0,0,1.06][type];
    const bz=skin(0,by,1);
    near.push(finish(new T.TorusGeometry(.034,.005,6,24).scale(1.34,.79,1).translate(0,by,bz+.009),0xd0d7dc,.19,.77));
    strip(near,1,-.029,.03,by-.007,by+.008,.006,satin,0,.012,2);
  }
  const pz=type===4?4.046:skin(0,plate,1)+.012;
  const dimensions=[type===7?.378:.486,type===7?.09:type===1?.104:.124];
  for(const set of [common,far]){
    set.push(finish(new T.PlaneGeometry(...dimensions).translate(0,plate,pz),0xe1ddca,.32,.25,11));
  }
  const accent=[];
  if(type===0||type===2||type===6){
    const top=[1.49,0,1.81,0,0,0,1.82][type];
    for(const z of [-.18,.58]){
      const x=type===0?.52:.61;
      for(const side of [-1,1])accent.push(finish(new RoundedBoxGeometry(.075,.105,.14,1,.025).translate(x*side,top-.005,z),rubber,.54,.1));
      accent.push(finish(new RoundedBoxGeometry(x*2+.14,.044,.068,1,.016).translate(0,top+.056,z),0x34393b,.26,.65));
    }
  }else if(type===1||type===8){
    const x=type===1?.64:.72,py=type===1?(sport?1.055:1.115):.982;
    const pz=type===1?1.987:2.18;
    for(const side of [-1,1])accent.push(finish(new RoundedBoxGeometry(.05,.12,.19,1,.019).translate(x*.77*side,py-.048,pz),rubber,.36,.25));
    accent.push(finish(new RoundedBoxGeometry(2*x,.047,.155,2,.021).translate(0,py+.02,pz),0x292d32,.22,.44));
  }
  if(type===1){
    const z=skin(0,.468,-1)-.009;
    common.push(finish(new T.PlaneGeometry(.49,.112).rotateY(Math.PI).translate(0,.467,z),0xebebe3,.32,.25,11));
  }
  if(type===4){
    // Upright commercial cab. Keep the seat backs below the rear header.
    for(const side of [-1,1]){
      near.push(finish(new RoundedBoxGeometry(.49,.59,.15,2,.055).rotateX(-.12).translate(.46*side,1.8,-1.36),0x21282a,.83,0));
      near.push(finish(new RoundedBoxGeometry(.29,.2,.13,2,.041).translate(.46*side,2.15,-1.32),0x303538,.85,0));
    }
    near.push(finish(new T.CylinderGeometry(.063,.063,.79,18,1,true).translate(.91,1.91,-.96),satin,.32,.7));
  }
  if(type===0||type===2||type===6){
    const y=type===0?.371:type===2?.49:.575;
    strip(near,1,-.53,.53,y,y,.021,satin,0,.011,16);
  }
  if(sport){
    for(const side of [-1,1]){
      const sill=new RoundedBoxGeometry(.068,.084,1.84,1,.023);
      common.push(finish(sill.translate(side*.866,.228,-.09),0x1d2226,.32,.48));
      strip(common,-1,.565*side,.742*side,.473,.514,.112,0x14171a,0,.016,8);
      strip(common,-1,.566*side,.742*side,.462,.502,.012,satin,0,.024,8);
    }
    strip(common,1,-.53,.53,.929,.929,.026,0x361115,0,.012,16);
    strip(common,1,-.53,.53,.929,.929,.009,0xb60c0c,2,.019,16);
  }
  return {near:mergeGeometries(near),common:mergeGeometries(common),far:mergeGeometries(far),
    accent:accent.length?mergeGeometries(accent):null};
}
