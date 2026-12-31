import {reduceFleet} from './fleet-reduce.js';

self.onmessage=async({data:{id,parts}})=>{
  try{
    const levels=await reduceFleet(parts);
    self.postMessage({id,levels},levels.flat().filter(Boolean).map(a=>a.buffer));
  }catch(error){self.postMessage({id,error:String(error)})}
};
