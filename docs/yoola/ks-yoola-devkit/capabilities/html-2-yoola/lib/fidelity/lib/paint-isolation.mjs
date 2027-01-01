// These functions execute in the reference browser. Never round-trip cssText:
// serializing an unrelated percentage can lose precision and move the scene.
export function beginPaintIsolation({id,neutralFilters=false,liveFilter=false,underlay=false}) {
  const target=document.querySelector('[data-skin-export="'+id+'"]');if(!target)throw Error('Missing affine isolation target');
  const ink=getComputedStyle(target),inherited=Object.fromEntries(['color','-webkit-text-fill-color','-webkit-text-stroke-color'].map(k=>[k,ink.getPropertyValue(k)]));
  const state=window.__skinPaintIsolation={records:[]},animations=document.getAnimations();
  const camel=k=>k.replace(/-([a-z])/g,(_,c)=>c.toUpperCase());
  for(let p=target;p;p=p.parentElement) {
    const style=getComputedStyle(p),overrides={opacity:'1'};
    if(neutralFilters&&(p!==target||liveFilter)&&style.filter!=='none')overrides.filter='opacity(1)';
    if(!underlay&&p!==target)Object.assign(overrides,{'background-color':'transparent','background-image':'none','border-top-color':'transparent','border-right-color':'transparent','border-bottom-color':'transparent','border-left-color':'transparent','box-shadow':'none','text-shadow':'none','outline-color':'transparent','color':'transparent','-webkit-text-fill-color':'transparent','-webkit-text-stroke-color':'transparent'});
    if(!underlay&&p===target)Object.assign(overrides,inherited);
    state.records.push({element:p,stylePresent:p.hasAttribute('style'),overrides,before:Object.fromEntries(Object.keys(overrides).map(k=>[k,style.getPropertyValue(k)])),originals:new Map(),pending:['background','border','border-color'].map(k=>[k,p.style.getPropertyValue(k),p.style.getPropertyPriority(k)]).filter(([,v])=>v.includes('var(')),effects:animations.filter(a=>a.effect?.target===p&&!a.effect.pseudoElement).map(animation=>({animation,frames:animation.effect.getKeyframes(),time:animation.currentTime,changed:false}))});
  }
  const set=(record,key,value)=>{const p=record.element;if(!record.originals.has(key))record.originals.set(key,[p.style.getPropertyValue(key),p.style.getPropertyPriority(key)]);p.style.setProperty(key,value,'important');};
  // Keep existing transitions alive. Exclude inactive properties before any
  // temporary change, so neutralization cannot start new opacity transitions.
  for(const record of state.records){const active=[...new Set(record.effects.map(e=>e.animation.transitionProperty).filter(Boolean))];set(record,'transition-property',active.join(',')||'none');}
  for(const record of state.records) {
    for(const [key,value]of Object.entries(record.overrides)) {
      const property=camel(key),affected=record.effects.filter(e=>e.frames.some(f=>property in f||key in f));
      if(affected.length){for(const effect of affected){effect.patches??={};effect.patches[property]=value;effect.changed=true;}}
      else set(record,key,value);
    }
    for(const effect of record.effects)if(effect.changed)effect.animation.effect.setKeyframes(effect.frames.map(frame=>({...frame,...effect.patches})));
  }
  // Inline !important can outrank a CSS keyframe animation. Preserve that
  // declaration through a targeted override without touching layout values.
  for(const record of state.records)if(Math.abs(Number(getComputedStyle(record.element).opacity)-1)>1e-7){
    if(record.effects.some(e=>e.animation.transitionProperty==='opacity'))throw Error('Cannot neutralize active opacity transition without changing its timing');
    set(record,'opacity','1');
  }
}

export function endPaintIsolation() {
  const state=window.__skinPaintIsolation;if(!state)return;
  const restore=(p,key,[value,priority])=>value?p.style.setProperty(key,value,priority):p.style.removeProperty(key);
  const clearAbsent=()=>{for(const record of state.records)if(!record.stylePresent&&!record.element.style.length){void record.element.getAttribute('style');record.element.removeAttribute('style');}};
  try {
    for(const record of state.records){for(const [key,value]of record.originals)if(key!=='transition-property')restore(record.element,key,value);for(const [key,value,priority]of record.pending)record.element.style.setProperty(key,value,priority);}
    // Commit the original static paint values while their transitions remain
    // excluded; only then restore original keyframes and transition rules.
    for(const record of state.records)void getComputedStyle(record.element).opacity;
    for(const record of state.records)for(const effect of record.effects)if(effect.changed){effect.animation.effect.setKeyframes(effect.frames);if(effect.animation.currentTime!==effect.time)effect.animation.currentTime=effect.time;}
    for(const record of state.records){const value=record.originals.get('transition-property');if(value)restore(record.element,'transition-property',value);}
    clearAbsent();
    for(const record of state.records){const actual=getComputedStyle(record.element);for(const [key,value]of Object.entries(record.before))if(actual.getPropertyValue(key)!==value)throw Error('Affine isolation changed source paint after restore: '+key+' expected '+value+' got '+actual.getPropertyValue(key));}
  }finally{clearAbsent();delete window.__skinPaintIsolation;}
}
