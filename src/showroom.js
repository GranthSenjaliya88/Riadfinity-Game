import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {createPlayerVehicle} from './vehicle.js';

export function showroom(host,ready){
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));
  renderer.toneMapping=T.ACESFilmicToneMapping;
  host.append(renderer.domElement);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(33,1,.05,80);
  const orbit=new OrbitControls(camera,renderer.domElement);
  orbit.enablePan=false;orbit.maxPolarAngle=1.53;orbit.minDistance=4.6;orbit.maxDistance=14;
  const sun=new T.DirectionalLight(0xeef6ff,3);
  sun.position.set(4,8,-4);
  const rim=new T.DirectionalLight(0x489aff,4);rim.position.set(-4,2,3);
  const car=createPlayerVehicle(new T.Group(),renderer);
  scene.add(car.root,sun,rim,new T.HemisphereLight(0xffffff,0x799ace,1.5));
  const floor=new T.Mesh(new T.CylinderGeometry(3.55,3.6,.09,96),new T.MeshStandardMaterial({color:0x262e38}));
  const edge=new T.Mesh(new T.TorusGeometry(3.35,.014,8,96),new T.MeshBasicMaterial({color:0x379bff}));
  edge.rotation.x=-Math.PI/2;edge.position.y=.049;
  scene.add(floor,edge);
  let alive=true;
  const render=()=>{if(alive)renderer.render(scene,camera)};
  function reset(){
    camera.position.set(4.4,2.35,-6.8).multiplyScalar(Math.max(1,1.18/camera.aspect));
    orbit.target.set(0,.66,0);orbit.update();render();
  }
  const resize=new ResizeObserver(()=>{
    const {clientWidth:w,clientHeight:h}=host;
    renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();reset();
  });
  resize.observe(host);
  orbit.addEventListener('change',render);
  car.ready.then(rig=>{if(alive){ready(!!rig);render()}});
  return {reset,dispose(){
    alive=false;resize.disconnect();orbit.dispose();
    scene.traverse(o=>{o.geometry?.dispose();const m=o.material;if(m){for(const v of Object.values(m))if(v?.isTexture)v.dispose();m.dispose()}});
    renderer.dispose();renderer.domElement.remove();
  }};
}
