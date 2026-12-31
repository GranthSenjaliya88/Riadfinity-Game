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
export function surfaces(tier=1){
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
  const scale=tier===0?32:64;
  const road=grains(14*scale,32*scale,82,31);
  road.scale(scale,scale); road.translate(7,0);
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
    band.addColorStop(0,'#12162100'); band.addColorStop(.5,'#12162128');band.addColorStop(1,'#12162100');
    road.fillStyle=band; road.fillRect(x-.51,0,1.02,32);
  }
  for(let i=0;i<17000;i++){
    road.fillStyle=rand()<.5?'#0c12191a':'#ffffff09';
    road.fillRect(rand()*14-7,rand()*32,.008+rand()*.045,rand()*.27);
  }
  // Repair seams, fractured bitumen, flecks of exposed aggregate and shoulder gratings.
  for(let i=0;i<37;i++){
    let x=rand()*13-6.5,y=rand()*29;
    road.beginPath();road.moveTo(x,y);
    const bias=rand()-.5;
    for(let n=0;n<19;n++){
      x+=bias*.18+(rand()-.5)*.14;y+=rand()*.14;
      road.lineTo(x,y);
    }
    road.strokeStyle=i%4?'#15151a78':'#201f2188';
    road.lineWidth=i%4?.014:.047;road.stroke();
  }
  for(let i=0;i<34000;i++){
    road.fillStyle=rand()<.57?'#0c111628':'#f3e9d328';
    road.fillRect(rand()*14-7,rand()*32,.01+rand()*.024,.019);
  }
  for(const side of [-1,1]){
    const x=side*6.18-.18,y=side>0?9:25;
    road.fillStyle='#44464a';road.fillRect(x,y,.36,.78);
    road.fillStyle='#17181b';
    for(let i=0;i<12;i++)road.fillRect(x+.035,y+.04+i*.06,.29,.028);
  }
  const dirt=grains(512,512,210,85);
  for(let i=0;i<16000;i++){
    dirt.fillStyle=rand()<.5?'#28232720':'#fffadc22';
    dirt.fillRect(rand()*512,rand()*512,rand()*6,rand()*4);
  }
  return {asphalt:texture(road,true),ground:texture(dirt,true)};
}

// Far tree silhouettes were rendered from the same meshes as the close LOD.
export function atlas(){
  const sheet=new T.TextureLoader().load('/scenery/distant.webp');
  sheet.colorSpace=T.SRGBColorSpace;
  sheet.anisotropy=4;
  return sheet;
}

export function motorway(){
  const c=canvas(1024,256);
  c.fillStyle='#e6e8dc';c.fillRect(0,0,1024,256);
  c.fillStyle='#126451';c.fillRect(7,7,1010,242);
  c.fillStyle='#e6e8dc';c.textAlign='center';
  c.font='bold 67px Arial';c.fillText('City Centre',512,93);
  for(const x of [168,512,856]){
    c.fillRect(x-9,130,18,87);
    c.beginPath();c.moveTo(x-37,159);c.lineTo(x,118);c.lineTo(x+37,159);c.fill();
  }
  return texture(c);
}
export function exitBoard(){
  const c=canvas(1536,324);
  c.fillStyle='#ebeee6';c.fillRect(0,0,1536,324);
  c.fillStyle='#08654d';c.fillRect(8,8,924,308);c.fillRect(941,8,587,308);
  c.fillStyle='#124186';c.fillRect(52,55,178,96);
  c.strokeStyle='white';c.lineWidth=5;c.strokeRect(52,55,178,96);
  c.fillStyle='white';c.textAlign='center';
  c.font='bold 61px Arial';c.fillText('M 8',141,126);
  c.font='bold 83px Arial';c.fillText('North Ridge',568,129);
  c.fillText('Flyover',1228,129);
  c.fillStyle='#f6c343';c.fillRect(1003,182,304,93);
  c.fillStyle='#171918';c.font='bold 57px Arial';c.fillText('EXIT  12',1155,250);
  for(const x of [306,704,1392]){
    c.save();c.translate(x,235);if(x>1000)c.rotate(.75);
    c.fillStyle='white';c.fillRect(-10,-22,20,69);
    c.beginPath();c.moveTo(-43,-9);c.lineTo(0,-55);c.lineTo(43,-9);c.fill();c.restore();
  }
  return texture(c);
}
