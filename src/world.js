import {DIVIDE,crossover} from './pavement.js';
import {sections,RAIL_WIDTH,parapetHeight} from './barriers.js';
import {scatterGrid} from './spacing.js';
import {junction,crossing,rampPavement} from './interchange.js';
import {surface} from './dynamics.js';
import {model,woodland} from './assets.js';
import {facade,crag,guardrail,saguaro} from './scenery.js';
import {relief,sampleRelief} from './relief.js';
import {illuminate} from './daylight.js';
import * as T from 'three';
import {LENGTH,STEP,route,random,lerp,smoothstep} from './route.js';
import {atlas,surfaces,motorway,exitBoard} from './textures.js';

const lanes=[-7,-6.45,-5.55,-3.6,0,3.6,5.55,6.45,7];
const ROWS=LENGTH/STEP+1, POOL=17;
const banks=[7,8,10,13,17,23,31,42,56,73,94,120,155,198,254,330,425];
const transform=new T.Object3D(), color=new T.Color();
const stone=new T.Color(0x827b72), sand=new T.Color(0xc78250);
const asphaltColor=new T.Color(0xffffff);
function strip(columns,material){
  const g=new T.BufferGeometry(), indices=[];
  for(const [key,n] of [['position',3],['uv',2],['color',3]]){
    g.setAttribute(key,new T.Float32BufferAttribute(new Float32Array(ROWS*columns*n),n));
  }
  for(let j=1;j<ROWS;j++)for(let i=1;i<columns;i++){
    const k=j*columns+i;
    indices.push(k-columns-1,k-columns,k-1,k-1,k-columns,k);
  }
  g.setIndex(indices);
  const mesh=new T.Mesh(g,material), attrs=g.attributes;
  function vertex(i,x,y,z,u,v,tint){
    attrs.position.setXYZ(i,x,y,z);
    attrs.uv.setXY(i,u,v);
    attrs.color.setXYZ(i,tint.r,tint.g,tint.b);
  }
  function commit(activeRows){
    if(activeRows){
      // Only connect consecutive active rows, including across the deck.
      const stride=6*(columns-1),out=g.index.array;
      let count=0;
      for(let j=1;j<ROWS;j++)if(activeRows[j-1]&&activeRows[j]){
        for(let i=(j-1)*stride;i<j*stride;i++)out[count++]=indices[i];
      }
      out.fill(0,count);
      g.index.needsUpdate=true;
      g.setDrawRange(0,count);
      mesh.visible=count>0;
      if(!count)return;
    }
    for(const a of Object.values(attrs))a.needsUpdate=true;
    g.computeVertexNormals();g.computeBoundingSphere();
  }
  return {mesh,vertex,commit,attrs};
}
function batch(group,geometry,material,limit,shadow=false){
  const mesh=new T.InstancedMesh(geometry,material,limit);
  mesh.castShadow=shadow;
  mesh.receiveShadow=shadow;
  group.add(mesh);
  mesh.count=0;
  function add(x,y,z,w,h,d,tint,angle=0,pitch=0){
    const i=mesh.count++;
    if(i>=limit)throw Error('Scenery pool exhausted');
    transform.position.set(x,y,z);
    transform.rotation.set(pitch,angle,0,'YXZ');
    transform.scale.set(w,h,d);
    transform.updateMatrix();
    mesh.setMatrixAt(i,transform.matrix);
    mesh.setColorAt(i,color.set(tint));
  }
  add.mesh=mesh;
  return add;
}
function sprite(tile){
  const g=new T.PlaneGeometry(1,1).translate(0,.5,0), uv=g.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setX(i,(tile+.006+.988*uv.getX(i))/4);
  return g;
}
function applySurfaces({road,ramp,terrain,concrete},tier){
  const {asphalt,ground}=surfaces(tier);
  const flat={normalMap:null,roughnessMap:null,aoMap:null};
  const groundMaps=tier?relief(ground,.4):flat;
  const roadMaps=tier?relief(asphalt,.68):flat;
  const previous=new Set();
  for(const mat of [road,ramp,terrain,concrete]){
    const paved=mat===road||mat===ramp;
    for(const name of ['map',...Object.keys(flat)])if(mat[name])previous.add(mat[name]);
    mat.map=paved?asphalt:ground;
    Object.assign(mat,paved?roadMaps:groundMaps);
    mat.needsUpdate=true;
  }
  ramp.roughness=road.roughness=tier?1:.86;
  for(const texture of previous)texture.dispose();
}
function resources(tier){
  const sheet=atlas();
  const surface=()=>new T.MeshStandardMaterial({roughness:.86,vertexColors:true,side:T.DoubleSide});
  const foliage=new T.MeshLambertMaterial({map:sheet,alphaTest:.38,side:T.DoubleSide});
  const road=surface(),ramp=surface(),terrain=surface(),concrete=surface();
  for(const m of [road,ramp,terrain,concrete])m.onBeforeCompile=sampleRelief;
  applySurfaces({road,ramp,terrain,concrete},tier);
  return {
    road,ramp,barrier:surface(),terrain,concrete,
    cube:new T.BoxGeometry(), boulder:crag(),cactus:saguaro(),wood:woodland(),props:new T.MeshStandardMaterial({vertexColors:true,roughness:.61,metalness:.24}),rail:guardrail(),
    lit:new T.MeshStandardMaterial({metalness:.32,roughness:.56}), street:new T.MeshBasicMaterial(),glow:new T.MeshBasicMaterial(),
    tower:facade(), foliage,
    directions:new T.MeshStandardMaterial({map:exitBoard(),roughness:.47}),
    panel:new T.PlaneGeometry(),lettering:new T.MeshStandardMaterial({map:motorway(),roughness:.58}),
    cards:[0,1,2].map(sprite),
    water:new T.MeshPhongMaterial({color:0x217e9e,shininess:64,side:T.DoubleSide})
  };
}
// The root scene has identity transform. Every chunk child is fixed in
// chunk space. Reflection cameras and the main view share the translation.
class RoadChunk extends T.Group{
  updateMatrixWorld(force){
    if(!this.visible)return;
    const {x,y,z}=this.position;
    const e=this.matrixWorld.elements;
    if(!this.matrixWorldNeedsUpdate&&e[12]===x&&e[13]===y&&e[14]===z)return;
    super.updateMatrixWorld(force);
  }
}
function makeChunk(scene,m,tier){
  const group=new RoadChunk();scene.add(group);
  group.matrixWorldNeedsUpdate=true;
  const road=strip(lanes.length,m.road), terrain=[strip(banks.length,m.terrain),strip(banks.length,m.terrain)];
  const opening=new T.BufferAttribute(new Float32Array(ROWS*lanes.length),1);
  road.mesh.geometry.setAttribute('opening',opening);
  const opposite=strip(lanes.length,m.road),median=strip(4,m.ramp);
  opposite.mesh.geometry.setAttribute('opening',new T.BufferAttribute(new Float32Array(ROWS*lanes.length),1));
  opposite.mesh.receiveShadow=median.mesh.receiveShadow=true;
  group.add(opposite.mesh,median.mesh);
  const slip=strip(5,m.ramp),walls=strip(14,m.barrier),activeRows=new Uint8Array(ROWS);
  group.add(slip.mesh,walls.mesh);
  slip.mesh.receiveShadow=walls.mesh.receiveShadow=walls.mesh.castShadow=true;
  function rampRow(k,d,ramp){
    const {y,dist}=ramp,points=rampPavement(ramp);
    for(const [i,[x,u]] of points.entries())
      slip.vertex(k*5+i,x,y,-d,u/14+.5,d/32,asphaltColor);
    // Trace both concrete parapets and the underside. Duplicate corners
    // so each face has a hard normal while neighbouring rows share vertices.
    const left=points[0][0],right=points[4][0];
    const height=parapetHeight(dist);
    const edge=.2*height/.7;
    let n=k*14;
    function face(x1,y1,x2,y2,tint){
      walls.vertex(n++,x1,y+y1,-d,0,0,color.set(tint));
      walls.vertex(n++,x2,y+y2,-d,0,0,color);
    }
    face(left,0,left,height,0xb6b3a9);
    face(left,height,left-edge,height,0xd4d1c6);
    face(left-edge,height,left-edge,-.52,0xaaa9a4);
    face(left-edge,-.52,right+edge,-.52,0x747575);
    face(right+edge,-.52,right+edge,height,0xaaa9a4);
    face(right+edge,height,right,height,0xd4d1c6);
    face(right,height,right,0,0xb6b3a9);
  }

  road.mesh.receiveShadow=true;
  terrain.forEach(t=>t.mesh.receiveShadow=true);
  const tunnel=strip(13,m.concrete), roof=strip(19,m.terrain), ocean=strip(2,m.water);
  const returnArch=tunnel.mesh.clone(),returnRoof=roof.mesh.clone();
  returnArch.position.x=returnRoof.position.x=-DIVIDE;
  group.add(returnArch,returnRoof,roof.mesh,...[road,...terrain,tunnel,ocean].map(s=>s.mesh));
  const blocks=batch(group,m.cube,m.lit,480,true), lights=batch(group,m.cube,m.glow,148);
  const rocks=batch(group,m.boulder,m.lit,92,true);
  const prop=(id,n=2,mat=m.props)=>batch(group,model(id),mat,n,true);
  const city=['building-e','building-j','building-skyscraper-a','building-skyscraper-e','building-skyscraper-c','building-skyscraper-d'].map(id=>prop(id,16,m.tower));
  const lamp=prop('light-curved'),pole=prop('electricity-pole-single'),warning=prop('road-sign-warning');
  const highway=prop('sign-highway-detailed'),factory=prop('building-a'),tank=prop('water-tower');
  const dumpster=prop('dumpster',8),cactus=batch(group,m.cactus,m.lit,8,true);
  const direction=batch(group,m.panel,m.directions,1);
  const board=batch(group,m.panel,m.lettering,1);
  // Split each 64 m stand across the road and at its midpoint. The
  // viewing and shadow frusta can then reject entire stands independently.
  const woods=Array.from({length:4},()=>['pine','oak'].map(name=>[
    prop(name+'Bark',168,m.wood.bark),prop(name+'Leaves',168,m.wood[name])
  ]));
  const [pine,oak,grass]=m.cards.map((g,i)=>batch(group,g,m.foliage,[320,320,260][i],i<2));
  const street=batch(group,m.cube,m.street,2);
  const rails=batch(group,m.rail,m.lit,132,true);
  const batches=[direction,rails,street,blocks,lights,rocks,...city,lamp,pole,warning,highway,board,factory,tank,dumpster,cactus,...woods.flat(2),pine,oak,grass];
  const heights=new Float64Array(2*ROWS*banks.length);
  // Interpolate the exact triangle under each prop, including on steep banks.
  function ground(side,k,t,j,f){
    const i=(side*ROWS+k)*banks.length+j, b=i+banks.length;
    return f+t<1 ? heights[i]*(1-f-t)+heights[i+1]*f+heights[b]*t :
      heights[b+1]*(f+t-1)+heights[i+1]*(1-t)+heights[b]*(1-f);
  }
  const chunk={bulbs:[],group,road,index:null,fill,lod,setTier(next){tier=next}};
  // The chunk moves as a unit. Recycling updates vertices and instance
  // buffers, never these local transforms (including the return tunnel).
  for(const mesh of group.children){
    mesh.updateMatrix();
    mesh.matrixAutoUpdate=false;
  }
  let backgroundPines=0,backgroundOaks=0,allPines=0,allOaks=0;
  function lod(distance,reflecting=false){
    grass.mesh.visible=!reflecting&&distance<[42,88,132,175][tier];
    const detailed=!reflecting&&distance<[42,85,128,165][tier];
    for(const stand of woods)for(const pair of stand)for(const {mesh} of pair)mesh.visible=detailed&&mesh.count>0;
    pine.mesh.count=detailed?backgroundPines:allPines;
    oak.mesh.count=detailed?backgroundOaks:allOaks;
    rocks.mesh.visible=!reflecting&&distance<[95,165,220,285][tier];
  }
  function fill(index,path){
    chunk.index=index;chunk.bulbs.length=0;
    const start=index*LENGTH, rand=random(path.seed^Math.imul(index,1597334677));
    for(const add of batches)add.mesh.count=0;
    const area=path.zone(start+32);
    const bore=area.a.id===1&&area.d>=256&&area.d<448;
    const bridge=area.a.id===3&&area.d>=256&&area.d<448;
    returnArch.visible=returnRoof.visible=roof.mesh.visible=tunnel.mesh.visible=bore;
    ocean.mesh.visible=area.weight(3)>0;
    const width=banks.length;
    crossing(path,start,blocks,lights,direction);
    for(let k=0;k<ROWS;k++){
      const d=k*STEP,s=start+d,x=path.x(s),y=path.y(s),r=path.zone(s);
      const ramp=junction(path,s);
      activeRows[k]=ramp?1:0;
      if(activeRows[k])rampRow(k,d,ramp);
      const dark=1-.51*r.weight(1)*smoothstep(r.d,251,263)*(1-smoothstep(r.d,441,451));
      for(const [j,u] of [-DIVIDE+7,-DIVIDE+7.25,-7.25,-7].entries()){
        const open=crossover(s)||crossover(s-.01);
        const h=open?.04+surface(s,u):-.024;
        median.vertex(k*4+j,x+u,y+h,-d,.43+j*.045,d/32,color.set(open?0xc8c4b6:0x6d7364));
      }
      for(const [i,lane] of lanes.entries()){
        opposite.vertex(k*lanes.length+i,x+lane-DIVIDE,y+.04+surface(s,lane-DIVIDE),-d,.5-lane/14,d/32,color.setScalar(dark));
        const u=ramp&&lane*ramp.side>=5.55?ramp.side*lerp(5.55,ramp.shoulder,(Math.abs(lane)-5.55)/1.45):lane;
        opening.setX(k*lanes.length+i,ramp&&!ramp.split&&ramp.width>.6?ramp.side:0);
        const shoulder=smoothstep(Math.abs(u),5.5,7);
        const wear=1-.06*shoulder+.039*Math.sin(s*.33+u)+.03*Math.cos(s*.12-u*5);
        road.vertex(k*lanes.length+i,x+u,y+.04+surface(s,u),-d,u/14+.5,d/32,color.copy(asphaltColor).multiplyScalar(dark*wear));
      }
      for(let side=0;side<2;side++){
        const dir=side*2-1;
        ocean.vertex(2*k+side,x+(side?420:-22),-12,-d,side,d/32,asphaltColor);
        for(let j=0;j<width;j++){
          const u=banks[j]*dir;
          let h=j===0 ? .004 : path.height(s,u);
          if(ramp&&dir===ramp.side){
            // Keep the verge beneath the widening pavement, even on a bank.
            const cut=(1-smoothstep(Math.abs(u),21,41))*smoothstep(ramp.end-ramp.dist,0,14);
            h=j===0 ? (ramp.shoulder<7?ramp.y-y-.012:.04+surface(s,u)) : lerp(h,-.22,cut);
            if(j===1&&ramp.width>0)h=Math.min(h,-.04);
          }
          heights[(side*ROWS+k)*width+j]=y+h;
          color.copy(r.a.soil).lerp(r.b.soil,r.t);
          const cliff=smoothstep(Math.abs(u),19,85)*r.weight(1);
          color.lerp(stone,cliff).multiplyScalar(.72+.23*Math.sin(.16*s+u*.34)+.14*Math.cos(u*.52-s*.11));
          if(!j)color.lerp(stone,.7);
          terrain[side].vertex(k*width+j,x+u-(side?0:DIVIDE),y+h,-d,u/8,d/8,color);
        }
      }
      if(k%4===0&&k<ROWS-1&&r.weight(6)>.24){
        for(const dir of [-1,1]){
          const u=dir*8.41-(dir<0?DIVIDE:0);
          blocks(x+u,y-.19,-d,2.52,.63,8.09,0x87817c,path.yaw(s),path.pitch(s));
          blocks(x+dir*7.17-(dir<0?DIVIDE:0),y+.087,-d,.19,.19,8.09,0xb8b4ab,path.yaw(s),path.pitch(s));
        }
      }
      if(bore)for(let i=0;i<=18;i++){
        const u=(i-9)*1.15;
        const h=18+Math.sin(s*.1)+Math.cos(s*.14+u*.5)*.65;
        roof.vertex(k*19+i,x+u,y+h,-d,i/7,d/7,stone);
      }
      if(bore)for(let i=0;i<=12;i++){
        const a=i*Math.PI/12;
        tunnel.vertex(k*13+i,x-7.65*Math.cos(a),y-.4+9*Math.sin(a),-d,i/2,d/6,color.set(0x747577));
      }
      if(k===ROWS-1)continue;
      const yaw=path.yaw(s),pitch=path.pitch(s);
      for(const rail of sections(path,s)){
        if(rail.concrete)continue;
        const {x0,x1,y0,y1}=rail;
        // Sheared beams match the same cross sections as the collision
        // ribbons. Neighbouring instances meet exactly at the shared row.
        rails((x0+x1)/2,(y0+y1)/2,-d-STEP/2,RAIL_WIDTH,.32,STEP,0xb2bbc0);
        transform.matrix.elements[8]=x0-x1;
        transform.matrix.elements[9]=y0-y1;
        rails.mesh.setMatrixAt(rails.mesh.count-1,transform.matrix);
        if(k%2===0){
          const dir=rail.id.endsWith('-1')?-1:1;
          blocks(x0,y0-.32,-d,.13,.91,.14,0x737d84,yaw,pitch);
          lights(x0-dir*.065,y0+.09,-d,.09,.11,.12,dir===1?0xffdfae:0xffbb43);
        }
      }
      for(const dir of [-1,1])for(const offset of [0,-DIVIDE]){
        if(bridge&&k%8===0)blocks(x+offset+dir*5,y-10,-d,1.4,20,2,0x8a9090);
        if(bore&&k%4===0)lights(x+offset+dir*4,y+7.13,-d,.32,.15,3,0xffe5b6,yaw,pitch);
      }
      if(!bore&&(k===8||(k===24&&r.weight(6)>.3))){
        const dir=k===8?1:-1;
        if((dir<0&&crossover(s))||(ramp&&(ramp.dist<48||dir===ramp.side)))continue;
        lamp(x+dir*6.82,y-.1,-d,.38,8.28,2.85,0xe1e4e5,dir*Math.PI/2);
        chunk.bulbs.push(new T.Vector3(x+dir*5.67,y+7.77,-d));
        street(x+dir*5.67,y+7.89,-d,.87,.13,.32,0xffe9bd);
      }
      if(!bore&&!ramp&&k===19&&index%3===0){
        warning(x+7.19,y-.1,-d,.35,3.24,1.05,0xffffff,Math.PI/2+yaw);
      }
    }
    slip.commit(activeRows);walls.commit(activeRows);
    for(const s of [road,opposite,median,...terrain,ocean])s.commit();
    // Match normals at recycled chunk boundaries using the continuous route gradient.
    for(const k of [0,ROWS-1]){
      const s=start+k*STEP;
      for(const normals of [road.attrs.normal,opposite.attrs.normal])for(let i=0;i<lanes.length;i++)normals.setXYZ(k*lanes.length+i,0,Math.cos(path.pitch(s)),Math.sin(path.pitch(s)));
    }
    if(bore){
      tunnel.commit();roof.commit();
      // A stepped stone headwall encloses the arch at either end.
      if(area.d<320||area.d>384){
        const front=area.d<320, z=front?0:-LENGTH, s=start-z;
        for(let i=-16;i<=16;i++){
          const u=i*.55, bottom=Math.abs(u)>7.95?-1:9*Math.sqrt(Math.max(0,1-(Math.max(0,Math.abs(u)-.29)/7.65)**2))-.4;
          const top=18.5+Math.sin(s*.1)+Math.cos(s*.14+u*.5)*.65;
          for(const centre of [0,-DIVIDE])blocks(path.x(s)+centre+u,path.y(s)+(bottom+top)/2,z+(front?-.55:.55),.555,top-bottom,1.15,i%3?0x706960:0x797369);
        }
      }
    }
    // Scatter on triangulated banks. Keep a single front card for far LOD.
    const distant=[],accept=scatterGrid(LENGTH);
    let cacti=0;
    for(let i=0;i<[244,284,311,328][tier];i++){
      const side=i%2,dir=side*2-1,d=rand()*LENGTH,s=start+d;
      const r=path.zone(s), type=rand()<r.t?r.b:r.a;
      const small=i<126,rock=i>=126&&i<184;
      const j=small?1+Math.floor(rand()*4):2+Math.floor(rand()**1.5*10);
      const f=rand(),u=dir*lerp(banks[j],banks[j+1],f);
      const junctionRoad=junction(path,s);
      if(junctionRoad&&Math.abs(u-junctionRoad.offset)<8)continue;
      if((side&&r.weight(3)>.18)||(r.weight(3)>.5&&r.d>160&&r.d<544)||bore)continue;
      const k=Math.floor(d/STEP),t=d/STEP-k;
      const x=lerp(path.x(start+k*STEP),path.x(start+(k+1)*STEP),t)+u-(side?0:DIVIDE);
      if(!accept(x,d,small?.27:rock?1.15:1.65))continue;
      const y=ground(side,k,t,j,f);
      if(type.id===6 && Math.abs(u)<52)continue;
      if(small && i%9===0 && [0,1,3,5].includes(type.id)){
        oak(x,y-.4,-d,1.45+rand()*1.8,1.2+rand()*1.7,1,0xcad8b0,rand()-.5);
      }else if(small){
        if(type.id!==4&&type.id!==6&&!(r.weight(1)>.5&&r.d>195&&r.d<515))grass(x,y-.09,-d,.55+rand(),.23+rand()*.54,1,type.soil,rand()-.5);
      }else if(rock){
        const size=Math.min(Math.abs(u)-7,.5+rand()*(type.id===2||type.id===1?5:1.7));
        rocks(x,y,-d,size,size*(.5+rand()),size*.87,type.id===2?sand:type.id===4?0xdbe3ed:stone,rand()*3);
      }else if(rand()<type.density){
        if(type.id===2){
          if(cacti++<8){
            const h=1.6+rand()*2.1;
            const twist=rand()*Math.PI*2;
            cactus(x,y-.18,-d,h,h,h,color.set(0x617c4b).multiplyScalar(.77+rand()*.41),twist);
          }
          continue;
        }
        const tree=type.id===5||type.id===3||type.id===6||(type.id===0&&rand()<.19)?oak:pine;
        const h=(tree===oak?5:8)*(1+rand()*1.24),w=h*(tree===oak?.84:.45)*(.71+rand()*.55);
        const hue=type.id===4?0xdce6e8:tree===oak?0xd5dbb5:0xb3c6be;
        const tint=color.set(hue).multiplyScalar(.68+rand()*.52).getHex();
        const angle=(rand()-.5)*1.2;
        if(Math.abs(u)<[18,25,35,44][tier]){
          const [bark,leaves]=woods[(u>0?2:0)+(d>=32?1:0)][tree===oak?1:0];
          const twist=angle*5;
          bark(x,y-.38,-d,w,h,w,0xe0dace,twist);
          leaves(x,y-.38,-d,w,h,w,tint,twist);
          distant.push([tree,x,y-.38,-d,w,h,tint,angle]);
        }else tree(x,y-.38,-d,w,h,1,tint,angle);
      }
    }

    for(let i=0;i<8;i++){
      const side=i%2,d=8+Math.floor(i/2)*16,s=start+d,r=path.zone(s);
      if(r.weight(6)<.12)continue;
      const j=5+Math.floor(rand()*3),u=banks[j]*(side?1:-1);
      const origin=path.x(s)-(side?0:DIVIDE);
      if(!accept(origin+u,d,6.8))continue;
      const style=Math.floor(rand()*city.length),w=12+rand()*3;
      const h=([8,14,25,33,36,45][style]+rand()*4)*r.weight(6);
      const y=ground(side,d/STEP,0,j,0);
      blocks(origin+u,y-.92,-d,w+.42,2.52,13.57,0x797874);
      city[style](origin+u,y+.31,-d,13.2,h,w,[0xe2edf4,0xc3c7c9,0xfaebdb,0xb8c8d6][i%4],side?Math.PI/2:-Math.PI/2);
      if(r.weight(6)>.7){
        const x=origin+(side?12:-12),base=ground(side,d/STEP,0,2,2/3);
        const h=5.4+(i%3)*.69,w=4.1+(style%3)*.34;
        blocks(x,base-.062,-d,2.19,.63,3.7,0x959084);
        blocks(x,base+.252,-d,1.94,.012,3.44,0x493e2e);
        woods[side*2+(d>=32?1:0)][1][0](x,base+.19,-d,w,h,w,0xd4ccc1,i*1.8);
        woods[side*2+(d>=32?1:0)][1][1](x,base+.19,-d,w,h,w,0xbecbaa,i*1.8);
        distant.push([oak,x,base+.19,-d,w,h,0xbecbaa,0]);
        if(style===0||style===1)dumpster(x+(side?2:-2),base,-d-4,1.22,1.28,2.06,0xb3bfab);
      }
      if(j<7&&r.weight(6)>.6){
        city[(style+2)%city.length](origin+u*3,y-8,-d,15,26+style*7,w*1.4,0xb8c1c9);
      }
    }
    backgroundPines=pine.mesh.count;backgroundOaks=oak.mesh.count;
    for(const [tree,x,y,z,w,h,tint,angle] of distant)tree(x,y,z,w,h,1,tint,angle);
    allPines=pine.mesh.count;allOaks=oak.mesh.count;
    // Utility corridors and warehouse roofs on the rural outskirts.
    if(area.a.id===6 && index%3===0){
      const x=path.x(start+30),y=path.y(start+30);
      highway(x,y-.12,-30,1.04,11.8,15.6,0xffffff,Math.PI/2);
      board(x,y+9.17,-29.44,12.9,3.51,1,0xffffff);
    }
    if(area.a.id===5||area.a.id===6){
      for(let k=0;k<2;k++){
        const s=start+k*32,u=-DIVIDE-10,y=ground(0,k*16,0,2,0);
        if(junction(path,s+16))continue;
        pole(path.x(s)+u,y-.25,-k*32,.72,10.42,2.63,0xe6e1d9,Math.PI/2);
        const end=ground(0,k*16+15,1,2,0);
        for(let j=0;j<4;j++){
          const x1=path.x(s+j*8),x2=path.x(s+j*8+8);
          const height=f=>lerp(y,end,f)+9.35-.78*Math.sin(f*Math.PI);
          const h1=height(j/4),h2=height((j+1)/4);
          for(const b of [-1,1])blocks((x1+x2)/2+u+b,(h1+h2)/2,-k*32-j*8-4,.034,.034,Math.hypot(8,x2-x1,h2-h1),0x343436,-Math.atan((x2-x1)/8),Math.atan((h2-h1)/8));
        }
      }
      if(area.a.id===5&&index%3===0&&!junction(path,start+32)){
        const x=path.x(start+32)+31,y=ground(1,16,0,6,0);
        blocks(x,y-2,-32,19.3,4.7,30.1,0x71685a);
        factory(x,y+.31,-32,30,13,19,0xf2e8de,Math.PI/2);
        tank(x+2,ground(1,4,0,6,0)-.68,-8,8,19,8,0xd8cfbe);
      }
    }
    for(const {mesh} of batches){
      mesh.visible=mesh.count>0;
      mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
      mesh.computeBoundingSphere();
      if(mesh.count&&[m.wood.bark,m.wood.pine,m.wood.oak].includes(mesh.material)){
        mesh.computeBoundingBox();
        mesh.boundingBox.getBoundingSphere(mesh.boundingSphere);
        mesh.boundingSphere.radius+=1; // allow canopy sway
      }
    }
  }
  return chunk;
}

function atmosphere(scene){
  const uniforms={
    sunDir:{value:new T.Vector3()},moonDir:{value:new T.Vector3()},warmth:{value:0},
    topColor:{value:new T.Color()},haze:{value:scene.fog.color},
    coverage:{value:.13},motion:{value:0},dust:{value:0},flash:{value:0},
    night:{value:0},rugged:{value:0},offset:{value:0}
  };
  const material=new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,uniforms,
    vertexShader:`
      varying vec3 dir;
      void main(){
        dir=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 dir;
      uniform vec3 topColor,haze,sunDir,moonDir;
      uniform float warmth;
      uniform float night,rugged,offset,coverage,motion,dust,flash;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){
        vec2 f=fract(p),i=floor(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      float fbm(vec2 p){
        return .52*noise(p)+.26*noise(p*2.13)+.13*noise(p*4.53)+.065*noise(p*9.13)+.032*noise(p*18.7);
      }
      void main(){
        vec3 v=normalize(dir);
        vec3 col=mix(haze,topColor*1.23,smoothstep(-.08,.52,v.y));
        vec2 uv=v.xz/max(.05,v.y);
        float field=fbm(uv*vec2(.95,1.9)+offset+vec2(motion,.13*motion));
        float cloud=smoothstep(.59-coverage*.55,.92-coverage*.56,field);
        float rim=fbm(uv*vec2(.95,1.9)+offset+vec2(motion,.13*motion)+sunDir.xz*.16);
        vec3 cloudTint=mix(vec3(1.84),haze*(.39+.66*field),coverage);
        cloudTint*=.85+clamp(field-rim,-.22,.22)*1.7;
        cloudTint=mix(cloudTint,cloudTint*vec3(1.65,.67,.36),warmth*.8);
        cloudTint=mix(cloudTint,haze*(.52+field),night)+flash*.46;
        col=mix(col,cloudTint,cloud*smoothstep(.0,.245,v.y)*.94);
        col=mix(col,haze*(.84+field*.22),dust*.72);
        float sun=max(dot(v,sunDir),0.);
        float moon=max(dot(v,moonDir),0.);
        float clear=(1.-coverage*.86)*(1.-cloud*.93);
        vec3 sunlight=mix(vec3(1.,.91,.76),vec3(1.,.39,.09),warmth);
        col+=sunlight*(pow(sun,12.)*warmth*1.2+pow(sun,42.)*.52+pow(sun,370.)*.87+smoothstep(.9995,.9997,sun)*6.)*clear*(1.-night);
        vec2 stars=floor(v.xy*550.);
        float star=step(.998,hash(stars))*smoothstep(.08,.35,v.y);
        col+=vec3(.66,.81,1.)*night*clear*(star+.24*pow(moon,81.)+smoothstep(.9996,.99975,moon)*3.);
        float a=atan(v.x,-v.z);
        if(v.y<(.13+rugged*.36)*.88)for(int i=0;i<3;i++){
          float fi=float(i);
          float ridge=fbm(vec2(a*6.+offset,4.1+fi*6.));
          float h=(.13+rugged*.36)*(ridge-.12)*(1.-fi*.17);
          if(v.y<h) col=mix(haze,topColor*.42, (.26+.17*fi)*smoothstep(-.015,.09,v.y));
        }
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const sky=new T.Mesh(new T.SphereGeometry(610,48,24),material);
  // Let opaque scenery reject hidden fragments before cloud noise runs.
  sky.renderOrder=100;scene.add(sky);
  return uniforms;
}
export function createWorld(scene,lighting,tier=1){
  const beams=new T.SpotLight(0xfff2d5,0,62,.46,.58,1.55);
  scene.add(beams,beams.target);
  const m=resources(tier), chunks=Array.from({length:POOL},()=>makeChunk(scene,m,tier));
  const sky=atmosphere(scene);
  m.foliage.userData.wind={value:new T.Vector2()};
  for(const material of [m.terrain,m.foliage,m.wood.pine,m.wood.oak]){
    material.userData.snow=m.foliage.userData.snow??{value:0};
    material.customProgramCacheKey=()=>material===m.terrain?'terrain':'leaves';
    material.onBeforeCompile=shader=>{
      if(material===m.terrain)sampleRelief(shader);
      if(material!==m.terrain){
        shader.uniforms.breeze=m.foliage.userData.wind;
        shader.vertexShader='uniform vec2 breeze;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
          #include <begin_vertex>
          {
            float sway=sin(breeze.x+instanceMatrix[3].z*.78+instanceMatrix[3].x);
            transformed.x+=sway*position.y*position.y*breeze.y*.038;
          }`);
      }
      shader.uniforms.frost=material.userData.snow;
      shader.fragmentShader='uniform float frost;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        float snowMask=smoothstep(.0,.36,diffuseColor.g*2.+.09);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.77,.86,.94),snowMask*frost);
      `);
    };
  }
  const environment={sky,materials:m,night:0,tunnel:0,beams};
  let path,originX,originY,meters,previous;
  function reset(seed){
    path=route(seed);
    for(const chunk of chunks)chunk.index=null;
    previous=null;
    sky.offset.value=(seed%4096)/4096;
    update(0);
  }
  function setTier(next){
    if((tier===0)!==(next===0))applySurfaces(m,next);
    tier=next;
    for(const chunk of chunks){
      chunk.setTier(next);
      chunk.fill(chunk.index,path);
      chunk.lod(Math.abs(chunk.index*LENGTH-meters+32)-32);
    }
  }
  function update(s,hour=8,heading=0){
    meters=s;originX=path.x(s);originY=path.y(s);
    const index=Math.floor(s/LENGTH);
    if(index!==previous){
      for(let i=index-8;i<index+POOL-8;i++){
        const chunk=chunks[(i%POOL+POOL)%POOL];
        if(chunk.index!==i)chunk.fill(i,path);
        const order=1+(i-index+8)*4;
        for(const mesh of chunk.group.children){
          mesh.renderOrder=order+(mesh===chunk.road.mesh?1:mesh.material===m.terrain?2:0);
        }
      }
      previous=index;
    }
    for(const chunk of chunks){
      const ahead=chunk.index*LENGTH-s;
      chunk.group.position.set(-originX,-originY,3-ahead);
      // Keep a margin for props reaching beyond their chunk and the chase camera.
      const reach=Math.min(scene.fog.far+LENGTH,[300,400,465,465][tier]);
      const facing=Math.cos(heading);
      chunk.group.visible=ahead>-(facing>.6?96:reach+LENGTH)&&ahead<(facing<-.6?96:reach);
      if(chunk.group.visible)chunk.lod(Math.abs(ahead+32)-32);
    }
    const r=path.zone(s);
    const tunnel=r.weight(1)*smoothstep(r.d,249,268)*(1-smoothstep(r.d,435,451));
    sky.topColor.value.copy(r.a.sky).lerp(r.b.sky,r.t);

    sky.rugged.value=lerp(r.a.hill,r.b.hill,r.t)/105;
    scene.fog.color.copy(r.a.haze).lerp(r.b.haze,r.t);
    const day=illuminate(hour,sky,scene.fog);
    const night=day.night;
    beams.intensity=96*night+65*tunnel;
    beams.position.set(0,.88,1);
    beams.target.position.set(0,path.y(s+21)-originY,-18);
    environment.night=night;
    environment.tunnel=tunnel;
    lighting.update(sky,day,tunnel);
  }
  function place(car,ahead,lane,pose){
    const s=meters+ahead;
    if(pose){
      beams.position.set(lane,.88+pose.lift,1);
      const aim=pose.roadYaw+pose.yaw;
      beams.target.position.set(lane-21*Math.sin(aim),pose.lift+21*Math.sin(pose.grade)*Math.cos(pose.yaw),3-21*Math.cos(aim));
    }
    car.position.set(lane+path.x(s)-originX,path.y(s)-originY,3-ahead);
    car.userData.onRamp=!!pose?.onRamp;
    if(pose)car.position.y+=pose.lift;
    car.rotation.set(pose?.grade??path.pitch(s),pose?.roadYaw??path.yaw(s),0,'YXZ');
  }
  // The low-resolution reflection cameras only need the tree silhouettes.
  function reflectionPass(enabled){
    for(const chunk of chunks){
      if(chunk.group.visible)chunk.lod(Math.abs(chunk.index*LENGTH-meters+32)-32,enabled);
    }
  }
  return {reset,update,place,setTier,reflectionPass,chunks,environment,lights:lighting,get route(){return path}};
}
