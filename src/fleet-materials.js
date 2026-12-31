import * as T from 'three';

// One registration sheet for the pool. Last row contains glazing with
// baked seat silhouettes, used below the resolution of the real cabin.
export function fleetMaps(renderer){
  const canvas=document.createElement('canvas');
  canvas.width=2048;canvas.height=1024;
  const ctx=canvas.getContext('2d');
  for(let i=0;i<80;i++){
    ctx.save();ctx.translate(256*(i%8),80*Math.floor(i/8));
    ctx.fillStyle='#13191f';ctx.fillRect(0,0,256,80);
    ctx.fillStyle='#ebeadd';ctx.fillRect(4,8,248,64);
    ctx.fillStyle=i%3===0?'#154574':'#153855';ctx.fillRect(4,8,25,64);
    ctx.textAlign='center';ctx.font='bold 43px monospace';ctx.fillStyle='#191f26';
    ctx.fillText('RF '+(1328+i*317),139,56);
    ctx.fillStyle='#d2d8e0';ctx.font='bold 14px sans-serif';ctx.fillText('R',16,52);
    ctx.restore();
  }
  const tint=ctx.createLinearGradient(0,800,0,1024);
  tint.addColorStop(0,'#40505a');tint.addColorStop(.62,'#233039');tint.addColorStop(1,'#101419');
  ctx.fillStyle=tint;ctx.fillRect(0,800,512,224);
  ctx.fillStyle='#141a21';
  for(const x of [130,382]){
    ctx.beginPath();ctx.roundRect(x-49,886,98,73,19);ctx.fill();
    ctx.fillRect(x-7,952,14,30);
    ctx.beginPath();ctx.roundRect(x-72,968,144,90,26);ctx.fill();
  }
  // Original fleet markings. Two ribbons share the unused end of the sheet.
  for(let i=0;i<2;i++){
    ctx.save();ctx.translate(512+i*768,800);
    ctx.fillStyle=i?'#003d56':'#162744';ctx.fillRect(0,0,768,224);
    ctx.fillStyle=i?'#6ee2d0':'#ff9a39';
    for(let j=0;j<3;j++){
      ctx.beginPath();ctx.moveTo(38+j*50,174);ctx.lineTo(98+j*50,50);
      ctx.lineTo(133+j*50,50);ctx.lineTo(73+j*50,174);ctx.fill();
    }
    ctx.fillRect(0,200,768,24);
    ctx.font='italic bold 76px Arial';ctx.textAlign='left';ctx.fillStyle='#fafaf3';
    ctx.fillText(i?'WESTLINK':'NORTHLINE',274,139,455);
    ctx.restore();
  }
  const atlas=new T.CanvasTexture(canvas);
  atlas.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
  atlas.colorSpace=T.SRGBColorSpace;

  // Tangent-space normal map for longitudinal grooves and swept tread blocks.
  const data=new Uint8Array(128*512*4);
  for(let y=0;y<512;y++)for(let x=0;x<128;x++){
    const u=x/128-.5,v=y/512;
    const groove=Math.sin(u*Math.PI*10),block=Math.sin((v*56+Math.abs(u)*3)*Math.PI*2);
    const dx=groove**9*.46,dy=block**7*.36;
    data.set([128+125*dx,128+125*dy,128+125*Math.sqrt(1-dx*dx-dy*dy),255],4*(y*128+x));
  }
  const tread=new T.DataTexture(data,128,512);
  tread.wrapS=tread.wrapT=T.RepeatWrapping;
  tread.generateMipmaps=true;tread.minFilter=T.LinearMipmapLinearFilter;
  tread.magFilter=T.LinearFilter;tread.anisotropy=atlas.anisotropy;tread.needsUpdate=true;
  return {atlas,tread};
}

const finishes=[
  // Metallic, gloss, pearl, satin matte, road-worn
  [.52,.255,.94,.115],[.21,.27,.96,.1],[.38,.3,1,.145],
  [.26,.52,.24,.36],[.29,.41,.53,.24]
];

// The road beam is a single spotlight positioned just ahead of the player.
// Attenuate its near field on bodywork to avoid a saturated disc at the source.
function beamResponse(shader){
  const spot='getSpotLightInfo( spotLight, geometryPosition, directLight );';
  shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_begin>',
    T.ShaderChunk.lights_fragment_begin.replace(spot,spot+`
      directLight.color*=.006+.994*smoothstep(.8,10.,length(spotLight.position-geometryPosition));
    `));
}

// Keep the same decal coordinates through the handover to a batched shell.
const livery=`
void livery(inout vec3 paintColor,vec3 panelPoint,vec2 marking){
  if(marking.x>0.){
    float side=abs(panelPoint.x);
    bool bus=marking.x==5.;
    vec2 logo=vec2(-sign(panelPoint.x)*(panelPoint.z-(bus?0.:.85)),panelPoint.y-(bus?.94:1.53));
    logo=logo/(bus?vec2(1.64,.45):vec2(2.32,.65))+.5;
    if(marking.x==7.){
      if(side>.78&&abs(panelPoint.y-.916)<.045){
        float check=mod(floor(panelPoint.y*22.)+floor(panelPoint.z*22.),2.);
        paintColor=vec3(mix(.018+.69*check,.27,smoothstep(.025,.09,fwidth(panelPoint.z))));
      }
    }else if(side>(bus?1.:.84)&&all(greaterThan(logo,vec2(0.)))&&all(lessThan(logo,vec2(1.)))){
      paintColor=texture2D(details,(vec2(514.+marking.y*768.,2.)+logo*vec2(764.,220.))/vec2(2048.,1024.)).rgb;
    }
  }
}
`;

const coverage=`
  // Complementary, stationary screen-space masks cover exactly one LOD.
  if(abs(coverage)<1.){
    float noise=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    if(coverage>=0. ? noise>=coverage : noise<1.+coverage) discard;
  }
`;

function dissolve(m,state){
  const compile=m.onBeforeCompile;
  m.customProgramCacheKey=()=> 'traffic-fade-'+m.type;
  m.onBeforeCompile=(shader,r)=>{
    compile.call(m,shader,r);
    beamResponse(shader);
    shader.uniforms.coverage=state;
    shader.fragmentShader='uniform float coverage;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',
      '#include <clipping_planes_fragment>\n'+coverage);
  };
  return m;
}

export function appearance(d,env,lod,fade,maps){
  const [metal,base,coat,rough]=finishes[d.finish];
  const marking=[3,5,7].includes(d.type)?d.type:0;
  d.coatStyle??=new T.Vector4(marking,d.style%2,metal,base);
  const glass=new T.MeshStandardMaterial({
    color:[0x293941,0x314047,0x273738][d.style%3],envMap:env,roughness:.108,
    metalness:.21,transparent:true,opacity:.56+.055*(d.style%4),depthWrite:false
  });
  glass.userData.localReflection=true;
  dissolve(glass,fade);
  d.reflect?.(glass);
  const paint=[];
  const trim=surfaceMaterial(maps,env,d,fade,lod);
  const wheel=lod===0?surfaceMaterial(maps,env,d,fade,lod,true):trim;
  function make({role,source,pivot}){
    if(role==='trim')return pivot?wheel:trim;
    if(role==='glass')return glass;
    if(role==='paint'){
      const m=new T.MeshPhysicalMaterial({
        color:d.color,metalness:metal,roughness:base,clearcoat:coat,
        clearcoatRoughness:rough,aoMap:source.aoMap,aoMapIntensity:.68,
        side:T.DoubleSide,envMap:env
      });
      m.userData.localReflection=true;
      m.customProgramCacheKey=()=> 'traffic-enamel-'+lod;
      m.onBeforeCompile=shader=>{
        beamResponse(shader);
        shader.uniforms.coverage=fade;
        shader.uniforms.wetness=d.wetness;
        shader.uniforms.soil={value:.025*(d.style%5)+(d.finish===4?.12:0)};
        shader.uniforms.pearl={value:d.finish===2?1:0};
        shader.uniforms.details={value:maps.atlas};
        shader.uniforms.marking={value:new T.Vector2(marking,d.style%2)};
        shader.vertexShader='varying vec3 panelPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\npanelPoint=position;');
        shader.fragmentShader='varying vec3 panelPoint;uniform sampler2D details; uniform vec2 marking;uniform float coverage,wetness,soil,pearl;\n'+livery+shader.fragmentShader
          .replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\n'+coverage)
          .replace('#include <color_fragment>',`
            float sill=1.-smoothstep(.2,.8,panelPoint.y);
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.14,.12,.095),soil*sill*(1.-.64*wetness));
            diffuseColor.rgb*=1.-.13*sill;
            livery(diffuseColor.rgb,panelPoint,marking);
          `)
          .replace('#include <normal_fragment_maps>',`
            float pearlEdge=1.-abs(dot(normalize(vViewPosition),normal));
            diffuseColor.rgb+=pearl*pearlEdge*vec3(.016,.023,.038);
            ${lod===0?`
            vec2 cell=(panelPoint.xy+panelPoint.z*vec2(.84,-.62))*87.;
            vec2 p=fract(cell)-.5;
            float grit=fract(sin(dot(floor(cell),vec2(47.2,11.7)))*4276.);
            float visibleGrain=1.-smoothstep(.18,.8,length(fwidth(cell)));
            roughnessFactor+=.04*(grit-.5)*visibleGrain;
            float bead=(1.-smoothstep(.045,.18,length(p)))*step(.59,grit)*wetness*visibleGrain;
            normal=normalize(normal+vec3(p*bead*2.,0.));
            `:''}
          `).replace('#include <opaque_fragment>',`
            #ifdef USE_ENVMAP
            vec3 reflected=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
            float horizon=smoothstep(-.055,.12,reflected.y)*(1.-smoothstep(.13,.53,reflected.y));
            outgoingLight+=envMapIntensity*horizon*(.12+.32*pearlEdge)*vec3(.74,.85,1.)*(1.-roughnessFactor);
            #endif
            #include <opaque_fragment>
          `);
      };
      d.reflect?.(m);
      paint.push(m);
      return m;
    }
    if(role==='lens'||role==='lens_red'){
      const red=role==='lens_red';
      return dissolve(new T.MeshStandardMaterial({envMap:env,color:red?0x97040d:0xc7dde9,
        metalness:.23,roughness:.14,transparent:true,depthWrite:false,opacity:red?.38:.19}),fade);
    }
    const material=source.clone();
    material.envMap=env;
    if(material.map)material.map.anisotropy=maps.atlas.anisotropy;
    if(source.name.startsWith('tow-truck'))material.color.set(d.color).lerp(new T.Color(0xffffff),.34);
    return dissolve(material,fade);
  }
  function weather(wet,cloud){
    for(const m of paint){
      m.clearcoat=T.MathUtils.lerp(coat,1,wet);
      m.clearcoatRoughness=(rough+.07*cloud)*(1-.55*wet);
      m.roughness=base*(1-.4*wet);
    }
    glass.roughness=.096+.06*cloud-.045*wet;
  }
  return {make,trim,weather};
}

// Surface codes are constant over a triangle. Avoid one material submission
// per lens, insert, hub, tyre and lamp. The same shader drives far instances.
export function surfaceMaterial(maps,env,d=null,fade=null,lod=2,wheel=false){
  const far=!d;
  const mat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,envMap:env});
  if(far)mat.userData.wetness={value:0};
  if(wheel)mat.normalMap=maps.tread;
  // Retain the shader sampler as a material resource for scene retirement.
  mat.trafficAtlas=maps.atlas;
  mat.customProgramCacheKey=()=> 'road-surfaces-'+(far?'far':wheel?'wheel':'near');
  mat.onBeforeCompile=shader=>{
    beamResponse(shader);
    shader.uniforms.details={value:maps.atlas};
    if(far)shader.uniforms.wetness=mat.userData.wetness;
    if(d){
      shader.uniforms.lampState={value:d.lampState};
      shader.uniforms.paintID={value:d.paintID};
      shader.uniforms.fadeValue=fade;
      shader.uniforms.wheelTone={value:[1,.3,.74,.49][d.style%4]};
    }
    shader.vertexShader=`
      attribute vec3 finish;
      ${far?'attribute vec3 hub; attribute vec4 lampState,paintID,wheelPose,coatStyle; flat varying vec4 style; attribute float fadeValue;':'uniform vec4 lampState,paintID; uniform float fadeValue;'}
      flat varying vec3 surface;
      flat varying vec4 powerState,bodyTint;
      flat varying float coverage;
      varying vec2 texCoord;
      varying vec3 localPoint;
    `+shader.vertexShader.replace('#include <beginnormal_vertex>',`
      #include <beginnormal_vertex>
      ${far?`
        mat2 spin,turn;
        if(hub.y>0.){
          float roll=hub.z<0.?wheelPose.x:wheelPose.y;
          float steer=hub.z<0.?(hub.x<0.?wheelPose.z:wheelPose.w):0.;
          spin=mat2(cos(roll),sin(roll),-sin(roll),cos(roll));
          turn=mat2(cos(steer),-sin(steer),sin(steer),cos(steer));
          objectNormal.yz=spin*objectNormal.yz;
          objectNormal.xz=turn*objectNormal.xz;
        }
      `:''}
    `).replace('#include <begin_vertex>',`
      #include <begin_vertex>
      texCoord=uv;
      surface=finish;powerState=lampState;bodyTint=paintID;coverage=fadeValue;
      localPoint=position;
      ${far?`
        style=coatStyle;
        if(hub.y>0.){
          transformed-=hub;
          transformed.yz=spin*transformed.yz;
          transformed.xz=turn*transformed.xz;
          transformed+=hub;
        }
        if(finish.z==1.||finish.z==2.){
          float size=clamp(length((modelViewMatrix*instanceMatrix)[3].xyz)/80.,1.,2.6);
          transformed.y+=(uv.y-.5)*.078*(size-1.);
        }
      `:''}
    `);
    shader.fragmentShader=`
      flat varying vec3 surface;
      flat varying vec4 powerState,bodyTint;
      flat varying float coverage;
      varying vec2 texCoord;
      varying vec3 localPoint;
      uniform sampler2D details;
      ${far?'flat varying vec4 style; uniform float wetness;'+livery:'uniform float wheelTone;'}
    `+shader.fragmentShader.replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\n'+coverage)
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        float code=surface.z;
        ${far?`
          if(code==8.){
            diffuseColor.rgb=bodyTint.rgb*(1.-.13*(1.-smoothstep(.2,.8,localPoint.y)));
            livery(diffuseColor.rgb,localPoint,style.xy);
          }
          if(code==12.)diffuseColor.rgb=texture2D(details,texCoord).rgb;
          if(code==14.){
            vec2 pos=texCoord-.5;
            float spokes=cos(atan(pos.y,pos.x)*6.);
            diffuseColor.rgb*=mix(.64,1.,smoothstep(-.8,.2,spokes));
          }
          if(code==15.){
            float steel=step(localPoint.y,.77)+step(.5,localPoint.z)*step(1.45,localPoint.y);
            diffuseColor.rgb=mix(mix(bodyTint.rgb,vec3(1.),.34)*.62,vec3(.07),min(1.,steel));
          }
        `:'if(code==6.)diffuseColor.rgb*=wheelTone;'}
        if(code==11.){
          vec2 start=vec2(mod(bodyTint.w,8.)*256.,floor(bodyTint.w/8.)*80.);
          vec2 at=(start+vec2(1.,5.)+vec2(texCoord.x,1.-texCoord.y)*vec2(254.,70.))/vec2(2048.,1024.);
          diffuseColor.rgb=texture2D(details,vec2(at.x,1.-at.y)).rgb;
          totalEmissiveRadiance+=diffuseColor.rgb*(.04+.045*powerState.x);
        }
      `)
      .replace('#include <roughnessmap_fragment>',`
        float roughnessFactor=clamp(surface.x,.085,1.);
        ${far?'if(code==8.)roughnessFactor=style.w*(1.-.4*wetness);':''}
      `)
      .replace('#include <metalnessmap_fragment>',`
        float metalnessFactor=surface.y;
        ${far?'if(code==8.)metalnessFactor=style.z;':''}
      `)
      .replace('#include <normal_fragment_maps>',wheel?`
        if(code==5.){
          #include <normal_fragment_maps>
        }
      `:'')
      .replace('#include <emissivemap_fragment>',`
        if(code==4.)totalEmissiveRadiance=vec3(.43,.29,.09)*powerState.x;
        if(code==3.)totalEmissiveRadiance=vec3(.043,.0004,.0003)*powerState.y;
        if(code==2.)totalEmissiveRadiance=vec3(1.,.009,.002)*powerState.y;
        if(code==1.)totalEmissiveRadiance=vec3(1.,.93,.82)*powerState.x;
        ${far?`
          if((code==1.||code==2.)&&sign(localPoint.x)*powerState.z>.5)
            totalEmissiveRadiance=vec3(3.,.69,.012);
        `:''}
        if(code==9.)totalEmissiveRadiance=vec3(.87,.94,1.)*(.69+.42*powerState.x);
        if(code==7.&&sign(localPoint.x)*powerState.z>.5)totalEmissiveRadiance=vec3(5.,1.12,.015);
        if(code==10.)totalEmissiveRadiance=vec3(1.,.97,.86)*powerState.w;
      `);
  };
  return mat;
}
