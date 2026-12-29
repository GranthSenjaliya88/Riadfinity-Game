import React,{useEffect,useState,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {Play,Settings,Coins,Menu,X,ArrowRight,ChevronRight,Infinity as Loop,Sunset,CloudLightning,Moon,CalendarDays,RotateCcw,Move3d,Check} from 'lucide-react';
import {read,save,buy,cost,modes,specs} from './progress.js';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-700.css';
import '@fontsource/barlow-condensed/latin-800-italic.css';
import './site.css';

const nav={home:'Home',modes:'Game Modes',garage:'Garage',records:'Records',help:'How to Play'};
const info={about:'About',contact:'Contact',privacy:'Privacy Policy',terms:'Terms of Use'};
const titles={...nav,...info,settings:'Settings'};
const descriptions=['Dodge traffic and chase your distance record.','Explore without traffic, damage or limits.','Face lightning, heavy rain and slippery roads.','Navigate the highway after dark.','One seeded route per UTC day. Stock performance for every driver.'];
const icons=[Loop,Sunset,CloudLightning,Moon,CalendarDays];
const play=id=>'/play.html?mode='+id;
function Brand(){return <a className="logo" href="#home"><svg width="48" height="32" viewBox="0 0 55 36" aria-hidden="true"><path fill="#218bff" d="M0 34 14 3h31l-4 8H20L10 34zm15 0 9-19h28l-4 8H30l-5 11z"/><path fill="white" d="m31 34 4-8h9l-4 8z"/></svg>ROADFINITY</a>}
function Button({mode='infinite',children='Play Now'}){return <a className="cta" href={play(mode)}><Play size={20} fill="currentColor"/>{children}</a>}
function ModeGrid({home=false}){return <>
  <div className="sectionTitle"><h2>Game modes</h2>{home&&<a href="#modes">View all modes <ArrowRight size={17}/></a>}</div>
  <div className="grid">{Object.entries(modes).slice(0,4).map(([key,name],i)=>{
    const Icon=icons[i];return <a key={key} href={play(key)} className="mode">
    <div className={'photo pos'+i}/><div className="modeText"><Icon/><h3>{name}</h3><ChevronRight className="go" size={19}/></div>
    {!home&&<p>{descriptions[i]}</p>}</a>
  })}</div>
  {!home&&<a className="daily panel" href={play('daily')}><CalendarDays/><div><h3>Daily Challenge</h3><p>{descriptions[4]}</p></div><ArrowRight/></a>}
</>}
function Home(){return <><section className="hero"><div className="copy"><div className="eyeline">Every Mile Is Different</div><h1>The road<br/><em>never ends.</em></h1><Button/></div></section><ModeGrid home/></>}
function Garage({profile,change}){
  const host=useRef(),stage=useRef(),[loaded,set]=useState('Loading vehicle…');
  useEffect(()=>{let active=true;import('./showroom.js').then(({showroom})=>{
    if(active)stage.current=showroom(host.current,ok=>set(ok?'':'Vehicle unavailable'));
  });return ()=>{active=false;stage.current?.dispose()}},[]);
  const bonus=['+6 km/h','+6%','+5%','+6%','+10 HP'];
  return <><h2>Garage</h2><div className="garage"><div className="panel showroom">
    <div ref={host} className="stage"/><div className="carname"><small>Active vehicle</small><h3>Bugatti</h3></div>
    <button title="Reset view" aria-label="Reset view" className="reset" onClick={()=>stage.current?.reset()}><RotateCcw size={18}/></button>
    <p><Move3d size={17}/> {loaded||'Drag to rotate · Pinch or scroll to zoom'}</p></div>
    <div className="panel shop"><h3>Performance upgrades</h3><p>Earn coins by overtaking traffic. Upgrades apply from your next drive.</p>
    {Object.entries(specs).map(([key,name],i)=>{
      const n=profile.levels[key];return <div className="part" key={key}><div><b>{name}</b> <small>{n}/5</small>
      <div className="bars">{[0,1,2,3,4].map(j=><i key={j} className={j<n?'filled':''}/>)}</div></div>
      <span>{n===5?'Max':bonus[i]}</span><button disabled={n===5||cost(n)>profile.coins} aria-label={'Upgrade '+name+' for '+cost(n)+' coins'} onClick={()=>change(p=>buy(p,key))}>{n===5?<Check/>:<><Coins size={16}/>{cost(n)}</>}</button></div>
    })}<Button/></div></div></>
}
function SettingsPage({profile,change}){
 const s=profile.settings;
 return <section className="narrow"><h2>Settings</h2><div className="panel options">
 {Object.entries({graphics:['Graphics quality',['Low','Medium','High']],volume:['Sound volume',100],effects:['Weather effects',['Low','Medium','High']],sensitivity:['Control sensitivity',150],camera:['Camera mode',['Chase','Cockpit','Hood','Low rear']],auto:['Auto-acceleration',null]}).map(([key,[title,range]])=>{
 const update=e=>{const t=e.target;change(p=>{p.settings[key]=range===null?t.checked:typeof range==='number'?Number(t.value):t.value})};
 return <label key={key}>{title}{Array.isArray(range)?<select value={s[key]} onChange={update}>{range.map(o=><option key={o}>{o}</option>)}</select>:range?<span><input type="range" min={key==='volume'?0:60} max={range} value={s[key]} onChange={update}/>{s[key]}%</span>:<input type="checkbox" checked={s[key]} onChange={update}/>}</label>
 })}<p>Changes save on this device and apply on your next drive.</p></div></section>
}
function Records({profile:p}){return <><h2>Personal records</h2><div className="records">{Object.entries({'Best distance':p.best.toFixed(2)+' km','High score':p.score.toLocaleString(),'Top speed':Math.round(p.max)+' km/h','Most passes':p.passes,'Most near misses':p.near,'Wallet':p.coins}).map(([k,v])=><div className="panel" key={k}><small>{k}</small><h3>{v}</h3></div>)}</div><Button/></>}
function Contact(){
 const email=import.meta.env.VITE_CONTACT_EMAIL||'';
 return <form onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);location.href='mailto:'+email+'?subject='+encodeURIComponent('Roadfinity — '+data.get('subject'))+'&body='+encodeURIComponent(data.get('body'))}}>
 <p>{email?'Draft a message to '+email:'No support address is configured. Add the recipient in your email app.'}</p>
 <label>Subject<input required name="subject" maxLength="100"/></label><label>Message<textarea required name="body" maxLength="1200" rows="5"/></label><button className="cta">Open email draft <ArrowRight size={17}/></button></form>
}
function Guide({page}){
 const content={
  help:[['Steer','Use A / D or the left and right arrows. On touchscreens, hold the steering buttons.'],['Speed','Hold W or ↑ to accelerate and S or ↓ to brake. Auto-acceleration maintains a cruising speed when you release the controls.'],['Camera and pause','Press C to switch views. Press Escape or tap pause to change settings or restart.'],['Scoring','Each metre earns a point. A clean pass earns 50 points and one coin. Pass within 55 cm to earn 175 points and four coins instead. Watch for hazard warnings and keep your HP above zero.']],
  about:[['Every Mile Is Different','Roadfinity is a browser driving game with an endless highway, seven landscapes, nine weather conditions and a 12-minute day. Play for a record or explore at your own pace.']],
  privacy:[['Local saves','Your wallet, upgrades, personal records and preferences are stored in this browser on this device. Clearing site data removes them. There is no account or cloud backup.'],['Connections','The game loads assets from this site. The app includes no advertising or analytics trackers. The hosting service may log network requests. Contact opens an email draft in your own mail app.']],
  terms:[['Playing Roadfinity','Use the game for personal entertainment. In-game coins are earned through play and have no cash value. Progress is local and may be lost if browser data is cleared.'],['Assets','Vehicle names and artwork belong to their respective owners. Access to this game does not grant permission to redistribute those assets.']]
 };
 return <section className="narrow"><h2>{titles[page]}</h2><div className="panel guide">{page==='contact'?<Contact/>:content[page].map(([k,v])=><section key={k}><h3>{k}</h3><p>{v}</p></section>)}</div>{page==='help'&&<Button/>}</section>
}
function route(){const k=location.hash.slice(1);return Object.hasOwn(titles,k)?k:'home'}
function App(){
 const [page,setPage]=useState(route),[open,toggle]=useState(false),[profile,setProfile]=useState(read),[err,setErr]=useState(false);
 useEffect(()=>{const refresh=()=>{setPage(route());toggle(false);setProfile(read());scrollTo(0,0)};
 for(const e of ['hashchange','pageshow','storage'])window.addEventListener(e,refresh);
 return ()=>{for(const e of ['hashchange','pageshow','storage'])window.removeEventListener(e,refresh)}},[]);
 useEffect(()=>{document.title='Roadfinity · '+titles[page]},[page]);
 const change=fn=>{const p=read();if(fn(p)===false)return;const ok=save(p);setErr(!ok);if(ok)setProfile(p)};
 return <><header><div className="wrap bar" onClick={e=>{if(e.target.closest('a'))toggle(false)}}><Brand/><nav className={open?'open':''}>{Object.entries(nav).map(([k,name])=><a className={page===k?'active':''} href={'#'+k} key={k}>{name}</a>)}</nav><div className="actions"><a className="coins" href="#garage" aria-label={'Wallet: '+profile.coins+' coins'}><Coins size={19}/>{profile.coins}</a><a href="#settings" aria-label="Settings"><Settings size={21}/></a><button className="burger" aria-label="Menu" aria-expanded={open} onClick={()=>toggle(!open)}>{open?<X/>:<Menu/>}</button></div></div></header>
 <main className={'wrap '+(page==='home'?'home':'interior')}>{err&&<p role="alert">Local storage unavailable. Changes could not be saved.</p>}
 {page==='home'?<Home/>:page==='modes'?<ModeGrid/>:page==='settings'?<SettingsPage {...{profile,change}}/>:page==='garage'?<Garage {...{profile,change}}/>:page==='records'?<Records profile={profile}/>:<Guide page={page}/>}</main>
 <footer className="wrap"><Brand/>{Object.entries(info).map(([key,name])=><a href={'#'+key} key={key}>{name}</a>)}</footer></>
}
if(new URLSearchParams(location.search).has('seed'))location.replace('/play.html'+location.search);
else createRoot(document.querySelector('#root')).render(<App/>);
