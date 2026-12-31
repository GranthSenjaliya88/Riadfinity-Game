import {HARD} from './collider.js';
import {resolveImpact} from './impact.js';

// A change in pair state controls effects. While touching, the solver only
// removes new inward motion, without restitution or a second impact event.
export function respond(a,b,contact,wasTouching,kind){
  const {point,p,q,normal,depth,time}=contact;
  a.rx=point.x-p.x;a.rz=point.z-p.z;
  if(b){b.rx=point.x-q.x;b.rz=point.z-q.z}
  const rail=kind==='rail';
  const j=resolveImpact(a,b,normal,wasTouching||rail?0:.045,rail?.095:.22);
  const hard=!wasTouching&&j.closing>=HARD&&(!rail||j.magnitude/a.mass>=1);
  return {...j,depth,time,point,p,q,kind,hard,state:wasTouching?'stay':'enter',
    scrape:Math.min(1,j.sliding/18)*Math.min(1,.25+j.magnitude/a.mass*2)};
}
export function record(motion,event){
  (motion.contactEvents??=[]).push(event);
  motion.scrape=Math.max(motion.scrape??0,event.scrape??0);
  if(event.magnitude>(motion.collision?.magnitude??0)){
    motion.collision=event;
    motion.vectors?.impulse.set(event.x,0,-event.z);
  }
}
