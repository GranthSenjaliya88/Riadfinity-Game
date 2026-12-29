const app=document.querySelector('#app');
function panel(id,parent=app){
  const node=document.createElement('div');
  node.id=id;node.hidden=true;parent.append(node);return node;
}
const status=panel('survival'),warning=panel('hazard'),notice=panel('reward'),summary=panel('summary',document.querySelector('.card'));
document.querySelector('#message').after(summary);
status.innerHTML='<span class="condition"><i></i></span><b></b><span></span><span></span>';
warning.role='alert';notice.role='status';
let time=0,previous='';
export function resetHud(relaxed){
  summary.hidden=notice.hidden=warning.hidden=true;
  status.hidden=relaxed;
  previous='';time=0;
  app.classList.remove('impact');
}
export function updateHud(result,stats,dt,health=100,wallet=0){
  const {feedback,event:e,impact}=result;
  const parts=status.children;
  const key=[stats.score,stats.coins,stats.health].join('/');
  if(key!==previous){
    parts[0].firstChild.style.width=100*stats.health/health+'%';
    parts[0].firstChild.style.background=stats.health<=30?'#ff765f':'#baf59f';
    parts[1].textContent=stats.health+' HP';
    parts[2].textContent=stats.score.toLocaleString()+' pts';
    parts[3].textContent='● '+wallet;
    previous=key;
  }
  warning.hidden=e.hit||e.ahead>510||e.ahead< -5;
  if(!warning.hidden){
    const action=e.ahead>285?(e.safe<0?'Prepare left':'Prepare right'):(e.safe<0?'← Keep left':'Keep right →');
    const text=e.name+'  ·  '+Math.max(0,Math.ceil(e.ahead/5)*5)+' m   '+action;
    if(warning.textContent!==text)warning.textContent=text;
  }
  if(feedback){
    time=1.5;notice.textContent=feedback;
    notice.classList.toggle('damage',!!impact);
  }
  time-=dt;notice.hidden=time<=0;
  app.classList.toggle('impact',time>1.14&&notice.classList.contains('damage'));
}
export function finishHud(stats,distance,record){
  status.hidden=warning.hidden=notice.hidden=true;
  app.classList.remove('impact');
  summary.hidden=false;
  summary.innerHTML=[['Distance',distance.toFixed(2)+' km'],['Score',stats.score.toLocaleString()],
    ['Coins','● '+stats.coins],['Top speed',Math.round(stats.max)+' km/h']]
    .map(([label,value])=>'<div><small>'+label+'</small><strong>'+value+'</strong></div>').join('');
  return (record?'New distance record! ':'')+stats.passes+' overtakes · '+stats.near+' near misses';
}
