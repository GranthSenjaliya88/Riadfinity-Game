import {impactHistory,replayFrame} from './impact-history.js';
import {polygon} from './collider.js';
import {railOnLayer,sections} from './barriers.js';
import {STEP} from './route.js';
import {STEP_SECONDS as tick} from './dynamics.js';

const pair=(p,d)=>p.x.toFixed(d)+' / '+p.z.toFixed(d);
function paint(ctx,clip,frame){
  const {path,point,normal}=clip,{player,cars,time}=frame;
  const scale=32,px=x=>480+(x-player.x)*scale,pz=z=>285-(z-player.z)*scale;
  ctx.fillStyle='#0a1420';ctx.fillRect(0,0,960,570);
  function line(a,b,color,width){
    ctx.beginPath();ctx.moveTo(px(a.x),pz(a.z));ctx.lineTo(px(b.x),pz(b.z));
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
  }
  const start=STEP*Math.floor((player.z-11)/STEP);
  for(let s=start;s<player.z+11;s+=STEP){
    for(const x of [0,-23]){
      const a={x:path.x(s)+x,z:s},b={x:path.x(s+STEP)+x,z:s+STEP};
      line(a,b,'#1a293a',13.1*scale);
      for(const side of [-1,1]){
        if(s%4===0)line({x:a.x+side*1.8,z:s},{x:b.x+side*1.8,z:b.z},'#67788a',2);
        line({x:a.x+side*5.5,z:s},{x:b.x+side*5.5,z:b.z},'#778da3',2);
      }
    }
    for(const r of sections(path,s)){
      if(!railOnLayer(r,frame.ramp))continue;
      line({x:r.x0,z:s},{x:r.x1,z:s+STEP},'#589afa',scale*(r.w0+r.w1));
    }
  }
  let prior;
  for(const f of clip.frames){
    if(f.time>time)break;
    if(prior)line(prior,f.player,'#64ecd2',2);
    prior=f.player;
  }
  function draw(p,tint){
    ctx.beginPath();
    for(const v of polygon(p.shape,p))ctx.lineTo(px(v.x),pz(v.z));
    ctx.closePath();ctx.fillStyle=tint+'42';ctx.fill();
    ctx.lineWidth=2.5;ctx.strokeStyle=tint;ctx.stroke();
    line(p,{x:p.x+Math.sin(p.h)*1.1,z:p.z+Math.cos(p.h)*1.1},tint,4);
  }
  for(const p of cars)if(Math.abs(p.z-player.z)<17)draw(p,p.slot===clip.slot?'#ffd273':'#7f96ac');
  draw(player,time>=clip.time?'#ff7466':'#5fe6c0');
  if(time>=clip.time){
    const tip={x:point.x+normal.x*2,z:point.z+normal.z*2};
    line(point,tip,'#ff7466',4);
    for(const sign of [-1,1])line(tip,{x:tip.x-.45*normal.x+sign*.3*normal.z,
      z:tip.z-.45*normal.z-sign*.3*normal.x},'#ff7466',4);
    ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(px(point.x),pz(point.z),5,0,Math.PI*2);ctx.fill();
  }
}

// A read-only viewer. The game clock and audio stop while the clip plays.
// Only F3 or explicit arming enables sampling, never ordinary driving.
export function impactReview({armed=false,enter,leave,available}){
  const history=impactHistory();
  let clip,seen,t,playing;
  const node=document.createElement('section');
  node.id='impact-review';node.hidden=true;
  node.innerHTML=`<div class="review-card">
    <div class="review-heading"><strong>Impact review</strong><span>¼ speed · 120 Hz · ← → step</span></div>
    <div class="review-body"><canvas width="960" height="570"></canvas>
    <div class="review-data"></div></div>
    <input aria-label="Time before contact" type="range" min="0" step="any">
    <div class="review-actions"><button>Play</button><button>Impact frame</button>
      <button>Return &nbsp; F4</button></div></div>`;
  document.querySelector('#app').append(node);
  const ctx=node.querySelector('canvas').getContext('2d');
  const info=node.querySelector('.review-data'),bar=node.querySelector('input');
  const [play,end,close]=node.querySelectorAll('button');
  function show(time){
    t=Math.max(clip.start,Math.min(time,clip.time));
    if(t>=clip.time)playing=false;
    play.textContent=playing?'Pause':t===clip.time?'Replay':'Play';
    const f=replayFrame(clip,t);
    bar.value=t-clip.start;
    info.innerHTML=`<small>${clip.kind.toUpperCase()} · ${(clip.time-clip.start).toFixed(2)} s clip</small>
      <span>Time to contact</span><b>${(clip.time-t).toFixed(4)} s</b>
      <span>Physical clearance</span><b>${Number.isFinite(f.gap)?f.gap.toFixed(4)+' m':'Out of range'}</b>
      <span>Impact time</span><b>${clip.time.toFixed(6)} s</b>
      <span>Point X / Z (m)</span><b>${pair(clip.point,3)}</b>
      <span>Normal X / Z</span><b>${pair(clip.normal,4)}</b>
      <span>Closing speed</span><b>${clip.speed.toFixed(2)} km/h</b>`;
    paint(ctx,clip,f);
  }
  function open(){
    clip=history.clip;seen=clip;armed=false;
    enter();node.hidden=false;
    bar.max=clip.time-clip.start;
    playing=true;show(clip.start);
  }
  function finish(){
    node.hidden=true;clip=null;leave();
  }
  function toggle(){
    playing=!playing;show(t===clip.time?clip.start:t);
  }
  bar.oninput=()=>{playing=false;show(clip.start+Number(bar.value))};
  end.onclick=()=>show(clip.time);
  close.onclick=finish;
  play.onclick=toggle;
  addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    if(clip){
      e.stopImmediatePropagation();
      if(['Escape','F4','Space','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();
      if(e.code==='ArrowLeft'||e.code==='ArrowRight'){
        playing=false;show(t+(e.code==='ArrowLeft'?-tick:tick));
      }else if(!e.repeat){
        if(e.code==='F4'||e.code==='Escape')finish();
        if(e.code==='Space')toggle();
      }
    }else if(e.code==='F4'&&available()){
      e.preventDefault();
      if(e.repeat)return;
      if(!e.shiftKey&&history.clip)open();
      else armed=!armed;
    }
  },true);
  return {history,get active(){return !!clip},get armed(){return armed},
    update(dt){
      if(clip&&playing)show(t+dt*.25);
      if(armed&&history.clip&&history.clip!==seen)open();
      seen=history.clip;
    }};
}
