import {MeshoptSimplifier as reducer} from 'meshoptimizer/simplifier';

// Keep separate primitive boundaries for glass, paint and trim. Only
// collapse to existing vertices, so UVs, normals and seams stay attached.
export async function reduceFleet(parts){
  await reducer.ready;
  const total=parts.reduce((sum,p)=>sum+p.index.length/3,0);
  const shell=parts.reduce((sum,p)=>sum+(p.wheel?0:p.index.length/3),0);
  const levels=[[],[],[],[],[]];
  for(const {index,exterior,p,n,wheel,role} of parts){
    let a=Uint32Array.from(index);
    for(let lod=0;lod<5;lod++){
      if(lod>=2&&(wheel||role==='lens'||role==='lens_red'||role==='mapped'&&index.length<60)){
        levels[lod].push(null);
        continue;
      }
      if(lod===2&&exterior)a=Uint32Array.from(exterior);
      const fraction=lod<2?[38000,12200][lod]/total:[0,0,4200,1460,810][lod]/shell;
      // The dense sedan donor spends almost half its faces on cabin trim.
      // Keep the stamped door creases continuous under moving reflections.
      let factor=1;
      if(lod>=2)factor=role==='glass'?2.5:role==='trim'?.62:1;
      else if(total>100000)factor=wheel?.76:role==='paint'?1.79:role==='glass'?1.55:role==='trim'?.67:1;
      const target=3*Math.max(6,Math.floor(index.length*fraction*factor/3));
      const weight=role==='paint'&&lod===0?.085:[.052,.031,.019,.014,.012][lod];
      if(a.length>target){
        const [next]=reducer.simplifyWithAttributes(a,p,3,n,3,[weight,weight,weight],null,target,
          [.0028,.011,.029,.058,.095][lod],['Permissive','Prune']);
        if(next.length)a=next;
      }
      levels[lod].push(a.slice());
    }
  }
  return levels;
}
