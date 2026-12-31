import * as T from 'three';
import {RIB} from './barriers.js';
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

export function crag(){
  const g=new T.IcosahedronGeometry(.5,2),p=g.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const n=1+.22*Math.cos(x*12+y*5)*Math.sin(z*7-y*8)+.09*Math.cos(z*23+x*19);
    p.setXYZ(i,x*n+y*.15,y*n,z*n);
  }
  g.deleteAttribute("normal");g.deleteAttribute("uv");
  const stone=mergeVertices(g);stone.computeVertexNormals();
  return stone;
}

export function facade(){
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.35,metalness:.36});
  mat.userData.night={value:0};
  mat.onBeforeCompile=shader=>{
    shader.uniforms.cityNight=mat.userData.night;
    shader.vertexShader='varying vec3 facadePos; varying float windowBand; varying float buildingId;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      windowBand=step(1.5,uv.x);
      facadePos=position*vec3(length(instanceMatrix[0].xyz),instanceMatrix[1].y,length(instanceMatrix[2].xyz));
      buildingId=instanceMatrix[3].x*.113+instanceMatrix[3].z;
    `);
    shader.fragmentShader='varying vec3 facadePos; varying float windowBand; varying float buildingId; uniform float cityNight;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 tile=vec2((abs(normalize(cross(dFdx(facadePos),dFdy(facadePos))).z)>.5?facadePos.x:facadePos.z)/1.48,facadePos.y/3.28);
      vec2 pane=fract(tile);
      vec2 id=floor(tile);
      float room=fract(sin(dot(id,vec2(71.12,21.64))+buildingId)*5432.7);
      float suite=fract(sin(dot(floor(id/vec2(3.,1.)),vec2(3.47,58.4))+buildingId)*7234.);
      float glass=windowBand*smoothstep(.024,.054,min(pane.x,1.-pane.x))*smoothstep(.10,.15,pane.y)*(1.-smoothstep(.82,.88,pane.y));
      float blind=step(pane.y,.55+room*.6);
      float lit=glass*(.33+.67*blind)*step(.77,room*.36+suite*.73);
      vec3 glassTint=vec3(.135,.245,.32)*(.48+room*.31+pane.y*.32);
      diffuseColor.rgb*=mix(vec3(.79),glassTint,glass);
      totalEmissiveRadiance+=lit*mix(vec3(1.,.6,.29),vec3(.53,.8,1.),step(.61,room))*(.06+cityNight*.74)*(.42+.58*room);
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=mix(.71,.19,glass);`);
  };
  return mat;
}

export function guardrail(){
  const ribs=[];
  for(const y of [-.31,.31])ribs.push(new T.BoxGeometry(RIB,.38,1).translate(0,y,0));
  ribs.push(new T.BoxGeometry(.28,.93,1));
  return mergeGeometries(ribs);
}

export function saguaro(){
  const parts=[];
  function stem(path,r){
    const curve=new T.CatmullRomCurve3(path.map(([x,y,z])=>new T.Vector3(x,y,z)));
    const g=new T.TubeGeometry(curve,12,r,20,false);
    const {position,normal}=g.attributes;
    for(let i=0;i<position.count;i++){
      const delta=(i%21)%2?r*.11:0;
      position.setXYZ(i,position.getX(i)+normal.getX(i)*delta,position.getY(i)+normal.getY(i)*delta,position.getZ(i)+normal.getZ(i)*delta);
    }
    g.computeVertexNormals();
    parts.push(g,new T.SphereGeometry(r,10,6).translate(...path.at(-1)));
  }
  stem([[0,0,0],[0,.52,0],[.012,.963,0]],.038);
  stem([[0,.36,0],[-.118,.396,0],[-.158,.497,.018],[-.146,.788,.017]],.029);
  stem([[0,.55,0],[.089,.577,.047],[.131,.626,.055],[.14,.873,.066]],.023);
  stem([[0,.294,0],[.028,.319,-.093],[.03,.388,-.123],[.03,.51,-.126]],.021);
  return mergeGeometries(parts);
}
