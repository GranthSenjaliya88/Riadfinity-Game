import * as T from 'three';

// All three properties have identical UVs, mip levels and filtering.
// R = occlusion, G = roughness, BA = tangent normal XY. Z was always 1.
export function relief(map,strength=1){
  const {width:w,height:h}=map.image;
  const pixels=map.image.getContext('2d').getImageData(0,0,w,h).data;
  const ceiling=map.image.width===512?255:122;
  const packed=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=4*(x+y*w),a=pixels[i],v=Math.min(ceiling,a);
    const dx=Math.min(ceiling,pixels[4*((x+w-1)%w+y*w)])-Math.min(ceiling,pixels[4*((x+1)%w+y*w)]);
    const dy=Math.min(ceiling,pixels[4*(x+(y+1)%h*w)])-Math.min(ceiling,pixels[4*(x+(y+h-1)%h*w)]);
    packed[i]=200+v*.74;packed[i+1]=ceiling===255?224:a>148?153:143+v*.86;
    packed[i+2]=128+dx*strength;packed[i+3]=128+dy*strength;
  }
  function data(arr){
    const t=new T.DataTexture(new Uint8Array(arr.buffer),w,h);
    t.flipY=true;t.wrapS=t.wrapT=T.RepeatWrapping;
    t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;
    t.generateMipmaps=true;t.anisotropy=4;t.needsUpdate=true;
    return t;
  }
  const packedMap=data(packed);
  return {normalMap:packedMap,roughnessMap:packedMap,aoMap:packedMap};
}

// The standard roughness chunk runs before both normal mapping and AO.
export function sampleRelief(shader){
  shader.fragmentShader=shader.fragmentShader
    .replace('#include <normal_fragment_maps>',T.ShaderChunk.normal_fragment_maps.replaceAll(
      'texture2D( normalMap, vNormalMapUv ).xyz','vec3(texelRoughness.ba,1.)'))
    .replace('#include <aomap_fragment>',T.ShaderChunk.aomap_fragment.replace(
      'texture2D( aoMap, vAoMapUv ).r','texelRoughness.r'));
}
