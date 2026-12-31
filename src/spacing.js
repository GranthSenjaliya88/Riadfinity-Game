// Sequential Poisson disk rejection with a spatial hash. Bound each
// footprint inside its chunk so neighbours need no shared mutable state.
export function scatterGrid(length){
  const grid=new Map(),cell=8;
  return (x,z,radius)=>{
    if(z<radius||z>length-radius)return false;
    const a=Math.floor(x/cell),b=Math.floor(z/cell);
    for(let i=a-2;i<=a+2;i++)for(let j=b-2;j<=b+2;j++){
      const points=grid.get(i*100+j);
      if(points)for(const p of points)if((x-p.x)**2+(z-p.z)**2<(p.radius+radius)**2)return false;
    }
    const key=a*100+b;
    if(!grid.has(key))grid.set(key,[]);
    grid.get(key).push({x,z,radius});
    return true;
  };
}
