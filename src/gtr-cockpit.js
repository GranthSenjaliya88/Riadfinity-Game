import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// Batch fixed trim by material within each pivot. Keep the wheel independent
// of the column so the paddles stay put as the driver steers.
function batchTrim(parent){
  const groups=new Map();
  for(const child of parent.children){
    if(!child.isMesh)continue;
    if(!groups.has(child.material))groups.set(child.material,[]);
    groups.get(child.material).push(child);
  }
  for(const [material,meshes] of groups){
    if(meshes.length<2)continue;
    const pieces=meshes.map(obj=>{
      obj.updateMatrix();
      const g=obj.geometry.index?obj.geometry.toNonIndexed():obj.geometry;
      g.applyMatrix4(obj.matrix);
      parent.remove(obj);
      obj.geometry.dispose();
      return g;
    });
    parent.add(new T.Mesh(mergeGeometries(pieces),material));
  }
}

function surface(width,height){
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d');
  ctx.textAlign='center';ctx.textBaseline='middle';
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  const material=new T.MeshBasicMaterial({map,toneMapped:false});
  return {ctx,map,material};
}

function dial(c,x,y,r,limit,steps,caption,redline){
  const angle=f=>Math.PI*(.76+1.48*f);
  const arc=(radius,color,width,start=0,end=1)=>{
    c.beginPath();c.arc(x,y,radius,angle(start),angle(end));
    c.strokeStyle=color;c.lineWidth=width;c.stroke();
  };
  const grad=c.createRadialGradient(x,y,0,x,y,r);
  grad.addColorStop(0,'#161b24');grad.addColorStop(.8,'#06080e');grad.addColorStop(1,'#2b323e');
  c.fillStyle=grad;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
  arc(r,'#8492a3',3);arc(r-6,'#f3f4fa',2);
  if(redline)arc(r-11,'#ee1431',12,redline);
  for(let i=0;i<=steps*5;i++){
    const f=i/(steps*5),a=angle(f),major=i%5===0;
    const dx=Math.cos(a),dy=Math.sin(a),d=r-(major?20:11);
    c.beginPath();c.moveTo(x+dx*(r-5),y+dy*(r-5));c.lineTo(x+dx*d,y+dy*d);
    c.strokeStyle='#fff';c.lineWidth=major?4:1.6;c.stroke();
    if(major){
      c.font='italic bold '+Math.round(r*.205)+'px Arial';c.fillStyle='#fff';
      c.fillText(Math.round(f*limit),x+dx*(r-34),y+dy*(r-34));
    }
  }
  c.fillStyle='#c6d0dc';c.font='bold 14px Arial';c.fillText(caption,x,y+r*.48);
  return value=>{
    const a=angle(Math.min(1,value/limit));
    c.save();c.translate(x,y);c.rotate(a);c.fillStyle='#ff3043';
    c.beginPath();c.moveTo(-14,-5);c.lineTo(r-6,-1);c.lineTo(r-6,1);c.lineTo(-14,5);c.fill();
    c.beginPath();c.arc(0,0,10,0,Math.PI*2);c.fillStyle='#bac6ce';c.fill();c.restore();
  };
}

function cluster(){
  const {ctx:c,map,material}=surface(640,240);
  map.generateMipmaps=false;map.minFilter=T.LinearFilter;
  c.fillStyle='#050609';c.fillRect(0,0,640,240);
  const speed=dial(c,110,125,96,320,8,'km/h');
  const tach=dial(c,320,123,112,9,9,'x1000 r/min',.78);
  c.strokeStyle='#627080';c.lineWidth=3;c.strokeRect(450,39,171,168);
  c.font='bold 18px Arial';c.fillStyle='#b2c0cc';c.fillText('km/h',535,185);
  const face=document.createElement('canvas');
  face.width=640;face.height=240;face.getContext('2d').drawImage(c.canvas,0,0);
  let previous='';
  function draw({speed:v=0,rpm=820,gear=1,reverse=false}={}){
    const kmh=Math.round(Math.abs(v)),rev=Math.round(rpm/50)*50,drive=reverse?'R':'D'+gear;
    const reading=kmh+'/'+rev+'/'+drive;
    if(reading===previous)return;
    previous=reading;
    c.drawImage(face,0,0);speed(kmh);tach(rev/1000);
    c.fillStyle='#ff414c';c.font='italic bold 46px Arial';c.fillText(drive,535,73);
    c.fillStyle='#f5faff';c.font='italic bold 76px Arial';c.fillText(kmh,535,135);
    map.needsUpdate=true;
  }
  draw();
  return {material,draw};
}

// Dimensions are in chassis metres. The cockpit travels with the sprung body.
export function buildCockpit(interior,column,rim){
  interior.visible=false;
  const finish=(color,roughness=.72,metalness=.08)=>new T.MeshStandardMaterial({
    color,roughness,metalness,emissive:color,emissiveIntensity:.14
  });
  const leather=finish(0x25282e),suede=finish(0x36373b,.91),black=finish(0x080a10),
    red=finish(0xd41227,.44),alloy=finish(0x9ba3b2,.32,.55),graphite=finish(0x454951,.4,.4);
  const grain=new Uint8Array(256*256*4);
  for(let i=0;i<grain.length;i+=4){
    const tone=191+Math.sin(i*21.08)*8791%63;
    grain.set([tone,tone,tone,255],i);
  }
  const weave=new T.DataTexture(grain,256,256);
  weave.wrapS=weave.wrapT=T.RepeatWrapping;
  weave.minFilter=T.LinearMipmapLinearFilter;
  weave.generateMipmaps=true;weave.needsUpdate=true;
  leather.map=suede.map=weave;
  function mesh(parent,geometry,material,x,y,z){
    const obj=new T.Mesh(geometry,material);obj.position.set(x,y,z);parent.add(obj);return obj;
  }
  const box=(parent,m,x,y,z,w,h,d,r=.008)=>mesh(parent,
    new RoundedBoxGeometry(w,h,d,2,r),m,x,y,z);
  const panel=(parent,m,x,y,z,w,h)=>mesh(parent,new T.PlaneGeometry(w,h),m,x,y,z);
  const ring=(parent,m,x,y,z,r,thickness,start=0,sweep=Math.PI*2)=>{
    const o=mesh(parent,new T.TorusGeometry(r,thickness,12,72,sweep),m,x,y,z);
    o.rotation.z=start;return o;
  };
  function rod(a,b,r,m){
    const from=new T.Vector3(...a),to=new T.Vector3(...b),center=from.clone().lerp(to,.5);
    const tube=mesh(interior,new T.CylinderGeometry(r,r,from.distanceTo(to),12),m,...center);
    tube.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),to.sub(from).normalize());
  }

  // Padded dash, lower fascia, windshield surround and door cards.
  box(interior,leather,0,.745,-.724,1.56,.326,.415,.071);
  box(interior,black,0,.862,-.898,1.6,.126,.41,.045);
  box(interior,leather,0,.89,-.826,1.55,.076,.369,.034);
  box(interior,black,0,.927,-.923,.91,.008,.052);
  for(let i=-1;i<=1;i++)box(interior,graphite,0,.931,-.923+i*.012,.887,.002,.004);
  box(interior,black,0,.584,-.598,1.49,.29,.24,.06);
  box(interior,red,0,.808,-.515,1.47,.005,.006,.002);
  box(interior,graphite,0,.795,-.514,1.47,.012,.008);
  box(interior,black,0,1.326,.05,1.21,.07,.59,.035);
  for(const side of [-1,1]){
    const x=side*.72;
    rod([side*.55,1.338,-.084],[side*.74,.827,-.85],.032,suede);
    rod([side*.576,1.33,-.09],[side*.769,.831,-.85],.016,black);
    box(interior,leather,x,.704,-.116,.11,.51,1.13,.04);
    box(interior,black,x,.948,-.14,.086,.048,1.12,.019);
    box(interior,black,side*.737,.985,-.437,.065,.186,.171,.03);
    box(interior,red,x-side*.047,.845,-.07,.006,.005,.91);
    box(interior,graphite,x-side*.052,.797,-.067,.018,.04,.2);
    box(interior,alloy,x-side*.057,.803,-.066,.024,.015,.16);
    const ventX=side*.602;
    ring(interior,alloy,ventX,.82,-.504,.055,.005);
    mesh(interior,new T.CircleGeometry(.055,40),black,ventX,.82,-.503);
    for(let i=-2;i<=2;i++)box(interior,graphite,ventX,.82+i*.015,-.499,.098-.009*Math.abs(i),.006,.009);
  }

  const binnacle=new T.Group();
  interior.add(binnacle);binnacle.position.set(-.36,.811,-.563);binnacle.rotation.x=-.29;
  box(binnacle,black,0,0,0,.406,.208,.155,.044);
  box(binnacle,suede,0,.076,0,.42,.086,.18,.042);
  box(binnacle,red,0,.11,.065,.349,.003,.005,.001);
  const gauges=cluster();
  panel(binnacle,gauges.material,0,-.009,.079,.282,.11);

  // Center stack and recessed, illuminated performance display.
  const stack=new T.Group();interior.add(stack);
  stack.position.set(-.002,.733,-.48);stack.rotation.set(-.22,-.16,0);
  box(stack,graphite,0,0,0,.282,.334,.115,.038);
  box(stack,black,0,0,.016,.27,.317,.096,.031);
  const screen=surface(480,256),c=screen.ctx;
  c.fillStyle='#101620';c.fillRect(0,0,480,256);
  c.fillStyle='#d71029';c.fillRect(0,0,480,6);
  c.fillStyle='#e1e8f1';c.font='italic bold 26px Arial';c.fillText('G T - R     /     PERFORMANCE',240,39);
  const throttle=dial(c,129,155,88,100,4,'GAS %');
  const power=dial(c,351,155,88,8,4,'RPM',.85);
  const base=c.getImageData(0,0,480,256);
  panel(stack,screen.material,0,.065,.066,.235,.125);
  for(let i=-1;i<=1;i++){
    ring(stack,alloy,i*.086,-.045,.073,.027,.004);
    ring(stack,red,i*.086,-.045,.074,.02,.002);
    mesh(stack,new T.CylinderGeometry(.018,.018,.023,24),leather,i*.086,-.045,.076).rotation.x=Math.PI/2;
    box(stack,alloy,i*.086,-.032,.088,.002,.009,.002);
  }
  for(let i=-2;i<=2;i++)box(stack,graphite,i*.045,-.113,.07,.041,.027,.022);

  // Three-spoke steering wheel, center marker, thumb grips and shift paddles.
  column.position.set(-.36,.795,-.375);column.rotation.x=-.29;
  ring(rim,suede,0,0,0,.169,.019);
  ring(rim,red,0,0,.011,.154,.0017);
  ring(rim,red,0,0,0,.169,.02,Math.PI/2-.049,.098);
  for(const side of [-1,1]){
    box(column,graphite,side*.137,-.012,-.05,.026,.112,.018,.009);
    box(column,alloy,side*.137,.027,-.04,.014,.003,.002);
    if(side>0)box(column,alloy,side*.137,.027,-.04,.003,.014,.002);
    box(rim,leather,side*.158,.009,0,.045,.096,.042,.02).rotation.z=-side*.08;
    box(rim,alloy,side*.103,-.016,-.005,.123,.059,.033,.014).rotation.z=side*.18;
    box(rim,black,side*.105,-.012,.011,.09,.048,.021,.01).rotation.z=side*.18;
    for(let i=-1;i<=1;i++){
      box(rim,graphite,side*.105+i*.019,-.011,.022,.016,.026,.005,.003);
      box(rim,alloy,side*.105+i*.019,-.01,.025,.009,.002,.001,.0004);
    }
    box(rim,alloy,side*.026,-.108,-.005,.022,.125,.024).rotation.z=-side*.19;
  }
  box(rim,leather,0,-.01,.012,.142,.124,.063,.03);
  const badge=surface(192,160),b=badge.ctx;
  b.fillStyle='#15161a';b.fillRect(0,0,192,160);
  b.fillStyle='#dbe0e6';b.font='italic 900 68px Arial';b.fillText('GT',96,42);
  b.font='italic 900 112px Arial';b.lineWidth=9;b.strokeStyle='#c9cdd3';b.strokeText('R',97,106);
  b.fillStyle='#d01024';b.fillText('R',97,106);
  panel(rim,badge.material,0,-.006,.044,.049,.041);
  for(const group of [interior,column,rim,stack,binnacle])batchTrim(group);
  let last=-1,lastGas=-1;
  function update(motion){
    gauges.draw(motion);
    const rpm=Math.round((motion?.rpm??820)/200);
    const gas=Math.round((motion?.throttle??0)*50);
    if(last===rpm&&gas===lastGas)return;
    last=rpm;lastGas=gas;
    c.putImageData(base,0,0);throttle(gas*2);power(rpm/5);screen.map.needsUpdate=true;
  }
  update();
  return update;
}
