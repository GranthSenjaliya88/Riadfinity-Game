import {BufferGeometry,BufferAttribute,LineBasicMaterial,LineSegments,Color} from 'three';

function indicators(player){
  const data=new Float32Array(6*64),colors=new Float32Array(data.length);
  const geometry=new BufferGeometry(),tint=new Color();
  geometry.setAttribute('position',new BufferAttribute(data,3));
  geometry.setAttribute('color',new BufferAttribute(colors,3));
  const lines=new LineSegments(geometry,new LineBasicMaterial({vertexColors:true,depthTest:false,depthWrite:false}));
  lines.frustumCulled=false;lines.renderOrder=999;
  player.add(lines);
  let i=0,normal,remaining=0;
  function line(x,y,z,a,b,c,color){
    tint.set(color);
    data.set([x,y,z,a,b,c],i);tint.toArray(colors,i);tint.toArray(colors,i+3);i+=6;
  }
  function marker(x,y,z,tint,r){
    line(x-r,y,z,x+r,y,z,tint);line(x,y,z-r,x,y,z+r,tint);
    line(x,y-r,z,x,y+r,z,tint);
  }
  return (m,dt)=>{
    lines.visible=!!m;
    if(!m)return;
    i=0;
    const {forward:f,right:r,velocity:v}=m.vectors;
    const y=m.profile.comHeight+.04+m.body.heave;
    marker(0,y,0,0xffd365,.22);
    const scale=4/Math.max(6,v.length());
    line(0,y,0,v.x*scale,y,v.z*scale,0x72bfff);
    for(const w of m.wheels){
      const x=f.x*w.arm+r.x*w.x,z=f.z*w.arm+r.z*w.x,h=.04+w.road;
      const fill=w.contact?0x53ffa0:0xff4646;
      line(x,h,z,x,h+w.radius*2.7,z,0x99edff);
      marker(x,h,z,fill,.115);
      const gain=4/(m.profile.mass*9.81);
      line(x,h,z,x+gain*(f.x*w.fx+r.x*w.fy),h,z+gain*(f.z*w.fx+r.z*w.fy),0xff982b);
    }
    if(m.collision?.magnitude>20){normal=m.collision.normal;remaining=.5}
    if(remaining>0){line(0,y,0,normal.x*3,y,-normal.z*3,0xff4545);remaining-=dt}
    geometry.setDrawRange(0,i/3);
    geometry.attributes.position.needsUpdate=geometry.attributes.color.needsUpdate=true;
  };
}
export function telemetry(enabled,player){
  const panel=document.createElement('section');
  const values=document.createElement('pre');
  panel.innerHTML=`<svg viewBox="-43 -67 86 134" width="85" aria-hidden="true">
    <rect x="-29" y="-62" width="58" height="124" rx="19" fill="#7999b0" stroke="#cce2ed"/>
    <path d="M-18 -34 Q0 -39 18 -34 L21 -14 H-21Z M-21 24 H21 L16 40 H-16Z" fill="#bee5fe"/>
    <path d="M-20 -55h9m22 0h9" stroke="#fff6ca" stroke-width="4" stroke-linecap="round"/>
    <path d="M-20 55h9m22 0h9" stroke="#fe7157" stroke-width="3" stroke-linecap="round"/>
    <g stroke="#78dcff" fill="#101923" stroke-width="1.6">
      <rect x="-33" y="-49" width="12" height="22" rx="3"/><rect x="21" y="-49" width="12" height="22" rx="3"/>
      <rect x="-33" y="25" width="12" height="22" rx="3"/><rect x="21" y="25" width="12" height="22" rx="3"/>
    </g>
  </svg>`;
  const [left,right]=panel.querySelectorAll('g rect');
  panel.append(values);
  panel.id='telemetry';panel.hidden=!enabled;
  document.querySelector('#app').append(panel);
  addEventListener('keydown',event=>{
    if(event.code==='Backquote'&&!event.repeat&&!event.ctrlKey)panel.hidden=!panel.hidden;
  });
  let frames=0,time=0,cost=0,draw;
  return (dt,m,count,ms)=>{
    if(panel.hidden){draw?.(null);return}
    if(player)(draw??=indicators(player))(m,dt);
    time+=dt;frames++;cost+=ms;
    if(time<.125&&values.textContent)return;
    const degrees=a=>(a*180/Math.PI).toFixed(2)+'°';
    const [fl,fr]=m.wheels;
    left.setAttribute('transform','rotate('+fl.angle*180/Math.PI+' -27 -38)');
    right.setAttribute('transform','rotate('+fr.angle*180/Math.PI+' 27 -38)');
    const vec=v=>v.toArray().map(n=>n.toFixed(2)).join(' ');
    values.textContent=[
      m.profile.name??'Stock',
      (Math.hypot(m.u,m.v)*3.6).toFixed(1)+' km/h   '+Math.round(m.rpm)+' rpm   '+(m.reverse?'R':'D'+m.gear),
      'Throttle '+Math.round(m.throttle*100)+'%   '+Math.round((m.torque??0)*m.throttle)+' Nm',
      'Long '+(m.ax/9.81).toFixed(2)+' g   Lat '+(m.ay/9.81).toFixed(2)+' g',
      'Steering  '+degrees(m.angle),
      'FL  '+degrees(fl.angle)+'   FR  '+degrees(fr.angle),
      'Slip  '+(100*Math.max(...m.wheels.map(w=>Math.abs(w.slip)))).toFixed(1)+'%   Grip  '+m.grip.toFixed(2),
      m.profile.mass+' kg   CG '+m.profile.comHeight+' m   '+fl.material,
      'Velocity m/s    '+vec(m.vectors.velocity),
      'Angular rad/s   '+vec(m.vectors.angular),
      'Fwd '+m.u.toFixed(2)+'   Side '+m.v.toFixed(2)+' m/s',
      '    Fx N  Fy N  Fz N Slip%   °  mm',
      ...m.wheels.map((w,i)=>['FL','FR','RL','RR'][i]+(w.contact?'●':'○')+
        [w.fx,w.fy,w.load,w.slip*100,w.slipAngle*180/Math.PI,w.compression*1000]
          .map((x,j)=>Math.round(x).toString().padStart(j<3?6:4)).join('')),
      'Orange force · Blue travel · Red hit',
      'Traffic  '+count+'   '+(m.abs?'ABS ':'')+(m.tcs?'TCS':''),
      Math.round(frames/time)+' fps   Physics  '+(cost/frames).toFixed(2)+' ms/frame'
    ].join('\n');
    frames=time=cost=0;
  };
}
