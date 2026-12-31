export function random(seed) {
  return ()=>{
    seed=(seed+0x6D2B79F5)|0;
    let n=Math.imul(seed^seed>>>15,1|seed);
    n^=n+Math.imul(n^n>>>7,61|n);
    return ((n^n>>>14)>>>0)/4294967296;
  };
}
export function seedNumber(label) {
  let value=2166136261;
  for(const ch of label) value=Math.imul(value^ch.charCodeAt(0),16777619);
  return value>>>0;
}
