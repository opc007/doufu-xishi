import {parse} from 'css-what';

// These predicates depend only on live tag/id/class/attribute identities and
// ancestor chains. Stateful, sibling, structural and opaque selectors keep
// the ordinary per-node matcher. css-select remains the matching authority.
export function identitySelector(selector,cache,compile) {
  let ast;try{ast=parse(selector);}catch{return null;}
  const classes=new Set(),ids=new Set(),attributes=new Set();
  const safe=branches=>branches.every(branch=>branch.every(t=>{
    if(t.namespace!=null)return false;
    if(['tag','universal','child','descendant'].includes(t.type))return true;
    if(t.type==='attribute'){
      const name=t.name.toLowerCase();if(name==='style')return false;
      if(name==='class'&&t.action==='element'&&t.ignoreCase!==true)classes.add(t.value);
      else if(name==='id'&&t.action==='equals'&&t.ignoreCase!==true)ids.add(t.value);
      else attributes.add(name);
      return true;
    }
    return t.type==='pseudo'&&['is','where','not'].includes(t.name)&&Array.isArray(t.data)&&safe(t.data);
  }));
  if(!safe(ast))return null;
  const predicate=compile();
  for(const c of classes)cache.classes.add(c);for(const id of ids)cache.ids.add(id);
  cache.attributes??=new Set();for(const name of attributes)cache.attributes.add(name);
  predicate.simple=true;return predicate;
}
