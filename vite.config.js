import {defineConfig} from 'vite';
import {existsSync} from 'node:fs';
import vehicle from './api/vehicle.js';
import {renderHome} from './tools/home.mjs';

function mount(server){
  server.middlewares.use((req,res,next)=>{
    const path=req.url.split('?')[0];
    if(path==='/api/vehicle')return vehicle(req,res).catch(()=>{res.statusCode=503;res.end()});
    if(path.startsWith('/models/cars/')||path.startsWith('/server/')||path.startsWith('/api/')){
      res.statusCode=404;
      return res.end();
    }
    next();
  });
}

export default defineConfig({
  plugins:[{
    name:'roadfinity-home',
    apply:'serve',
    async transformIndexHtml(html,{server,originalUrl}){
      const url=new URL(originalUrl,'http://localhost');
      if(!['/','/index.html'].includes(url.pathname)||url.searchParams.has('seed'))return;
      return html.replace('<div id="root"></div>','<div id="root">'+await renderHome(server)+'</div>');
    }
  },{
    name:'roadfinity-vehicle',
    configureServer:mount,
    configurePreviewServer:mount,
    configResolved(){
      if(existsSync('public/models/cars/bugatti.glb'))throw Error('Remove the public vehicle before serving or building');
    }
  }],
  server:{fs:{deny:['.env','.env.*','*.{crt,pem,key,rfv}','**/.git/**','**/.roadfinity/**','**/bugatti.glb']}},
  build:{rollupOptions:{input:{home:'index.html',play:'play.html'}}}
});
