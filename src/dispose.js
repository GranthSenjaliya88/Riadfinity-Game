// Call only when the entire scene is retired. LODs and instances share resources.
export function disposeScene(scene){
  const resources=new Set(), images=new Set();
  scene.traverse(node=>{
    if(node.isInstancedMesh)resources.add(node);
    if(node.shadow)resources.add(node.shadow);
    if(node.geometry)resources.add(node.geometry);
    for(const m of [node.material].flat()){
      if(!m||resources.has(m))continue;
      resources.add(m);
      for(const v of Object.values(m)){
        if(!v?.isTexture)continue;
        resources.add(v.renderTarget??v);
        if(v.image?.close)images.add(v.image);
      }
    }
  });
  for(const resource of resources)resource.dispose();
  for(const image of images)image.close();
  scene.clear();
}
