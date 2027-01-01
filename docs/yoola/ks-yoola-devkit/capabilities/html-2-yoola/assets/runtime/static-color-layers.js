// Cache only a color-filter surface whose actual drawing inputs are unchanged.
// Unknown live rasters, canvas drawing, backdrop sampling and moving descendants
// stay on the ordinary compositor. World placement is applied by the caller.
const colorOnly=value=>/^(?:(?:brightness|contrast|saturate|opacity|invert|sepia|grayscale|hue-rotate)\([^()]*\)\s*)+$/.test(value);
const sameMaterial=(a,b)=>a===b||!!a&&!!b&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>a[k]===b[k]);
const sameStyle=(a,b)=>{
  if(a===b)return true;
  // Layout may clone a small inline's style without changing any value. Include
  // inherited custom properties too: SVG paint may read them through its attrs.
  for(const k in a)if(!(k in b)||a[k]!==b[k])return false;
  for(const k in b)if(!(k in a))return false;
  return true;
};
export class StaticColorLayers {
  constructor(makeCanvas,{maxBytes=16*1024*1024,maxEntries=4}={}){this.makeCanvas=makeCanvas;this.maxBytes=maxBytes;this.maxEntries=maxEntries;this.entries=new Map();this.bytes=0;this.stats={hits:0,misses:0,skips:{}};}
  release(entry,keep=new Set()){for(const c of new Set([entry.surface,entry.output]))if(c&&!keep.has(c)){c.width=1;c.height=1;}}
  drop(root){const e=this.entries.get(root);if(e){this.entries.delete(root);this.bytes-=e.bytes;this.release(e);}}
  prune(){for(const [root]of this.entries)if(!root.isConnected||root.layoutHidden||!root.computed?.filter||root.computed.filter==='none')this.drop(root);}
  probe({root,nodes,host,filter,width,height,originX,originY},materialFor){
    const skip=reason=>{this.stats.skips[reason]=(this.stats.skips[reason]??0)+1;this.drop(root);return null;};
    if(!colorOnly(filter))return skip('spatial-filter');
    if(width*height*8>this.maxBytes)return skip('surface-budget');
    const motion=host.animationEvents,snapshot=[];
    for(const n of nodes){
      const s=n.computed??{};
      if(['canvas','input','select','textarea','video','image','use','animate','animatetransform','set','foreignobject'].includes(n.name))return skip('live-control-or-canvas');
      if(n!==root&&s.transform&&s.transform!=='none')return skip('descendant-transform');
      if(motion?.transitions.get(n)?.size||[...(motion?.running.get(n)?.values()??[])].some(a=>!a.ended))return skip('active-animation');
      if(s.backdropFilter&&s.backdropFilter!=='none'||s.mixBlendMode&&s.mixBlendMode!=='normal'||s.backgroundAttachment==='fixed')return skip('dependent-background');
      const material=materialFor(n);
      // A baked material is an immutable texture. An original image may have
      // animated frames without any scene-tree mutation, so do not infer that
      // it is static merely from its extension or URL.
      if(!material&&(n.name==='img'||/url\(/.test(s.backgroundImage??'')))return skip('unknown-live-image');
      const resources=material?[material.image,...Object.values(material.pseudoLayers??{}).map(layer=>host.images?.get(layer.file)),...(material.foregroundFile?[host.images?.get(material.foregroundFile)]:[])]:[];
      snapshot.push({node:n,style:s,material,resources,geometry:[n.box.x-root.box.x,n.box.y-root.box.y,n.box.width,n.box.height,n._scrollLeft??0,n._scrollTop??0]});
    }
    const size=host.size(),header=[root._skinRevision??0,size.width,size.height,size.dpr??1,host.fontRevision,host.animationEvents?.styles?.fontAliases,filter,width,height,originX,originY];
    const prior=this.entries.get(root),hit=prior&&header.every((v,i)=>v===prior.header[i])&&snapshot.length===prior.snapshot.length&&snapshot.every((v,i)=>{const old=prior.snapshot[i];return v.node===old.node&&sameStyle(v.style,old.style)&&v.geometry.every((n,j)=>n===old.geometry[j])&&v.resources.length===old.resources.length&&v.resources.every((r,j)=>r===old.resources[j])&&sameMaterial(v.material,old.material);});
    if(hit){this.stats.hits++;this.entries.delete(root);this.entries.set(root,prior);}else this.stats.misses++;
    return{root,header,snapshot,prior,hit:!!hit};
  }
  store(plan,{surface,output,painted}){
    const prior=this.entries.get(plan.root);if(prior){this.entries.delete(plan.root);this.bytes-=prior.bytes;this.release(prior,new Set([surface,output]));}
    const bytes=[...new Set([surface,output])].reduce((v,c)=>v+c.width*c.height*4,0),entry={header:plan.header,snapshot:plan.snapshot,surface,output,painted,bytes};
    this.entries.set(plan.root,entry);this.bytes+=bytes;
    while(this.entries.size>this.maxEntries||this.bytes>this.maxBytes)this.drop(this.entries.keys().next().value);
  }
}
