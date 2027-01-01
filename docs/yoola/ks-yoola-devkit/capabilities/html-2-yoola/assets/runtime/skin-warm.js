// This index is used only for bounded prefetch, never for selecting what to draw.
// Transient ancestor classes may introduce a strike/drag pose of the same image.
export function prefetchKey(key){
  const [chain,vars,visual]=JSON.parse(key);
  return JSON.stringify([chain.map(([tag,id,,index])=>[tag,id,index]),vars,visual]);
}
export function indexPrefetch(atlas){
  const index=new Map();
  for(const [key,records] of Object.entries(atlas)){
    const k=prefetchKey(key),items=index.get(k)??[];items.push(...records);index.set(k,items);
  }
  return index;
}
export function warmAppearances(exact,related,compare,limit=4){
  const seen=new Set(),result=[];
  for(const group of [exact,related])for(const item of group.slice().sort(compare)){
    const key=JSON.stringify([item.state??{},item.affineMatrix,item.affineOrigin,item.layerOrigin,item.rasterScale]);
    if(seen.has(key))continue;seen.add(key);result.push(item);if(result.length===limit)return result;
  }
  return result;
}
