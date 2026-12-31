// SI units except rpm, km/h, kW, steering lock in degrees and gear ratios.
// These are game calibrations. Curves represent full boost at the crank.
// Drive bias is the nominal front share before AWD load compensation.
const common={
  idle:800,efficiency:.91,reverseRatio:3.1,rolling:.012,brakeBias:.64,
  abs:.95,traction:.93,stability:1,boostTime:0,boostShare:0,downforce:0,
  steeringRatio:14,lock:35,response:10,steerGain:1,tread:16
};
const eightSpeed=[5,3.2,2.14,1.72,1.31,1,.82,.64];
const nissan={
  name:'Nissan GT-R Premium',mass:1785,frontWeight:.55,inertia:2980,comHeight:.49,
  wheelbase:2.78,frontTrack:1.59,rearTrack:1.6,frontRadius:.352,rearRadius:.355,
  power:421,cylinders:6,redline:7100,launch:3650,boostTime:.28,boostShare:.38,
  curve:[[800,215],[2200,490],[3300,633],[5800,633],[6800,591],[7100,540]],
  gears:[4.056,2.301,1.595,1.248,1.001,.796],finalDrive:3.7,shiftTime:.14,
  frontDrive:.38,top:315,drag:.37,downforce:.29,braking:12.7,grip:1.17,
  spring:69000,damper:5500,bar:26000,response:12.5,steeringRatio:13.5,steerGain:1.05
};
export const profiles={
  bugatti:{...common,name:'Bugatti Chiron',mass:1995,frontWeight:.44,inertia:3490,comHeight:.43,
    wheelbase:2.711,frontTrack:1.75,rearTrack:1.66,frontRadius:.34,rearRadius:.355,
    power:1103,cylinders:16,redline:6800,launch:3100,boostTime:.21,boostShare:.43,efficiency:.83,
    curve:[[800,560],[1600,1240],[2000,1600],[6000,1600],[6750,1560],[6800,1500]],
    gears:[3.18,2.18,1.55,1.16,.93,.76,.62],finalDrive:3.23,shiftTime:.1,
    frontDrive:.32,top:420,drag:.49,downforce:.47,braking:14.8,brakeBias:.59,grip:1.34,
    spring:102000,damper:7600,bar:50000,response:8.6,steeringRatio:15,steerGain:.96,stability:1.12},
  gtr:{...common,...nissan,name:'Nissan GT-R NISMO',power:447,mass:1750,
    curve:[[800,200],[2200,480],[3600,652],[5600,652],[6800,628],[7100,565]],
    spring:75000,bar:31000,downforce:.4,grip:1.22,response:13,boostTime:.24},
  premium:{...common,...nissan},
  lamborghini:{...common,name:'Lamborghini',mass:1540,frontWeight:.43,inertia:2360,comHeight:.4,
    wheelbase:2.62,frontTrack:1.67,rearTrack:1.62,frontRadius:.334,rearRadius:.345,
    power:470,cylinders:10,redline:8550,launch:4750,
    curve:[[800,240],[3000,435],[5000,535],[6500,600],[8000,560],[8550,510]],
    gears:[3.13,2.1,1.58,1.25,1.05,.88,.74],finalDrive:4.36,shiftTime:.095,
    frontDrive:.28,top:325,drag:.4,downforce:.45,braking:14,brakeBias:.59,grip:1.28,
    spring:86500,damper:6100,bar:39000,response:15,steeringRatio:12,steerGain:1.13},
  m4:{...common,name:'BMW M4',mass:1720,frontWeight:.52,inertia:2880,comHeight:.48,
    wheelbase:2.86,frontTrack:1.62,rearTrack:1.61,frontRadius:.34,rearRadius:.35,
    power:375,cylinders:6,redline:7200,launch:2800,boostTime:.22,boostShare:.36,
    curve:[[800,230],[1800,520],[2700,650],[5500,650],[6500,550],[7200,465]],
    gears:eightSpeed,finalDrive:3.15,shiftTime:.17,frontDrive:0,top:290,drag:.425,
    braking:13,grip:1.17,spring:62000,damper:5000,bar:26000,response:12,stability:.91},
  supra:{...common,name:'Toyota Supra',mass:1530,frontWeight:.5,inertia:2180,comHeight:.46,
    wheelbase:2.47,frontTrack:1.59,rearTrack:1.59,frontRadius:.33,rearRadius:.337,
    power:285,cylinders:6,redline:7000,launch:2600,boostTime:.32,boostShare:.34,
    curve:[[800,175],[1700,470],[2000,500],[5000,500],[6000,450],[7000,340]],
    gears:eightSpeed,finalDrive:3.15,shiftTime:.18,frontDrive:0,top:265,drag:.365,
    braking:12.4,grip:1.13,spring:56500,damper:4550,bar:22800,response:13.6,steeringRatio:13,steerGain:1.09},
  range:{...common,name:'Range Rover',mass:2520,frontWeight:.54,inertia:5180,comHeight:.79,
    wheelbase:3,frontTrack:1.7,rearTrack:1.7,frontRadius:.405,rearRadius:.405,
    power:294,cylinders:6,redline:6500,launch:1950,boostTime:.42,boostShare:.37,
    curve:[[800,200],[1600,445],[2200,550],[5000,550],[6200,440],[6500,390]],
    gears:eightSpeed,finalDrive:3.55,shiftTime:.29,frontDrive:.46,top:225,drag:.64,
    braking:10.3,grip:.98,spring:52000,damper:5700,bar:15500,response:7,steeringRatio:17,steerGain:.89},
  sedan:{...common,name:'Family sedan',mass:1510,frontWeight:.6,inertia:2790,comHeight:.55,
    wheelbase:2.8,frontTrack:1.57,rearTrack:1.56,frontRadius:.323,rearRadius:.323,
    power:132,cylinders:4,redline:6550,launch:1950,
    curve:[[800,105],[2100,169],[4000,221],[5300,214],[6200,201],[6550,175]],
    gears:[3.62,2.1,1.52,1.12,.87,.7],finalDrive:3.86,shiftTime:.32,frontDrive:1,
    top:210,drag:.39,braking:10.6,grip:.99,spring:35500,damper:3580,bar:9900,
    response:8.5,steeringRatio:16,steerGain:.93,brakeBias:.69},
  truck:{...common,name:'Heavy truck',mass:12500,frontWeight:.34,inertia:63000,comHeight:1.27,
    wheelbase:4.65,frontTrack:2.04,rearTrack:1.88,frontRadius:.51,rearRadius:.508,
    power:335,cylinders:6,idle:570,redline:2300,launch:1150,boostTime:.6,boostShare:.42,
    curve:[[570,650],[950,1710],[1200,2180],[1450,2180],[1850,1720],[2300,1130]],
    gears:[10.6,7.8,5.7,4.19,3.08,2.28,1.68,1.24,.91,.72],finalDrive:3.65,
    reverseRatio:9,shiftTime:.46,frontDrive:0,top:112,drag:3.65,braking:7.9,brakeBias:.45,
    grip:.86,spring:210000,damper:24500,bar:52000,lock:32,response:5.5,
    steeringRatio:23,steerGain:.78,tread:13,rolling:.009}
};
// Infer a starting ride frequency and damping ratio from the tuned corner
// rates. Scale spring and damper by each axle's actual supported mass.
for(const [id,p] of Object.entries(profiles)){
  const corner=p.mass/4;
  p.frequency=Math.sqrt(p.spring/corner)/(2*Math.PI);
  p.dampingRatio=p.damper/(2*Math.sqrt(p.spring*corner));
  p.travel=id==='truck'?.205:id==='range'?.165:id==='sedan'?.123:.092;
  p.frontalArea={truck:8.6,range:3.1,bugatti:2.07,lamborghini:1.98}[id]??2.24;
  p.dragCoefficient=p.drag/(.5*1.225*p.frontalArea);
  p.brakeTorque=p.mass*p.braking*(p.frontRadius+p.rearRadius)/2;
  p.wheelInertia=(.008*p.mass+5)*p.rearRadius**2;
  p.drivetrain=p.frontDrive===1?'FWD':p.frontDrive===0?'RWD':'AWD';
  p.tireCurve={stiffness:p.tread*p.grip,peakSlip:.095,sliding:id==='truck'?.8:.84};
}
export function selectedPhysics(save){
  return profiles[save.handling]??profiles[save.car]??profiles.bugatti;
}
