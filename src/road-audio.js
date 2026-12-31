import {carriageway} from './pavement.js';
import {clamp,gain,filter,smooth} from './audio-nodes.js';
import {createTrafficAudio} from './traffic-audio.js';

export function surfaceMix(motion,zone,w,tunnel){
  const bridge=motion.onRamp?1:zone.weight(3)*clamp((zone.d-247)/17)*clamp((456-zone.d)/15);
  const under=motion.onRamp?0:clamp(1-(motion.ramp?.dist??10)/9);
  const shoulder=motion.onRamp?0:clamp((Math.abs(motion.lane-carriageway(motion.lane))-4.5)/1.03);
  const water=(w.moisture??w.wet)*(1-.91*tunnel);
  const snow=clamp(w.snow*water)*(1-tunnel);
  const surface=bridge>.5?'deck':shoulder>.5?'shoulder':snow>.27?'snow':water>.24?'wet':'asphalt';
  return {surface,bridge,under,shoulder,water,snow};
}

export function createRoadAudio(ctx,mix,{layer,burst}){
  const {engine,gameplay}=mix.buses;
  const outside=gain(ctx,gameplay,1);
  const road=filter(ctx,outside,'lowpass',10500,-3);
  const roll=layer(road,180,1.5),asphalt=layer(road,740,.9);
  const skid=layer(road,1300,12),brake=layer(road,2600,5);
  const scrub=layer(road,820,1.2),suspension=layer(road,123,1.6);
  const scrape=layer(road,1850,3.4);
  const trafficMix=createTrafficAudio(ctx,road,layer);
  const sides=[-.64,.64].map(pan=>{
    const node=ctx.createStereoPanner();
    node.pan.value=pan;
    node.connect(road);
    return {air:layer(node,510,.68),spray:layer(node,2050,.81)};
  });

  // Early deck reflection and two damped tunnel walls, after bus sliders.
  const walls=gain(ctx,mix.gate),deck=gain(ctx,mix.gate);
  for(const [seconds,bus,hz,pan] of [[.019,deck,900,0],[.047,walls,1750,-.61],[.091,walls,1190,.61]]){
    const echo=ctx.createDelay(.1),side=ctx.createStereoPanner();
    echo.delayTime.value=seconds;
    side.pan.value=pan;
    side.connect(bus);
    engine.connect(echo);gameplay.connect(echo);
    echo.connect(filter(ctx,side,'lowpass',hz,-3));
  }
  let joint;
  function reset(){
    for(const fn of [roll,asphalt,skid,brake,scrub,suspension,scrape])fn.reset();
    for(const {air,spray} of sides){air.reset();spray.reset();}
    for(const bus of [walls,deck])bus.gain.setValueAtTime(0,ctx.currentTime);
    joint=undefined;
    trafficMix.reset();
  }
  function update(motion,w,zone,tunnel,traffic,cockpit,quality){
    const t=ctx.currentTime,speed=Math.abs(motion.speed);
    const {surface,bridge,under,shoulder,water,snow}=surfaceMix(motion,zone,w,tunnel);
    const pace=speed/(speed+125),fast=speed*speed/(speed*speed+185*185);
    smooth(walls.gain,.23*tunnel,t,.1);
    smooth(deck.gain,.145*bridge+.22*under,t,.065);
    smooth(outside.gain,cockpit?.58:1,t,.09);
    smooth(road.frequency,cockpit?1540:10500,t,.09);
    roll(Math.sqrt(pace)*(.23+.093*bridge+.17*shoulder),121+184*pace+85*bridge);
    asphalt(Math.sqrt(pace)*(.143+.07*shoulder-.073*snow),420+820*pace-165*bridge);
    for(const {air,spray} of sides){
      air(.265*fast*(1+.15*w.gust)*(1-.28*tunnel),305+560*fast);
      spray(.176*water*pace*(1-.6*snow),1530+1290*pace);
    }
    const slip=motion.slip??0;
    scrape(.16*(motion.scrape??0),1370+1020*pace,.032);
    scrub(.186*clamp(slip*11)*clamp(speed/26),470+655*pace,.039);
    skid(.32*clamp((slip-.068)*6)*clamp(speed/32)*(1-.63*water),955+585*pace+55*Math.sin(39*t),.035);
    brake(motion.braking?.084*clamp(speed/18):0,1600+1300*pace,.032);
    let travel=0;
    for(const wheel of motion.wheels??[])travel+=Math.abs(wheel.velocity);
    suspension(.38*clamp(travel)*clamp(speed/7),105+99*pace,.041);
    const next=Math.floor((motion.s??0)/48);
    if(joint!==undefined&&joint!==next&&speed>8&&!motion.onRamp){
      const level=clamp(speed/90)*(.09+.33*bridge);
      burst(road,154,level,.14,0,.004,1.22);
      burst(road,124,level*.85,.16,3.6*(motion.profile?.wheelbase??2.7)/speed,.005,1.45);
    }
    joint=next;
    return {surface,traffic:trafficMix.update(traffic,motion,quality)};
  }
  return {update,reset};
}
