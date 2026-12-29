import {illuminate} from './daylight.js';
import * as T from 'three';
import {LENGTH,STEP,route,random,lerp,smoothstep} from './route.js';
import {atlas,surfaces} from './textures.js';

const ROWS=LENGTH/STEP+1, POOL=10;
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
  function commit(){
    for(const a of Object.values(attrs))a.needsUpdate=true;
    g.computeVertexNormals();g.computeBoundingSphere();
  }
  return {mesh,vertex,commit,attrs};
}
function batch(group,geometry,material,limit,shadow=false){
  const mesh=new T.InstancedMesh(geometry,material,limit);
  mesh.castShadow=shadow;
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
function resources(){
  const {asphalt,ground,windows}=surfaces(), sheet=atlas();
  const surface=map=>new T.MeshLambertMaterial({map,vertexColors:true,side:T.DoubleSide});
  const foliage=new T.MeshLambertMaterial({map:sheet,alphaTest:.38,side:T.DoubleSide});
  return {
    road:surface(asphalt), terrain:surface(ground), concrete:surface(ground),
    cube:new T.BoxGeometry(), boulder:new T.DodecahedronGeometry(.5,0),
    lit:new T.MeshLambertMaterial(), street:new T.MeshBasicMaterial(),glow:new T.MeshBasicMaterial(),
    tower:new T.MeshBasicMaterial({map:windows}), foliage,
    cards:[0,1,2,3].map(sprite),
    water:new T.MeshPhongMaterial({color:0x217e9e,shininess:64,side:T.DoubleSide})
  };
}
function makeChunk(scene,m){
  const group=new T.Group();scene.add(group);
  const road=strip(2,m.road), terrain=[strip(banks.length,m.terrain),strip(banks.length,m.terrain)];
  road.mesh.receiveShadow=true;
  terrain.forEach(t=>t.mesh.receiveShadow=true);
  const tunnel=strip(13,m.concrete), roof=strip(19,m.terrain), ocean=strip(2,m.water);
  group.add(roof.mesh,...[road,...terrain,tunnel,ocean].map(s=>s.mesh));
  const blocks=batch(group,m.cube,m.lit,220,true), lights=batch(group,m.cube,m.glow,64);
  const rocks=batch(group,m.boulder,m.lit,92,true), city=batch(group,m.cube,m.tower,32);
  const [pine,oak,grass,sign]=m.cards.map((g,i)=>batch(group,g,m.foliage,[320,320,260,2][i],i<2));
  const street=batch(group,m.cube,m.street,2);
  const batches=[street,blocks,lights,rocks,city,pine,oak,grass,sign];
  const heights=new Float64Array(2*ROWS*banks.length);
  // Interpolate the exact triangle under each prop, including on steep banks.
  function ground(side,k,t,j,f){
    const i=(side*ROWS+k)*banks.length+j, b=i+banks.length;
    return f+t<1 ? heights[i]*(1-f-t)+heights[i+1]*f+heights[b]*t :
      heights[b+1]*(f+t-1)+heights[i+1]*(1-t)+heights[b]*(1-f);
  }
  const chunk={bulbs:[],group,road,index:null,fill,lod};
  let nearPines=0,nearOaks=0;
  function lod(distance){
    grass.mesh.visible=distance<132;
    pine.mesh.count=distance<210?nearPines:Math.ceil(nearPines/2);
    oak.mesh.count=distance<210?nearOaks:Math.ceil(nearOaks/2);
    rocks.mesh.visible=distance<285;
  }
  function fill(index,path){
    chunk.index=index;chunk.bulbs.length=0;
    const start=index*LENGTH, rand=random(path.seed^Math.imul(index,1597334677));
    for(const add of batches)add.mesh.count=0;
    const area=path.zone(start+32);
    const bore=area.a.id===1&&area.d>=256&&area.d<448;
    const bridge=area.a.id===3&&area.d>=256&&area.d<448;
    roof.mesh.visible=tunnel.mesh.visible=bore;
    ocean.mesh.visible=area.weight(3)>0;
    const width=banks.length;
    for(let k=0;k<ROWS;k++){
      const d=k*STEP,s=start+d,x=path.x(s),y=path.y(s),r=path.zone(s);
      const dark=1-.51*r.weight(1)*smoothstep(r.d,251,263)*(1-smoothstep(r.d,441,451));
      for(let side=0;side<2;side++){
        const dir=side*2-1;
        road.vertex(2*k+side,x+dir*7,y+.04,-d,side,d/32,color.copy(asphaltColor).multiplyScalar(dark));
        ocean.vertex(2*k+side,x+(side?420:-22),-12,-d,side,d/32,asphaltColor);
        for(let j=0;j<width;j++){
          const u=banks[j]*dir;
          const h=j===0 ? .04 : path.height(s,u);
          heights[(side*ROWS+k)*width+j]=y+h;
          color.copy(r.a.soil).lerp(r.b.soil,r.t);
          const cliff=smoothstep(Math.abs(u),19,85)*r.weight(1);
          color.lerp(stone,cliff).multiplyScalar(.72+.23*Math.sin(.16*s+u*.34)+.14*Math.cos(u*.52-s*.11));
          if(!j)color.lerp(stone,.7);
          terrain[side].vertex(k*width+j,x+u,y+h,-d,u/8,d/8,color);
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
      for(const dir of [-1,1]){
        const bx=x+dir*6.65;
        if(k%2===0){
          blocks(bx,y+.42,-d,.13,.91,.14,0x737d84,yaw,pitch);
          lights(bx-dir*.09,y+.83,-d,.09,.11,.12,dir===1?0xffdfae:0xffbb43);
        }
        const dx=path.x(s+STEP)-x,dy=path.y(s+STEP)-y;
        blocks(bx+dx/2,y+.74+dy/2,-d-1,.15,.26,Math.hypot(STEP,dx,dy)+.018,0xb2bbc0,yaw,pitch);
        if(bridge&&k%8===0)blocks(x+dir*5,y-10,-d,1.4,20,2,0x8a9090);
        if(bore&&k%4===0)lights(x+dir*4,y+7.13,-d,.32,.15,3,0xffe5b6,yaw,pitch);
      }
      if(!bore&&(k===8||(k===24&&r.weight(6)>.3))){
        const dir=k===8?1:-1;
        blocks(x+dir*6.88,y+4,-d,.13,8,.13,0x505659);
        blocks(x+dir*5.7,y+8,-d,2.48,.115,.13,0x565c60);
        chunk.bulbs.push(new T.Vector3(x+dir*4.68,y+7.77,-d));
        street(x+dir*4.68,y+7.89,-d,.87,.13,.32,0xffe9bd);
      }
      if(!bore&&k===19&&index%3===0){
        blocks(x+6.78,y+1.6,-d,.095,3.2,.095,0x81878b);
        sign(x+6.78,y+1.1,-d,1.74,3.1,1,0xffffff,yaw);
      }
    }
    for(const s of [road,...terrain,ocean])s.commit();
    if(bore){
      tunnel.commit();roof.commit();
      // A stepped stone headwall encloses the arch at either end.
      if(area.d<320||area.d>384){
        const front=area.d<320, z=front?0:-LENGTH, s=start-z;
        for(let i=-16;i<=16;i++){
          const u=i*.55, bottom=Math.abs(u)>7.95?-1:9*Math.sqrt(Math.max(0,1-(Math.max(0,Math.abs(u)-.29)/7.65)**2))-.4;
          const top=18.5+Math.sin(s*.1)+Math.cos(s*.14+u*.5)*.65;
          blocks(path.x(s)+u,path.y(s)+(bottom+top)/2,z+(front?-.55:.55),.555,top-bottom,1.15,i%3?0x706960:0x797369);
        }
      }
    }
    // Scatter on triangulated banks. Keep a single front card for far LOD.
    const crosses=[];
    let cacti=0;
    for(let i=0;i<328;i++){
      const side=i%2,dir=side*2-1,d=rand()*LENGTH,s=start+d;
      const r=path.zone(s), type=rand()<r.t?r.b:r.a;
      const small=i<126,rock=i>=126&&i<184;
      const j=small?1+Math.floor(rand()*4):2+Math.floor(rand()**1.5*10);
      const f=rand(),u=dir*lerp(banks[j],banks[j+1],f);
      if((side&&r.weight(3)>.18)||(r.weight(3)>.5&&r.d>160&&r.d<544)||bore)continue;
      const k=Math.floor(d/STEP),t=d/STEP-k;
      const x=lerp(path.x(start+k*STEP),path.x(start+(k+1)*STEP),t)+u;
      const y=ground(side,k,t,j,f);
      if(small){
        if(type.id!==4&&type.id!==6&&!(r.weight(1)>.5&&r.d>195&&r.d<515))grass(x,y-.09,-d,.55+rand(),.23+rand()*.54,1,type.soil,rand()-.5);
      }else if(rock){
        const size=Math.min(Math.abs(u)-7,.5+rand()*(type.id===2||type.id===1?5:1.7));
        rocks(x,y,-d,size,size*(.5+rand()),size*.87,type.id===2?sand:type.id===4?0xdbe3ed:stone,rand()*3);
      }else if(rand()<type.density){
        if(type.id===2){
          if(cacti++<8){
            const h=1.6+rand()*2.1;
            blocks(x,y+h/2-.18,-d,.26,h,.26,0x506744);
            for(const arm of [-1,1]){
              const level=y+h*(.27+rand()*.27);
              blocks(x+arm*.24,level,-d,.48,.14,.16,0x566e48);
              blocks(x+arm*.47,level+.31,-d,.16,.76,.16,0x566e48);
            }
          }
          continue;
        }
        const tree=type.id===5||type.id===3||type.id===6?oak:pine;
        const h=(tree===oak?5:8)*(1+rand()*1.24),w=h*(tree===oak?.78:.44);
        const tint=color.copy(type.leaf).multiplyScalar(.7+rand()*.86).getHex();
        tree(x,y-.38,-d,w,h,1,tint);
        crosses.push([tree,x,y-.38,-d,w,h,tint]);
      }
    }
    nearPines=pine.mesh.count;nearOaks=oak.mesh.count;
    for(const [tree,x,y,z,w,h,tint] of crosses)tree(x,y,z,w,h,1,tint,Math.PI/2);
    for(let i=0;i<16;i++){
      const side=i%2,d=4+Math.floor(i/2)*8,s=start+d,r=path.zone(s);
      if(r.weight(6)===0)continue;
      const j=5+Math.floor(rand()*5),u=banks[j]*(side?1:-1);
      const h=(12+rand()*65)*r.weight(6);
      city(path.x(s)+u,ground(side,d/STEP,0,j,0)+h/2-4,-d,9+rand()*9,h+8,7,0xffffff);
    }
    for(const {mesh} of batches){
      mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
      mesh.computeBoundingSphere();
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
        vec3 col=mix(haze,topColor,smoothstep(-.04,.5,v.y));
        vec2 uv=v.xz/max(.05,v.y);
        float field=fbm(uv*vec2(.95,1.9)+offset+vec2(motion,.13*motion));
        float cloud=smoothstep(.59-coverage*.55,.92-coverage*.56,field);
        vec3 cloudTint=mix(vec3(1.48),haze*(.43+.65*field),coverage);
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
        for(int i=0;i<3;i++){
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
  sky.renderOrder=-10;scene.add(sky);
  return uniforms;
}
export function createWorld(scene,lighting){
  const beams=new T.SpotLight(0xfff2d5,0,62,.46,.58,1.55);
  scene.add(beams,beams.target);
  const m=resources(), chunks=Array.from({length:POOL},()=>makeChunk(scene,m));
  const sky=atmosphere(scene);
  for(const material of [m.terrain,m.foliage]){
    material.userData.snow={value:0};
    material.onBeforeCompile=shader=>{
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
  function update(s,hour=8){
    meters=s;originX=path.x(s);originY=path.y(s);
    const index=Math.floor(s/LENGTH);
    if(index!==previous){
      for(let i=index-1;i<index+POOL-1;i++){
        const chunk=chunks[(i%POOL+POOL)%POOL];
        if(chunk.index!==i)chunk.fill(i,path);
      }
      previous=index;
    }
    for(const chunk of chunks){
      const ahead=chunk.index*LENGTH-s;
      chunk.group.position.set(-originX,-originY,3-ahead);
      chunk.group.visible=ahead>-82&&ahead<465;
      chunk.lod(ahead);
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
  function place(car,ahead,lane){
    const s=meters+ahead;
    if(ahead===0){beams.position.x=lane;beams.target.position.x=path.x(s+21)-originX+lane;}
    car.position.set(lane+path.x(s)-originX,path.y(s)-originY,3-ahead);
    car.rotation.set(path.pitch(s),path.yaw(s),0,'YXZ');
  }
  return {reset,update,place,chunks,environment,lights:lighting,get route(){return path}};
}
