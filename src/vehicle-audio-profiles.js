import {profiles} from './vehicle-profiles.js';

export const bands=['idle','low','low-mid','mid','mid-high','high','redline'];

// Each collector pattern spans successive firings, not audio samples. Pipe,
// intake and case resonances are acoustic tuning points in Hz. The simulation
// remains the authority for idle, gear ratios, shift duration, spool and limit.
export class VehicleAudioProfile {
  constructor(id,pattern,pipe,intake,metal,rasp,exhaust,start,shift,limiter,turbo=null){
    const car=profiles[id];
    const {name,cylinders,idle,redline,gears,shiftTime,boostTime}=car;
    Object.assign(this,{id,name,cylinders,idle,redline,gears,shiftTime,boostTime,
      pattern,pipe,intake,metal,rasp,exhaust,turbo,
      peakTorque:Math.max(...car.curve.map(point=>point[1]))});
    const [crank,flare,settle,runOut]=start;
    this.startup={crank,flare,settle};
    this.shutdown=runOut;
    const [engagement,level,blip]=shift;
    this.upshift={engagement,level};
    this.downshift={engagement:engagement*.81,level:level*.88,blip};
    this.limiter={rate:limiter[0],depth:limiter[1]};
    this.layers=bands.map((name,i)=>({
      name,rpm:Math.round(idle+(redline-idle)*[0,.105,.24,.415,.61,.81,1][i])
    }));
  }
}

const turbo=(count,whistle,spool,release)=>({count,whistle,spool,release});
export const audioProfiles={
  // Two paired banks feed the W16's broad, low collector note. The uneven
  // path lengths give the VR38 a much more exposed three-pulse growl.
  bugatti:new VehicleAudioProfile('bugatti',[1,.42,.64,.35,.92,.48,.74,.39],82,335,1020,.39,1.19,
    [.29,1520,.64,.44],[690,.72,.56],[12,.66],turbo(4,2470,.72,.54)),
  gtr:new VehicleAudioProfile('gtr',[1,.51,.9,.63,1.04,.54],125,510,1870,1.04,1.03,
    [.24,1720,.57,.37],[980,1,.86],[15,.84],turbo(2,3590,1.22,1.1)),
  premium:new VehicleAudioProfile('premium',[1,.65,.93,.7,.96,.63],110,465,1570,.76,.96,
    [.27,1570,.59,.39],[830,.87,.72],[14,.75],turbo(2,3210,1.05,.89)),
  lamborghini:new VehicleAudioProfile('lamborghini',[1,.58,.99,.61,.95,.6,1,.54,.98,.59],148,710,2260,1.12,1.04,
    [.31,2030,.73,.41],[1120,1.05,.96],[17,.87]),
  m4:new VehicleAudioProfile('m4',[1,.84,.66,1.06,.8,.69],115,560,1720,.9,1,
    [.25,1610,.5,.34],[710,.85,.76],[13.5,.8],turbo(2,3040,.98,.86)),
  supra:new VehicleAudioProfile('supra',[1,.83,.8,.98,.86,.77],99,430,1290,.74,1.06,
    [.26,1450,.53,.36],[640,.77,.68],[12.5,.79],turbo(1,2870,1.15,1.02)),
  range:new VehicleAudioProfile('range',[1,.9,.79,.96,.91,.84],89,380,1150,.45,.84,
    [.34,1270,.66,.46],[490,.58,.35],[10,.64],turbo(1,2280,.68,.56)),
  sedan:new VehicleAudioProfile('sedan',[1,.79,.89,.77],136,605,1550,.58,.78,
    [.36,1390,.62,.4],[565,.65,.39],[11,.73]),
  truck:new VehicleAudioProfile('truck',[1,.71,.57,.9,.67,.55],69,270,890,.88,1.13,
    [.55,1040,.87,.54],[387,1.22,.29],[7.5,.72],turbo(1,1830,1.35,1.19))
};

// createDriving copies the physics object and adds measured chassis geometry.
const byName=new Map(Object.values(audioProfiles).map(p=>[p.name,p]));
export function audioProfile(car){
  return byName.get(car?.name)??audioProfiles.bugatti;
}
