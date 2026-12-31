import {Color, MathUtils} from 'three';
import {random} from './random.js';
export {random,seedNumber} from './random.js';

export const LENGTH=64, STEP=2, REGION=1024, BLEND=320;
export const {smoothstep,lerp}=MathUtils;
// Ground, canopy, horizon, zenith, ridge height, tree density.
export const regions=[
  ['Pine forest',0x75804d,0x507958,0xd1e1df,0x357ac1,32,.94],
  ['Mountains',0x877f68,0x53684b,0xe4ebf0,0x447db3,105,.37],
  ['Desert',0xdba16a,0xb18a46,0xffdfb9,0x559fd5,57,.04],
  ['Coastal highway',0x8e965b,0x54704a,0xc9ebee,0x248dd1,64,.29],
  ['Snow valley',0xf0f6ff,0xd9e3e8,0xe8f1fd,0x6496cb,90,.49],
  ['Countryside',0x99a94b,0x537431,0xffe8c7,0x548dbb,19,.23],
  ['Night city outskirts',0x494d50,0x233236,0x424571,0x070d26,16,.08]
].map(([name,soil,leaf,haze,sky,hill,density],id)=>({
  name,id,soil:new Color(soil),leaf:new Color(leaf),haze:new Color(haze),sky:new Color(sky),hill,density
}));
export function route(seed) {
  const rng=random(seed), phases=Array.from({length:6},()=>rng()*Math.PI*2);
  const order=regions.slice();
  for(let i=6;i>1;i--){
    const j=1+Math.floor(rng()*i);
    [order[i],order[j]]=[order[j],order[i]];
  }
  const at=i=>order[(i%7+7)%7];
  function zone(s){
    const i=Math.floor(s/REGION), d=s-i*REGION;
    const a=at(i), b=at(i+1), t=smoothstep(d,REGION-BLEND,REGION);
    const weight=id=>(a.id===id?1-t:0)+(b.id===id?t:0);
    return {a,b,t,d,weight};
  }
  // Continuous derivatives. Gentle bends leave cornering grip at motorway speeds.
  const x=s=>19*Math.sin(s/196+phases[0])+4.5*Math.sin(s/116+phases[1])+13*Math.sin(s/310+phases[5]);
  const y=s=>6*Math.sin(s/150+phases[2])+1.2*Math.sin(s/80+phases[3]);
  const yaw=s=>-Math.atan((x(s+1)-x(s-1))/2);
  const curvature=s=>(yaw(s-1)-yaw(s+1))*.5*Math.cos(yaw(s));
  const pitch=s=>Math.atan((y(s+1)-y(s-1))/2*Math.cos(yaw(s)));
  const deck=s=>smoothstep(zone(s).d,160,256)*(1-smoothstep(zone(s).d,448,544));
  function height(s,u) {
    const r=Math.abs(u), z=zone(s);
    const bridge=z.weight(3)*deck(s);
    const valley=bridge*smoothstep(r,7,12);
    const rise=lerp(z.a.hill,z.b.hill,z.t);
    const h=.52+.21*Math.sin(s*.024+r*.061+phases[4])+.17*Math.sin(s*.049-u*.081+phases[5])+.1*Math.sin(s*.115+u*.19);
    const slope=rise*h*smoothstep(r,8,158)+Math.sin(s*.22+u)*Math.min(1,(r-7)*.06);
    const portal=z.weight(1)*smoothstep(z.d,198,256)*(1-smoothstep(z.d,448,506));
    const bank=portal*smoothstep(r,7,10)*(1-smoothstep(r,13,65))*(15+h*7);
    const lot=lerp(slope+bank,.025,z.weight(6)*(1-smoothstep(r,56,98)));
    return lerp(lot,-14-y(s),(u>0?z.weight(3):valley)*smoothstep(r,7,18));
  }
  return {x,y,yaw,pitch,curvature,zone,height,seed,order};
}
