import {DIVIDE,crossover} from './pavement.js';
import {STEP,smoothstep} from './route.js';
import {FORK,junction} from './interchange.js';
import {box,hull,shapeOf,sweep,tangent,polygon,distance} from './collider.js';
import {respond,record} from './contact.js';

export const RAIL_WIDTH=.18, RIB=.72;
export const HALF_RAIL=RAIL_WIDTH*RIB/2;
export const RAIL_CENTER=6.65, FACE=RAIL_CENTER-HALF_RAIL;
// Start both faces at the actual fork. The inside wall is also the highway
// divider until the ramp has moved far enough for a separate highway rail.
const FULL_HEIGHT=FORK-4;
export const parapetHeight=dist=>.7*(1-smoothstep(dist,FULL_HEIGHT,FORK));
const SEPARATION=106; // Last 2 m row where the inner edge still meets the main rail.
export const railOnLayer=(rail,onRamp)=>onRamp?rail.deck:!rail.concrete||rail.shared;
const cache=new WeakMap();

// Exactly the same two-metre sections drive the instanced metal beams, the
// concrete deck faces, narrow phase and debug overlay. Ends have no padding.
export function sections(path,s){
  let rows=cache.get(path);
  if(!rows){rows=new Map();cache.set(path,rows)}
  if(rows.has(s))return rows.get(s);
  const row=[],end=s+STEP;
  const a=junction(path,s),b=junction(path,end);
  const x=path.x(s),y=path.y(s),dx=path.x(end)-x,dy=path.y(end)-y;
  function add(id,x0,x1,y0,y1,w0=HALF_RAIL,w1=w0,deck=false,concrete=false,shared=false){
    const shape=hull([{x:-w0,z:0},{x:w0,z:0},{x:x1-x0-w1,z:STEP},{x:x1-x0+w1,z:STEP}]);
    row.push({id,s,x0,x1,y0,y1,w0,w1,shape,deck,concrete,shared});
  }
  for(const dir of [-1,1]){
    for(const offset of [-DIVIDE,0]){
      const inside=offset===0?dir===-1:dir===1;
      if(inside&&crossover(s))continue;
      const base=x+offset+dir*RAIL_CENTER;
      if(!offset&&a&&b&&dir===a.side){
        const mid=Math.abs(s+STEP/2-a.center);
        if(mid>SEPARATION&&mid<a.end){
          // Carry the outside beam over the sloped start of the concrete
          // until both are at the same height. They share one inner face.
          if(mid>=FULL_HEIGHT){
            const outer=r=>r.x+dir*(r.width/2+HALF_RAIL-
              (7+HALF_RAIL-RAIL_CENTER)*(1-smoothstep(r.width,0,1)));
            add('main0/'+dir,outer(a),outer(b),a.y+.7,b.y+.7,HALF_RAIL,HALF_RAIL,true);
          }
          continue;
        }
        if(mid<SEPARATION&&mid>SEPARATION-STEP){
          // Join the metal rail flush with the highway face of the divider.
          const edge=r=>r.dist===SEPARATION?r.x-dir*(r.width/2+2*parapetHeight(r.dist)/7-HALF_RAIL)
            :r.x-r.offset+dir*RAIL_CENTER;
          add('main0/'+dir,edge(a),edge(b),y+.74,y+.74+dy);
          continue;
        }
      }
      add('main'+offset+'/'+dir,base,base+dx,y+.74,y+.74+dy);
    }
    if(a&&b){
      const h0=parapetHeight(a.dist),h1=parapetHeight(b.dist);
      const outerBeam=dir===a.side&&Math.min(a.dist,b.dist)>=FULL_HEIGHT;
      if((h0||h1)&&!outerBeam){
        const w0=h0/7,w1=h1/7;
        add('main0/'+dir,a.x+dir*(a.width/2+w0),b.x+dir*(b.width/2+w1),
          a.y+h0,b.y+h1,w0,w1,true,true,Math.min(a.dist,b.dist)>=SEPARATION);
      }
    }
  }
  if(rows.size>=1024)rows.delete(rows.keys().next().value);
  rows.set(s,row);
  return row;
}

// The world mesh is parameterized by global horizontal distance. In a bend,
// project both road samples and the car into one tangent frame before SAT.
export function solveRails(car,road,s,travel,lane,next,heading,endHeading,a,previous,debug=false){
  const path=road?.path,shape=shapeOf(car),scale=road?.frame?.scale??1;
  const end=s+travel/scale,startOffset=road?.offset??0;
  const finish=road?.onRamp?junction(path,end):null;
  const endOffset=finish?.offset??0;
  const yaw=road?.frame?.yaw??path?.yaw(end)??0;
  const frame=tangent(path,end,yaw);
  const p0=frame.at(s,lane+startOffset,-heading),p1=frame.at(end,next+endOffset,-endHeading);
  if(finish){
    p0.h=heading;p1.h=endHeading;
  }
  const range=debug?16:0;
  const found=new Map(),events={wall:0,scrape:0,gap:Infinity,contactEvents:[]};
  const relevant=r=>railOnLayer(r,road?.onRamp);
  function test(id,poly,pos,surface){
    const c=sweep(shape,p0,p1,poly,pos,pos,range);
    if(debug)events.gap=Math.min(events.gap,c.gap);
    if(!c.touch)return;
    if(surface){
      // Reject internal end caps. A car edge contacting the corner of a
      // joined row can also produce an oblique SAT axis. Constrain that
      // normal to the shared face so crossing a seam cannot hook a fender.
      const worldX=frame.c*c.normal.x-frame.sn*c.normal.z;
      const side=Math.sign(worldX)||1;
      const dx=surface.x1-surface.x0+side*(surface.w1-surface.w0);
      const along=(c.normal.x*(frame.c*dx+frame.sn*STEP)+c.normal.z*(frame.c*STEP-frame.sn*dx))/Math.hypot(dx,STEP);
      // A divider can meet a different rail at one end and have a free
      // tip at the other. A distant beam with the same side is not a join.
      const joined=r=>relevant(r)&&(along>0?
        Math.abs(r.x0-surface.x1)<=r.w0+surface.w1+1e-8:
        Math.abs(r.x1-surface.x0)<=r.w1+surface.w0+1e-8);
      if(Math.abs(along)>1e-7&&sections(path,surface.s+Math.sign(along)*STEP).some(joined)){
        // Section end caps always face world Z. On a diagonal span they
        // can look oblique in the car's frame. Never turn rounding noise
        // in their X component into a push through the opposite face.
        if(Math.abs(worldX)<1e-7||Math.abs(along)>.96)return;
        const k=side/Math.hypot(dx,STEP);
        const x=k*(frame.c*STEP-frame.sn*dx),z=-k*(frame.c*dx+frame.sn*STEP);
        c.normal={x,z};
        const d=x*pos.x+z*pos.z+surface.w0*STEP/Math.hypot(dx,STEP);
        c.depth=Math.max(0,...polygon(shape,p1).map(p=>d-x*p.x-z*p.z));
      }
    }
    const prior=found.get(id);
    if(!prior||c.time<prior.time-1e-7||Math.abs(prior.time-c.time)<1e-7&&c.depth>prior.depth)
      found.set(id,c);
  }
  if(path){
    const reach=shape.radius+range;
    const x=path.x(end),x0=path.x(s)+lane+startOffset,x1=x+next+endOffset;
    const min=Math.min(x0,x1),max=Math.max(x0,x1),center=Math.floor(end/STEP)*STEP;
    let outline;
    // Inspect the nearest rows first. Debug distances for remote beams
    // never need the rotating SAT solver and never feed collision decisions.
    const count=Math.ceil((reach+Math.abs(end-s))/STEP);
    for(let i=0;i<=count*2;i++){
      const z=center+(i%2?1:-1)*Math.ceil(i/2)*STEP;
      const dz=Math.max(0,z-Math.max(s,end),Math.min(s,end)-z-STEP);
      if(dz>shape.radius+Math.min(range,events.gap))continue;
      for(const r of sections(path,z)){
        if(!relevant(r))continue;
        const dx=Math.max(0,Math.min(r.x0-r.w0,r.x1-r.w1)-max,min-Math.max(r.x0+r.w0,r.x1+r.w1));
        const lower=Math.sqrt(dx*dx+dz*dz)-shape.radius;
        if(lower>Math.min(range,events.gap))continue;
        const pos=frame.local(r.x0-x,z-end);
        if(lower>0){
          outline??=polygon(shape,p1);
          events.gap=Math.min(events.gap,distance(outline,polygon(r.shape,pos)));
        }else test(r.id,r.shape,pos,r);
      }
    }
  }else{
    for(const dir of [-1,1]){
      const face=dir<0?road?.left??-FACE:road?.right??FACE;
      if(Math.min(Math.abs(face-next),Math.abs(face-lane))>shape.radius+Math.abs(next-lane)+range)continue;
      test(String(dir),box(HALF_RAIL,20),{x:face+dir*HALF_RAIL,z:0,h:0});
    }
  }
  for(const id of previous.keys())if(!found.has(id))record(events,{state:'exit',kind:'rail',id});
  for(const [id,c] of found){
    const j=respond(a,null,c,previous.has(id),'rail');
    j.origin=end;j.frameYaw=yaw;
    j.id=id;
    record(events,j);
    if(j.hard)events.wall=Math.max(events.wall,j.magnitude/a.mass);
    // Correct only motion into the face. The lane coordinate runs along
    // world X while longitudinal travel follows the local road tangent.
    next+=c.depth*c.normal.x/frame.c;
    travel+=c.depth*(c.normal.z*frame.c+c.normal.x*frame.sn)*scale;
  }
  return {...events,next,travel,touching:found};
}
