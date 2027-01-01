// Exact fast path for simple tag/class/id compounds and child/descendant axes.
// A Styles instance shares identical compounds and prefixes across its rules.
export const selectorCache=()=>({compounds:new Map(),prefixes:new Map(),ids:new Set(),classes:new Set()});
function saved(table,n,epoch,value){if(epoch===undefined)return value;let e=table.get(n);if(e){e.epoch=epoch;e.value=value;}else table.set(n,{epoch,value});return value;}
export function simpleSelector(selector,cache=selectorCache()){
 const parts=String(selector).trim().match(/[^\s>]+|>/g);if(!parts?.length)return null;
 const tokens=[],axes=[];let child=false;
 for(const part of parts){if(part==='>'){if(!tokens.length||child)return null;child=true;continue;}if(!/^(?:[a-z][\w-]*|\*)?(?:[.#][\w-]+)*$/i.test(part))return null;if(tokens.length)axes.push(child?'child':'descendant');child=false;tokens.push(part);}if(child)return null;
 let prefix,key='';
 for(let i=0;i<tokens.length;i++){
  const token=tokens[i];let compound=cache.compounds.get(token);
  if(!compound){
   const tag=token.match(/^[a-z][\w-]*/i)?.[0]?.toLowerCase(),ids=[...token.matchAll(/#([\w-]+)/g)].map(m=>m[1]),classes=[...token.matchAll(/\.([\w-]+)/g)].map(m=>m[1]),records=new WeakMap();
   for(const id of ids)cache.ids.add(id);for(const name of classes)cache.classes.add(name);
   compound=n=>{if(n?.nodeType!==1)return false;const epoch=n.tree?.selectorRevision,e=records.get(n);if(epoch!==undefined&&e?.epoch===epoch)return e.value;
    let value=!tag||n.name===tag;for(const id of ids)if(n.id!==id)value=false;
    if(value&&classes.length){const text=n.className;let c=n._selectorClasses;if(c?.value!==text)n._selectorClasses=c={value:text,set:new Set(text.split(/\s+/))};for(const name of classes)if(!c.set.has(name))value=false;}
    return saved(records,n,epoch,value);
   };cache.compounds.set(token,compound);
  }
  key+=(i?' '+axes[i-1]+' ':'')+token;
  let node=cache.prefixes.get(key);
  if(!node){
   const prior=prefix,direct=axes[i-1]==='child',matches=new WeakMap(),ancestors=new WeakMap();
   node={match(n){if(!n)return false;const epoch=n.tree?.selectorRevision,e=matches.get(n);if(epoch!==undefined&&e?.epoch===epoch)return e.value;return saved(matches,n,epoch,compound(n)&&(!prior||(direct?prior.match(n.parentElement):prior.any(n.parentElement))));},any(n){
    if(!n)return false;const epoch=n.tree?.selectorRevision,trail=[];let value=false;
    for(let p=n;p;p=p.parentElement){const e=ancestors.get(p);if(epoch!==undefined&&e?.epoch===epoch){value=e.value;break;}trail.push(p);if(node.match(p)){value=true;break;}}
    for(const p of trail)saved(ancestors,p,epoch,value);return value;
   }};cache.prefixes.set(key,node);
  }
  prefix=node;
 }
 prefix.match.simple=true;return prefix.match;
}
