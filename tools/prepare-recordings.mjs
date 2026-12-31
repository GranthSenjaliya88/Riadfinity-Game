// Rebuild from the private, music-free stereo excerpts. Times refer to the original timelines.
import {execFileSync} from 'node:child_process';
import {mkdirSync, writeFileSync} from 'node:fs';

const ffmpeg=process.env.FFMPEG||'ffmpeg';
const rate=24000;
const sources={
  bugatti:{
    vehicle:'Bugatti Chiron',folder:'bugatti_chiron',offset:14,
    originalFilename:'Bugatti_Chiron_-_engine_and_exhaust_sound_(YouTube_BtBU0O3j_ZE).opus',
    title:'bugattiblue chiron sound',creator:'aTOz',bytes:1483575,
    sourceURL:'https://commons.wikimedia.org/wiki/File:Bugatti_Chiron_-_engine_and_exhaust_sound_(YouTube_BtBU0O3j_ZE).opus',originalURL:'https://www.youtube.com/watch?v=BtBU0O3j_ZE'
  },
  gtr:{
    vehicle:'2016 Nissan GT-R R35 with Fi EXHAUST Race Version catback',folder:'nissan_gtr_r35',offset:19,
    originalFilename:'Nissan_GT-R_with_Fi_Exhaust_-_engine_and_exhaust_sound_(YouTube_FC-YlgfD7sc).opus',
    title:'Nissan GT-R R35 (2016) w/ Fi EXHAUST Race Version Catback X A90Shop X KickTheTires',
    creator:'FiExhaust',bytes:3182466,sourceURL:'https://commons.wikimedia.org/wiki/Special:Redirect/page/203177710',
    originalURL:'https://www.youtube.com/watch?v=FC-YlgfD7sc'
  }
};
// Auditioned cuts. Approximate centre RPM and local slope (RPM/sec) inferred
// from harmonic movement, without telemetry. Load is inferred from the performance.
const cuts={
  bugatti:[
    ['idle',69.7,71.95,850,0],
    ['off',16.62,18.12,1350,0],['off',44.1,45.93,2000,-80],
    ['off',26.7,28.15,2320,30],['off',24.1,24.72,2720,0],
    ['on',14.74,15.62,1540,20],['on',18.32,18.72,1840,1070],
    ['on',19.68,20.16,2260,240],['on',20.51,21.26,2560,100],
    ['on',22.43,23.02,2920,390],['on',23.09,23.67,3250,300],
    ['transition',23.74,23.94],['transition',82.59,82.79]
  ],
  gtr:[
    ['startup',19.443,21.95],['idle',132.1,135.1,835,0],
    ['off',40.86,41.53,920,-75],['off',37.46,38.96,1470,-5],
    ['off',22.14,22.86,1750,-100],['off',182.31,183.16,2450,-255],
    ['off',180.48,181.48,2910,-170],['off',205.55,206.92,3560,-185],
    ['off',203.55,204.41,4020,-195],['off',202.02,202.77,4650,-390],
    ['off',166.02,166.91,5280,-160],
    ['on',135.63,136.04,1030,660],['on',136.35,137.38,1240,80],
    ['on',137.68,138.28,1550,575],['on',138.68,139.31,2030,475],
    ['on',139.65,140.28,2500,490],['on',140.52,141.2,3000,530],
    ['on',141.3,141.9,3430,545],['on',187.93,188.47,3930,1240],
    ['on',188.46,188.96,4510,1290],['on',164.4,165.03,5000,615],
    ['on',165.04,165.44,5430,780],['on',144.65,145.15,6010,1140],
    ['on',200.61,201.17,6550,1050],['on',198.27,198.58,6870,1150],
    ['upshift',143.415,143.693],['upshift',163.936,164.23],['upshift',198.51,198.863]
  ]
};
function loop(data,rpm,slope){
  // Undo the local sweep by integrating the ratio of target to instantaneous RPM.
  const flat=[];
  for(let p=0;p<data.length-1;){
    const i=Math.floor(p);
    flat.push(data[i]+(data[i+1]-data[i])*(p-i));
    p+=rpm/(rpm+slope*(p-data.length/2)/rate);
  }
  // Select a positively correlated joint near a rising zero crossing.
  const fade=Math.min(2304,Math.floor(flat.length*.22));
  const start=flat.findIndex((v,i)=>i>60&&flat[i-1]<=0&&v>0);
  let best=-Infinity,end;
  for(let j=Math.floor(flat.length*.54);j<flat.length-fade;j++){
    if(flat[j-1]>0||flat[j]<0)continue;
    let diff=0,power=0;
    for(let k=0;k<fade;k+=3){
      const x=flat[start+k],y=flat[j+k];
      diff+=(x-y)**2;power+=x*x+y*y;
    }
    const score=1-diff/power+.13*j/flat.length;
    if(score>best){best=score;end=j}
  }
  if(start<0||!end||end-start<2*fade)throw Error('No clean loop joint at '+rpm);
  const out=flat.slice(start,end);
  for(let i=0;i<fade;i++){
    const w=.5-.5*Math.cos(Math.PI*i/(fade-1));
    out[i]=out[i]*w+flat[end+i]*(1-w);
  }
  return out;
}
function encode(samples,file,target){
  const dc=samples.reduce((a,b)=>a+b,0)/samples.length;
  let power=0,peak=0;
  for(let i=0;i<samples.length;i++){
    const v=samples[i]-=dc;
    power+=v*v;peak=Math.max(peak,Math.abs(v));
  }
  const scale=Math.min(.78/peak,target/Math.sqrt(power/samples.length));
  if(!Number.isFinite(scale)||scale>100)throw Error('Invalid level '+file);
  const pcm=Buffer.alloc(samples.length*2);
  samples.forEach((v,i)=>pcm.writeInt16LE(Math.round(v*scale*32767),i*2));
  execFileSync(ffmpeg,['-v','error','-y','-f','s16le','-ar',String(rate),'-ac','1','-i','pipe:0','-bitexact',file],{input:pcm});
  return pcm;
}
const recordings=[];
for(const [id,source] of Object.entries(sources)){
  Object.assign(source,{license:'CC BY 3.0',licenseURL:'https://creativecommons.org/licenses/by/3.0/',
    attribution:'Credit creator and title, link original and license, indicate edits. No endorsement implied.',
    authentic:true,simulated:false});
  const root='assets/audio/vehicles/'+source.folder;
  for(const dir of ['engine','exhaust','gearshift','turbo','startup'])mkdirSync(root+'/'+dir,{recursive:true});
  const raw=execFileSync(ffmpeg,['-loglevel','error','-i','.roadfinity/originals/'+id+'.flac',
    '-af','highpass=f=33,afftdn=nr=6:nf=-42,lowpass=f=8900','-ac','1','-ar',String(rate),'-f','f32le','pipe:1'],{maxBuffer:32e6});
  const data=new Float32Array(raw.buffer,raw.byteOffset,raw.length/4);
  const chunks=[];
  let event=0,frames=0;
  for(const [type,a,b,rpm=null,slope] of cuts[id]){
    const cut=data.slice(Math.round((a-source.offset)*rate),Math.round((b-source.offset)*rate));
    const path=root+'/'+(type==='startup'?'startup/engine_start':type==='idle'?'engine/engine_idle':
      rpm?'exhaust/exhaust_est_'+rpm+'rpm_'+type:'gearshift/'+type+'_'+(++event))+'.wav';
    const samples=rpm?loop(cut,rpm,slope):cut.map((v,i)=>v*Math.min(1,i/180,(cut.length-1-i)/(type==='startup'?7200:620)));
    const pcm=encode(samples,path,type==='idle'?.157:type==='off'?.164:.205);
    // Give the browser resampler real neighbouring cycles across each seam.
    const pad=96;
    chunks.push(rpm?pcm.subarray(-pad*2):Buffer.alloc(pad*2),pcm,rpm?pcm.subarray(0,pad*2):Buffer.alloc(pad*2));
    recordings.push({source:id,type,rpm,rpmStatus:rpm?'estimated':'unknown',startSeconds:a,endSeconds:b,path,
      firstFrame:frames+pad,frames:samples.length});
    frames+=samples.length+2*pad;
  }
  source.bank=root+'/recordings.flac';
  source.sampleRate=rate;
  execFileSync(ffmpeg,['-v','error','-y','-f','s16le','-ar',String(rate),'-ac','1','-i','pipe:0',
    '-compression_level','8','-bitexact',source.bank],{input:Buffer.concat(chunks)});
}
writeFileSync('audio_sources.json',JSON.stringify({sources,recordings},null,2)+'\n');
let credit='Roadfinity vehicle recordings\n\n';
for(const s of Object.values(sources))credit+=s.title+' — '+s.creator+'\n'+s.originalURL+'\nVia Wikimedia Commons '+s.sourceURL+'\n'+s.license+' '+s.licenseURL+'\n\n';
credit+='Roadfinity edits include excerpting, filtering, pitch stabilization, level adjustment, resampling and loop crossfades. Playback varies with the simulated drivetrain. No endorsement implied. RPM and load labels are estimates. The GT-R has an aftermarket exhaust.\n';
writeFileSync('public/vehicle-audio.txt',credit);
