import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';

// Original coachwork fitted to the wheel sets in the CC0 kit.
// Dimensions and axle positions are in metres, nose along -Z.
export function coachwork(type,w,l,h,r,axles,emit){
  const suv=type===2,van=type===3,bus=type===5;
  const belt=[.87,.89,1.04,1.28,1,1.43][type];
  const half=w/2,tail=l/2;
  const lower=bus?.2:.15;
  const [windshield,back,roofFront,roofBack]=[
    [-.29,.45,-.088,.344],[-.287,.36,-.089,.173],
    [-.305,.476,-.128,.403],[-.359,.492,-.207,.474],
    [],[-.492,.49,-.46,.48]
  ][type].map(t=>t*l);
  const paint=[0xffffff,1],rubber=[0x181a1e],chrome=[0x92999d,5],glass=[0x192c3b,2],red=[0xc8080e,4];
  const led=[0xf4eee1,3];
  function trim(x,y,z,a,b,c,mat,round=0,turn=0){
    const g=round?new RoundedBoxGeometry(a,b,c,1,round):new T.BoxGeometry(a,b,c);
    emit(g.rotateY(turn).translate(x,y,z),mat);
  }
  // Sweep rounded horizontal profiles, tucking the panels inward at each tire.
  function ring(y,x,front,rear,corner,arch=false){
    const points=[];
    function add(a,b){
      const distance=Math.min(...axles.map(z=>Math.abs(z-b)));
      if(arch&&Math.hypot(distance,Math.max(y-r,0))<r+.026)a*=.69;
      points.push([a,y,b]);
    }
    for(let k=0;k<4;k++){
      const dx=k===0||k===3?1:-1,dz=k<2?1:-1;
      for(let j=0;j<=5;j++){
        const angle=Math.PI/2*(k+j/5);
        add(dx*(x-corner)+corner*Math.cos(angle),(dz>0?rear:front)-dz*corner+corner*Math.sin(angle));
      }
      if(k%2===0)add(0,k===0?rear:front);
      else for(let i=1;i<48;i++)add(dx*x,T.MathUtils.lerp(front+corner,rear-corner,k===1?1-i/48:i/48));
    }
    return points;
  }
  function skin(a,b,mat){
    const pts=[],idx=[];
    for(let j=0;j<a.length;j++){
      pts.push(...a[j],...b[j]);
      const p=j*2,q=(p+2)%(2*a.length);
      idx.push(p,p+1,q,q,p+1,q+1);
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pts,3));g.setIndex(idx);g.computeVertexNormals();
    emit(g,mat);
  }
  let prev;
  for(const [y,width,ends,corner,mat] of [
    [lower,.86,.115,.17,rubber],[lower+.07,.98,.045,.24,rubber],
    [belt*.37,1,.012,.26,rubber],[belt*.42,1,0,.246,paint],
    [belt*.53,.988,.018,.24,paint],[belt*.68,.983,.04,.23,paint],
    [belt*.81,1,.025,.245,paint],[belt*.93,.995,.04,.29,paint],
    [belt,.952,.087,.32,paint],[belt+.035,.91,.16,.34,paint]
  ]){
    const next=ring(y,width*half,-tail+ends,tail-ends,corner,true);
    if(prev)skin(prev,next,mat);
    prev=next;
  }
  skin(prev,ring(belt+.041,.87*half,windshield,back,.19),paint);
  trim(0,belt-.05,0,w*.78,.12,l-.36,paint,.043);
  const upper=bus?.94:van?.89:suv?.823:.752,top=h-.085;
  const base=ring(belt+.04,.91*half,windshield,back,.215);
  const crown=ring(top,upper*half,roofFront,roofBack,.246);
  skin(ring(belt+.02,.918*half,windshield-.01,back+.01,.22),base,chrome);
  skin(base,crown,glass);
  const edge=ring(h-.022,upper*half-.044,roofFront+.066,roofBack-.064,.24);
  skin(crown,edge,paint);
  trim(0,h-.045,(roofFront+roofBack)/2,upper*w-.082,.09,roofBack-roofFront-.12,paint,.044);
  // Framed side glass, angled pillars, mirrors and side trim.
  for(const side of [-1,1]){
    const n=bus?9:van?4:suv?3:2;
    for(let i=0;i<=n;i++){
      const f=i/n,z1=T.MathUtils.lerp(windshield+.16,back-.16,f),z2=T.MathUtils.lerp(roofFront+.178,roofBack-.178,f);
      const a=new T.Vector3(side*.909*half,belt+.034,z1),b=new T.Vector3(side*upper*half,top,z2);
      const d=b.clone().sub(a),center=a.clone().lerp(b,.5);
      const g=new T.BoxGeometry(.045,d.length()+.025,i===n?.127:.072);
      g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d.normalize()));
      emit(g.translate(...center.toArray()),i===0||i===n?paint:rubber);
    }
    trim(side*.492*w,belt+.077,windshield+.195,.22,.112,.153,paint,.049);
    trim(side*.493*w,belt+.079,windshield+.262,.162,.075,.023,chrome);
    trim(side*.492*w,belt*.736,0,.019,.024,l*.55,chrome);
    for(const z of [-.047*l,.177*l])trim(side*w*.499,belt*.831,z,.024,.032,.155,chrome);
    const x=side*w*.331;
    for(const dir of [-1,1]){
      const turn=dir*side*.157;
      trim(x,belt*.855,dir*(tail-.028),w*.288,.157,.086,rubber,.039,turn);
      trim(x,belt*.88,dir*(tail-.001),w*.269,.084,.064,dir===1?red:led,.026,turn);
      trim(x,belt*.825,dir*(tail+.009),w*.205,.016,.046,dir===1?red:led,0,turn);
      trim(x*.865,belt*.847,dir*(tail+.032),.088,.025,.033,chrome,0,turn);
    }
    trim(side*w*.346,belt*.347,tail-.019,.177,.028,.03,red);
    trim(side*w*.327,lower+.084,tail-.012,.15,.073,.082,chrome,.028);
    trim(side*w*.327,lower+.084,tail+.027,.121,.05,.012,rubber);
    if(suv||van)trim(side*w*.335,h+.021,(roofFront+roofBack)/2,.042,.055,roofBack-roofFront-.41,chrome,.018);
  }
  trim(0,belt*.74,tail-.013,.57,.181,.056,rubber,.021);
  trim(0,belt*.74,tail+.018,.51,.119,.019,[0xd6d6ce]);
  for(let i=0;i<7;i++)trim((i-3)*.052,belt*.74,tail+.029,.028,.051,.01,rubber);
  trim(0,belt*.932,tail-.018,.078,.046,.029,chrome);
  trim(0,top-.011,roofBack,.31,.029,.036,red);
  trim(0,belt*.57,-tail+.02,w*.6,.27,.082,rubber,.037);
  for(let i=0;i<5;i++)trim(0,belt*.48+i*.043,-tail-.02,w*.52,.008,.008,chrome);
  trim(0,lower+.05,0,w*.73,.1,l*.89,rubber);
}
