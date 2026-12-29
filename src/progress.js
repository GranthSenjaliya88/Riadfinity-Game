export const modes={infinite:'Infinite Drive',relax:'Relax Mode',storm:'Storm Survival',night:'Night Drive',daily:'Daily Challenge'};
export const specs={speed:'Speed',acceleration:'Acceleration',handling:'Handling',braking:'Braking',durability:'Durability'};
export const defaults={graphics:'Medium',volume:65,effects:'Medium',sensitivity:100,camera:'Chase',auto:true};
const key='roadfinity-progress-v1';
export function read(){
  let data={},old=0,quality;
  try{
    data=JSON.parse(localStorage.getItem(key)||'{}')||{};
    old=Number(localStorage.getItem('roadfinity-best'))||0;
    quality=localStorage.getItem('roadfinity-weather-quality');
  }catch{}
  return {coins:0,score:0,max:0,passes:0,near:0,...data,best:Math.max(old,data.best||0),
    levels:{...Object.fromEntries(Object.keys(specs).map(k=>[k,0])),...data.levels},
    settings:{...defaults,effects:quality||defaults.effects,...data.settings}};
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
  return {top:150+6*l.speed,gas:30*(1+.06*l.acceleration),turn:1+.05*l.handling,
    brake:55*(1+.06*l.braking),health:100+10*l.durability};
}
export function credit(p,stats,previous,distance){
  p.coins+=stats.coins-previous;
  p.best=Math.max(p.best,distance);
  for(const k of ['score','max','passes','near'])p[k]=Math.max(p[k],stats[k]);
  return stats.coins;
}
