import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {audioProfiles} from '../src/vehicle-audio-profiles.js';
import {makeBank,mixRecordings,recordingId,playbackRate} from '../src/recording-mix.js';

const {sources,recordings}=JSON.parse(readFileSync('audio_sources.json'));
test('recording inventory identifies playable, level-safe PCM and smooth joins',()=>{
  const paths=new Set(),credit=readFileSync('public/vehicle-audio.txt','utf8');
  for(const [id,source] of Object.entries(sources)){
    const flac=readFileSync(source.bank);
    assert.equal(flac.toString('ascii',0,4),'fLaC');
    const info=flac.readBigUInt64BE(18);
    assert.equal(Number(info>>44n),source.sampleRate);
    let previousEnd=0;
    for(const clip of recordings.filter(c=>c.source===id)){
      assert.ok(clip.firstFrame>previousEnd);
      previousEnd=clip.firstFrame+clip.frames;
    }
    assert.ok(previousEnd<Number(info&0xfffffffffn));
  }
  for(const clip of recordings){
    const src=sources[clip.source];
    assert.ok(src.authentic&&!src.simulated);
    assert.ok(credit.includes(src.creator)&&credit.includes(src.originalURL)&&credit.includes(src.licenseURL));
    assert.ok(clip.path.startsWith('assets/audio/vehicles/'+src.folder+'/'));
    assert.ok(!paths.has(clip.path));
    paths.add(clip.path);
    const b=readFileSync(clip.path);
    assert.equal(b.toString('ascii',0,4),'RIFF');
    assert.equal(b.toString('ascii',8,12),'WAVE');
    assert.equal(b.readUInt16LE(20),1);
    assert.equal(b.readUInt16LE(22),1);
    assert.equal(b.readUInt32LE(24),24000);
    assert.equal(b.readUInt16LE(34),16);
    const d=b.indexOf('data',36)+8;
    assert.equal(b.readUInt32LE(d-4),b.length-d);
    const pcm=new Int16Array(b.buffer,b.byteOffset+d,(b.length-d)/2);
    assert.equal(pcm.length,clip.frames);
    assert.ok(pcm.length>3000);
    let sum=0,power=0,peak=0,steepest=0;
    for(const [i,x] of pcm.entries()){
      sum+=x;power+=x*x;peak=Math.max(peak,Math.abs(x));
      if(i)steepest=Math.max(steepest,Math.abs(x-pcm[i-1]));
    }
    assert.ok(peak<26000&&power/pcm.length>1000**2&&Math.abs(sum/pcm.length)<1,clip.path);
    assert.ok(Math.abs(pcm.at(-1)-pcm[0])<=steepest,clip.path);
    if(clip.rpm)assert.equal(clip.rpmStatus,'estimated');
  }
  assert.equal(paths.size,41);
});
for(const p of [audioProfiles.bugatti,audioProfiles.gtr,audioProfiles.premium]){
  test(p.name+' blends only its own recordings from idle to redline',()=>{
    const id=recordingId(p);
    assert.equal(id,p.id==='premium'?'gtr':p.id);
    const bank=makeBank(recordings.filter(c=>c.source===id));
    assert.ok(bank.shifts.length>=2);
    for(let rpm=p.idle;rpm<=p.redline;rpm+=10){
      for(const load of [0,.4,1]){
        const mix=mixRecordings(bank,rpm,load);
        assert.ok(mix.size<=4);
        let power=0;
        for(const [clip,weight] of mix){
          assert.equal(clip.source,id);
          assert.ok(clip.type==='idle'||(load>0&&clip.type==='on')||(load<1&&clip.type==='off'));
          const rate=playbackRate(clip,rpm);
          assert.ok(rate>0&&rate<2);
          assert.ok(playbackRate(clip,rpm+1)>rate);
          if(rpm<=1.5*clip.rpm)assert.equal(rate,rpm/clip.rpm);
          power+=weight**2;
        }
        assert.ok(Math.abs(power-1)<1e-7);
      }
    }
  });
}
