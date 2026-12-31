import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createServer,loadEnv} from 'vite';
import {renderHome} from './home.mjs';

const env=loadEnv('production',process.cwd());
const site=env.VITE_SITE_URL||'http://127.0.0.1:4173';
const url=new URL(site);
if(url.href!==url.origin+'/'||(!site.startsWith('https://')&&url.hostname!=='127.0.0.1'))throw Error('Expected HTTPS origin in VITE_SITE_URL');
const live=!!env.VITE_SITE_URL&&url.protocol==='https:';
const pages={
  home:['Roadfinity — Every Mile Is Different','Drive an endless highway through forests, snow valleys and city lights. Play Roadfinity free in your browser with touch or keyboard controls.'],
  modes:['Game modes','Choose a daily route, brave a thunderstorm or take a quiet drive without traffic. Compare all five Roadfinity modes.'],
  garage:['Garage','Inspect your car in 3D and spend coins from clean passes on braking, handling, speed, acceleration or durability.'],
  records:['Personal records','Review your longest journey, top speed, near misses and best score saved on this device.'],
  settings:['Driving settings','Adjust graphics, weather detail, camera, sound and control sensitivity for your next journey.'],
  help:['How to play','Learn how to steer, brake, change cameras, anticipate hazards and earn coins on the highway.'],
  about:['About the game','Explore the changing road, weather and day cycle behind Roadfinity.'],
  contact:['Contact','Prepare a Roadfinity feedback message in your email application.'],
  privacy:['Privacy policy','Learn how Roadfinity stores progress, handles contact messages and uses local browser data.'],
  terms:['Terms of use','Read the conditions for playing Roadfinity and how in-game coins and local saves work.'],
  play:['Play Roadfinity','Start a highway drive and switch between five views. Watch the road for hazards and adjust your speed to the weather.']
};
// Ship license text alongside the bundled runtime and fonts.
await mkdir('dist/licenses',{recursive:true});
for(const name of ['react','react-dom','scheduler','three','lucide-react','@fontsource/barlow','@fontsource/barlow-condensed']){
  await writeFile('dist/licenses/'+name.split('/').pop()+'.txt',await readFile('node_modules/'+name+'/LICENSE'));
}
const html=await readFile('dist/index.html','utf8');
// Use Vite's JSX loader without a listening port, file watcher or client dependency scan.
const server=await createServer({
  configFile:false,mode:'production',optimizeDeps:{noDiscovery:true},
  server:{middlewareMode:true,hmr:false,watch:null}
});
let homepage;
try{homepage=await renderHome(server)}
finally{await server.close()}
const links=[];
for(const [id,[name,description]] of Object.entries(pages)){
  const play=id==='play', home=id==='home';
  const path=home?'/':play?'/play.html':'/'+id+'/';
  const href=url.origin+path;
  const title=home||play?name:name+' | Roadfinity';
  const index=live&&!['records','settings'].includes(id);
  if(index)links.push(href);
  const tags=[
    '<title>'+title+'</title>',
    '<meta name="description" content="'+description+'">',
    '<meta property="og:type" content="website">',
    '<meta property="og:title" content="'+title+'">',
    '<meta property="og:description" content="'+description+'">',
    '<meta property="og:image" content="'+url.origin+'/hero.webp">',
    '<meta property="og:url" content="'+href+'">',
    '<link rel="canonical" href="'+href+'">',
    index?'':'<meta name="robots" content="noindex">'
  ];
  let body=play?await readFile('dist/play.html','utf8'):html;
  if(!home)body=body.replace(/<link rel="preload" as="image"[^>]*>/,'');
  if(!play){
    const fallback=home?'':'<h1>'+title+'</h1><p>'+description+'</p>';
    body=body.replace('<div id="root"></div>','<div id="root">'+(home?homepage:'')+'</div><noscript>'+fallback+'Enable JavaScript to play.</noscript>');
  }
  if(!play&&!home)await mkdir('dist'+path,{recursive:true});
  await writeFile('dist'+path+(play?'':'index.html'),body.replace(/<title>.*?<\/title>/,tags.join('\n')));
}
await writeFile('dist/sitemap.xml','<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+links.map(link=>'<url><loc>'+link+'</loc></url>').join('\n')+'</urlset>');
await writeFile('dist/robots.txt','User-agent: *\n'+(live?'Allow: /\nSitemap: '+url.origin+'/sitemap.xml':'Disallow: /')+'\n');
if(!live)console.warn('Private preview. Set VITE_SITE_URL for public indexing.');
