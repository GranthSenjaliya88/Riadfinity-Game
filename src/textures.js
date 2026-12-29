import * as T from 'three';
import {random} from './route.js';

function canvas(w,h){
  const el=document.createElement('canvas');
  el.width=w; el.height=h;
  return el.getContext('2d');
}
function texture(ctx,repeat=false){
  const map=new T.CanvasTexture(ctx.canvas);
  map.colorSpace=T.SRGBColorSpace;
  if(repeat) map.wrapS=map.wrapT=T.RepeatWrapping;
  map.anisotropy=8;
  return map;
}
export function surfaces(){
  const rand=random(3918);
  function grains(w,h,base,noise){
    const c=canvas(w,h), pixels=c.createImageData(w,h);
    for(let i=0;i<w*h;i++){
      const v=base+(rand()+rand()-1)*noise;
      pixels.data.set([v,v,v,255],4*i);
    }
    c.putImageData(pixels,0,0);
    return c;
  }
  const road=grains(896,2048,79,45);
  road.scale(64,64); road.translate(7,0);
  for(const side of [-1,1]){
    road.fillStyle='#23293066'; road.fillRect(side*5.55,0,side*1.45,32);
    for(let i=0;i<64;i++){
      road.fillStyle='#18191c77'; road.fillRect(side*5.72,i*.5,side*.31,.12);
    }
    road.fillStyle=side<0?'#f4ca69':'#f3efe1'; road.fillRect(side*5.4-.075,0,.15,32);
    road.fillStyle='#eeeae1';
    for(let i=0;i<32;i+=8){
      road.fillRect(side*1.8-.067,i,.134,3.55);
    }
    road.fillStyle='#a1a09b'; road.fillRect(side*6.92,0,side*.08,32);
  }
  for(const lane of [-3.6,0,3.6])for(const side of [-1,1]){
    const x=lane+side*.89, band=road.createLinearGradient(x-.51,0,x+.51,0);
    band.addColorStop(0,'#12162100'); band.addColorStop(.5,'#1216214a');band.addColorStop(1,'#12162100');
    road.fillStyle=band; road.fillRect(x-.51,0,1.02,32);
  }
  for(let i=0;i<17000;i++){
    road.fillStyle=rand()<.5?'#0c12191a':'#ffffff09';
    road.fillRect(rand()*14-7,rand()*32,.008+rand()*.045,rand()*.27);
  }
  const dirt=grains(512,512,210,85);
  for(let i=0;i<16000;i++){
    dirt.fillStyle=rand()<.5?'#28232720':'#fffadc22';
    dirt.fillRect(rand()*512,rand()*512,rand()*6,rand()*4);
  }
  const city=canvas(256,512);
  city.fillStyle='#162136';city.fillRect(0,0,256,512);
  for(let j=0;j<32;j++)for(let i=0;i<12;i++){
    city.fillStyle=rand()<.29?(rand()<.55?'#ffc779':'#aff2ff'):'#303755';
    city.fillRect(4+i*21,4+j*16,14,8);
  }
  return {asphalt:texture(road,true),ground:texture(dirt,true),windows:texture(city,true)};
}

// Four cutout sprites share a mipmapped sheet. Render branch clusters once.
export function atlas(){
  const c=canvas(2048,1024), rand=random(9021);
  for(let tile=0;tile<4;tile++){
    c.save(); c.translate(tile*512,0);
    c.beginPath();c.rect(4,4,504,1016);c.clip();
    if(tile===0){
      c.fillStyle='#756355'; c.fillRect(247,157,18,865);
      for(let i=0;i<216;i++){
        const f=1-i/216, y=35+f*815, side=i%2?1:-1;
        const length=(.35+rand()*.65)*(30+205*f**.72);
        const shade=137+rand()*98+(side<0?36:0);
        for(let j=0;j<45;j++){
          const t=j/45,x=256+side*t*length,b=y+length*(.46*t-.23*t*t)+rand()*15;
          const v=shade+rand()*30;
          c.fillStyle='rgb('+v+','+v+','+v+')';
          c.beginPath();c.moveTo(x,b-7);c.lineTo(x+side*(3+rand()*22),b+rand()*42-22);
          c.lineTo(x-side*12,b+15);c.fill();
        }
      }
    }else if(tile===1){
      c.fillStyle='#665342'; c.fillRect(244,430,24,594);
      for(let i=0;i<5500;i++){
        const a=rand()*6.28,r=Math.sqrt(rand())*(.86+.09*Math.sin(7*a)+.08*Math.cos(5*a)),x=256+201*r*Math.cos(a),y=393+328*r*Math.sin(a);
        const v=232-y*.17-x*.09+rand()*68;
        c.fillStyle='rgb('+v+','+v+','+v+')';
        c.beginPath();c.arc(x,y,rand()*24+4,0,7);c.fill();
      }
    }else if(tile===2){
      for(let i=0;i<170;i++){
        const x=rand()*460+26,v=110+rand()*144;
        c.fillStyle='rgb('+v+','+v+','+v+')';
        c.beginPath();c.moveTo(x-6,1023);c.lineTo(x+rand()*165-83,rand()*750+140);c.lineTo(x+5,1023);c.fill();
      }
    }else{
      c.fillStyle='#f5fcff';c.fillRect(8,280,496,464);
      c.fillStyle='#12664e';c.fillRect(18,290,476,444);
      c.fillStyle='white';c.textAlign='center';c.font='bold 88px Arial';c.fillText('ROUTE',256,408);
      c.font='bold 210px Arial';c.fillText('↑  7',256,646);
    }
    c.restore();
  }
  return texture(c);
}
