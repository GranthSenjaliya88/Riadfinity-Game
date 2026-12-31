export const clamp=x=>Math.max(0,Math.min(1,x));
export const vary=()=>.92+Math.random()*.16;
export function smooth(param,value,time,tau=.045){
  param.setTargetAtTime(value,time,tau);
}
export function gain(ctx,out,value=0){
  const node=ctx.createGain();
  node.gain.value=value;
  node.connect(out);
  return node;
}
export function filter(ctx,out,type,hz,q){
  const node=ctx.createBiquadFilter();
  node.type=type;
  node.frequency.value=hz;
  node.Q.value=q;
  node.connect(out);
  return node;
}

