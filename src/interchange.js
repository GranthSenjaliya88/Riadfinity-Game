import {LENGTH,REGION,STEP,smoothstep,lerp} from './route.js';
import {DIVIDE,crossover} from './pavement.js';
import {surface} from './dynamics.js';

// Highway distance is the shared longitudinal coordinate for both roads.
// The fork and merge have parallel tangents, so switching road frames
// preserves the car's position and heading, including when reversing.
export const FORK=120;
const apex=68,reach=14.25,half=4.35/2;
export function junction(path,s){
  const zone=path.zone(s);
  if(![0,5,2].includes(zone.a.id))return null;
  const center=s-zone.d+224,dist=Math.abs(s-center),side=s<center?1:-1;
  const end=side>0?170:194;
  if(dist>end)return null;
  const taper=smoothstep(end-dist,0,side>0?34:42);
  const width=2*half*taper;
  const split=dist<FORK;
  // The bridge sweeps over all three lanes, with no gap at its crown.
  const across=dist<=apex?reach*Math.sin(Math.PI*.5*dist/apex):
    lerp(5.55+half,reach,.5-.5*Math.cos(Math.PI*Math.max(0,FORK-dist)/(FORK-apex)));
  const offset=side*(split?across:7-1.45*taper+width/2);
  const shoulder=dist<=apex?7:Math.min(7,Math.abs(offset)-width/2);
  const rise=1-smoothstep(dist,26,104);
  const base=path.y(s)+.04;
  const deck=lerp(path.y(center),path.y(s),smoothstep(dist,6,36))+7.85;
  const y=lerp(base+surface(s,side*shoulder),deck,rise);
  return {x:path.x(s)+offset,y,offset,width,dist,center,shoulder,side,end,split};
}

// Sample the same deck as the mesh. Only the highway-axis component of
// travel advances the world and the traffic fleet on a grade or bend.
export function rampFrame(path,s,here){
  const a=junction(path,s-1),b=junction(path,s+1);
  const dx=(b.x-a.x)/2,dy=(b.y-a.y)/2;
  const horizontal=Math.hypot(1,dx);
  return {
    yaw:-Math.atan(dx),pitch:Math.atan2(dy,horizontal),
    curvature:(b.x-2*here.x+a.x)/(horizontal**3),
    scale:Math.hypot(horizontal,dy)
  };
}

const flatDeck=()=>0;
// The player can change roads only in a shared, at-grade opening. In the
// split section the local steering coordinate follows the selected road.
export function drivingRoad(path,s,lane,previous){
  if(crossover(s))return {crossover:true};
  if(lane< -DIVIDE/2&&!previous?.onRamp)return {returning:true};
  const ramp=junction(path,s);
  if(!ramp)return {};
  const {side,split,offset}=ramp;
  const onRamp=split&&(previous?.ramp?.split?previous.onRamp:side*lane>5.55);
  if(onRamp){
    const frame=rampFrame(path,s,ramp);
    return {ramp,onRamp,frame,offset,contact:flatDeck};
  }
  if(split)return {ramp,onRamp};
  const yieldToTraffic=side<0&&lane< -5.6&&previous?.mergeBusy;
  const contact=(z,x)=>x*side>ramp.shoulder?surface(z,side*ramp.shoulder):surface(z,x);
  return {ramp,onRamp,contact,yieldToTraffic};
}

// Lateral positions paired with samples of the motorway asphalt texture.
// Mirror its solid white stripe at the inside edge only after the fork.
export function rampPavement({x,width,dist,side}){
  const left=x-width/2,right=x+width/2;
  const marking=.56*(1-smoothstep(dist,110,FORK)),edge=Math.min(.56,width);
  const inner=side>0?marking:edge,outer=side>0?edge:marking;
  return [
    [left,5.66],[left+inner,5.1],
    [left+inner,5.1-Math.min(3.05,width-inner-outer)],
    [right-outer,5.1],[right,5.66]
  ];
}

export function crossing(path,start,blocks,lights,sign){
  const d=((start%REGION)+REGION)%REGION;
  if(![0,5,2].includes(path.zone(start).a.id))return;
  if(d===0){
    const s=start+42,x=path.x(s),y=path.y(s),z=-42;
    for(const side of [-1,1]){
      blocks(x+side*7.35,y+3.95,z,.33,8.5,.39,0x848d92);
      blocks(x+side*7.35,y+.62,z,.78,1.34,.84,0xb3b1aa);
    }
    for(const h of [6.17,8.56])blocks(x,y+h,z,15.04,.24,.32,0x7a8389);
    blocks(x,y+7.39,z,13.65,2.97,.22,0x525a60);
    sign(x,y+7.39,z+.13,13.57,2.88,1,0xffffff);
  }
  // Support the approaches outside the highway clear zone. The continuous
  // pavement strip and its underside form the entire span between piers.
  for(let i=0;i<LENGTH;i+=STEP){
    const s=start+i,ramp=junction(path,s);
    if(!ramp||ramp.dist>96)continue;
    const {x,y,dist}=ramp;
    if(dist>=36&&dist%16===4){
      blocks(x,y-6.1,-i,1.65,10.8,1.6,0x9f9f9b);
      blocks(x,y-.82,-i,3.72,.72,1.82,0xadaea9);
    }
    if(dist%8===0)for(const side of [-1,1])
      lights(x+side*2.24,y+.72,-i,.13,.085,.24,side<0?0xffcc61:0xe9f5ff);
  }
}
