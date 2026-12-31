import * as T from 'three';

// Periodic finite differences in texture space. The green channel holds
// microsurface roughness, red stores cavity occlusion and blue height.
export function relief(map,strength=1){
  const {width:w,height:h}=map.image;
  const pixels=map.image.getContext('2d').getImageData(0,0,w,h).data;
  const ceiling=map.image.width===512?255:122;
  const normal=new Uint8ClampedArray(w*h*4),packed=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=4*(x+y*w),a=pixels[i],v=Math.min(ceiling,a);
    const dx=Math.min(ceiling,pixels[4*((x+w-1)%w+y*w)])-Math.min(ceiling,pixels[4*((x+1)%w+y*w)]);
    const dy=Math.min(ceiling,pixels[4*(x+(y+1)%h*w)])-Math.min(ceiling,pixels[4*(x+(y+h-1)%h*w)]);
    normal[i]=128+dx*strength;normal[i+1]=128+dy*strength;normal[i+2]=255;normal[i+3]=255;
    packed[i]=200+v*.74;packed[i+1]=ceiling===255?224:a>148?153:143+v*.86;packed[i+2]=v*2;packed[i+3]=255;
  }
  function data(arr){
    const t=new T.DataTexture(new Uint8Array(arr.buffer),w,h);
    t.flipY=true;t.wrapS=t.wrapT=T.RepeatWrapping;
    t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;
    t.generateMipmaps=true;t.anisotropy=4;t.needsUpdate=true;
    return t;
  }
  const packedMap=data(packed);
  return {normalMap:data(normal),roughnessMap:packedMap,aoMap:packedMap};
}
