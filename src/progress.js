import {graphicsPresets} from './quality.js';
import {profiles} from './vehicle-profiles.js';
export const modes={infinite:'Infinite Drive',relax:'Relax Mode',storm:'Storm Survival',night:'Night Drive',daily:'Daily Challenge'};
export function modeCover(mode){
  return mode==='infinite'||!Object.hasOwn(modes,mode)?'drive-cover.webp':'drive-cover-'+mode+'.webp';
}
export const specs={speed:'Speed',acceleration:'Acceleration',handling:'Handling',braking:'Braking',durability:'Durability'};
export const cars={bugatti:'Bugatti',gtr:'Nissan GT-R R35 NISMO'};
export const audioQualities=['Auto','Low','High'];
export const defaults={graphics:'Auto',audioQuality:'Auto',reducedFlashes:false,motionBlur:true,reducedMotion:globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false,volume:65,engine:78,weather:70,gameplay:76,music:0,sensitivity:100,camera:'Chase',auto:true};
const key='roadfinity-progress-v1';
export function read(){
  let data={},old=0,weather=defaults.weather;
  try{
    data=JSON.parse(localStorage.getItem(key)||'{}')||{};
    old=Number(localStorage.getItem('roadfinity-best'))||0;
    if(localStorage.getItem('roadfinity-weather-audio')==='off')weather=0;
  }catch{}
  // A stale camera index or invalid graphics preset can break a drive before reset.
  const safe=n=>Number.isFinite(n)&&n>=0&&n<=Number.MAX_SAFE_INTEGER?n:0;
  const profile={car:data.car==='gtr'?'gtr':'bugatti',best:Math.max(safe(old),safe(data.best)),levels:{},settings:{...defaults,weather}};
  profile.handling=Object.hasOwn(profiles,data.handling)?data.handling:'auto';
  for(const key of ['coins','score','passes','near','max'])profile[key]=safe(data[key]);
  for(const key of Object.keys(specs))profile.levels[key]=Math.min(5,Math.floor(safe(data.levels?.[key])));
  const choices={graphics:graphicsPresets,audioQuality:audioQualities,
    camera:['Chase','Cockpit','Hood','Low rear','Cinematic','Bumper']};
  for(const [key,fallback] of Object.entries(defaults)){
    const value=data.settings?.[key];
    if(choices[key]?.includes(value)||typeof fallback==='boolean'&&typeof value==='boolean'){
      profile.settings[key]=value;
    }else if(typeof fallback==='number'&&Number.isFinite(value)){
      profile.settings[key]=key==='sensitivity'?Math.max(60,Math.min(150,value)):Math.max(0,Math.min(100,value));
    }
  }
  return profile;
}
export function save(p){
  try{localStorage.setItem(key,JSON.stringify(p));return true}
  catch{return false}
}
export const cost=level=>5*(level+1);
export function buy(p,k){
  const n=p.levels[k];
  if(!Object.hasOwn(specs,k)||n>=5||p.coins<cost(n))return false;
  p.coins-=cost(n);p.levels[k]++;
  return true;
}
export function tuning(l){
  return {top:240+6*l.speed,gas:30*(1+.06*l.acceleration),turn:1+.05*l.handling,
    brake:55*(1+.06*l.braking),health:100+10*l.durability};
}
export function credit(p,stats,previous,distance){
  p.coins+=stats.coins-previous;
  p.best=Math.max(p.best,distance);
  for(const k of ['score','max','passes','near'])p[k]=Math.max(p[k],stats[k]);
  return stats.coins;
}
