// Distance between roadway centre lines. Both sides share one longitudinal coordinate.
export const DIVIDE=23;
export const carriageway=x=>x< -DIVIDE/2?-DIVIDE:0;
export const crossover=s=>((s%1024)+1024)%1024>=608&&((s%1024)+1024)%1024<768;
const mix=(a,b,f)=>a+(b-a)*f;
const fade=t=>t*t*t*(t*(t*6-15)+10);
function gradient(i,j,x,y){
  let h=Math.imul(i,0x1f1f1f1f)^Math.imul(j,0x3779b1);
  h=Math.imul(h^(h>>>16),0x45d9f3b);
  return ((h&1)?x:-x)+((h&2)?y:-y);
}
export function perlin(s,x){
  const i=Math.floor(s),j=Math.floor(x),a=s-i,b=x-j;
  return mix(mix(gradient(i,j,a,b),gradient(i+1,j,a-1,b),fade(a)),
    mix(gradient(i,j+1,a,b-1),gradient(i+1,j+1,a-1,b-1),fade(a)),fade(b));
}
export function surface(s,x){
  const u=x-carriageway(x);
  const t=Math.min(1,Math.max(0,(Math.abs(u)-5.5)/1.5));
  const joint=Math.abs(s-48*Math.round(s/48));
  return .004*perlin(s*.23,x*.35)+.001*perlin(s*1.1,x*.7)
    -.0025*Math.max(0,1-joint/1.8)-.036*t*t*(3-2*t);
}
export function pavement(x,weather){
  const shoulder=Math.abs(x-carriageway(x));
  if(shoulder>7)return 'gravel';
  if(shoulder>5.65)return 'shoulder';
  return weather??'asphalt';
}
export const friction={grass:.42,gravel:.65,shoulder:.84};
