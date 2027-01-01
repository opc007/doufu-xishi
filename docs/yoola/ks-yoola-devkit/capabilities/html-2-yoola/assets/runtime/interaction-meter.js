// Optional on-device measurements. Aggregate at gesture end; no user input,
// DOM text, paths, game state or tap coordinates go into this trace.
export function installInteractionMeter(engine,controls,host) {
  const {frames}=engine;
  const visible=host.onVisibility,dispose=engine.dispose;
  let group,deadline;
  function counters(){
    const s=engine.scrollCache?.stats,b=engine.surfaceBudget?.stats,l=engine.renderPower?.stats;
    return {scrollFrames:s?.frames??0,scrollMisses:s?.coldFrames??0,scrollBuilds:s?.builds??0,
      backgroundReuses:b?.hits??0,underlayReuses:l?.hits??0,overlayReuses:engine.overlayCache?.stats.hits??0};
  }
  function summary(samples) {
    if(!samples.length)return null;
    const sorted=samples.slice().sort((a,b)=>a-b);
    return {count:sorted.length,mean:+(sorted.reduce((a,b)=>a+b,0)/sorted.length).toFixed(2),
      p95:sorted[Math.ceil(.95*sorted.length)-1],max:sorted[sorted.length-1]};
  }
  function reset(){clearTimeout(deadline);group=null;}
  function finish(){
    if(!group)return;
    const g=group,current=counters();
    for(const key in current)current[key]-=g.before[key];
    const {width,height,dpr,deviceDpr}=host.size();
    const result={width,height,dpr,deviceDpr:deviceDpr??dpr,gestures:g.gestures,moves:g.moves,
      paint:summary(g.paint),inputToSubmit:summary(g.inputs),moveInterval:summary(g.moveTimes),
      activeIntervals:summary(g.intervals),coalesced:g.moves>g.inputs.length,overflow:g.overflow,
      ...current,surfaces:engine.surfaceBudget.memory()};
    reset();
    engine.lastInteraction=result;
    console.log('[Yoola/interaction]',JSON.stringify(result));
  }
  const add=(list,n)=>{if(list.length<1200)list.push(n);else group.overflow=true;};
  for(const phase of ['start','move','end','cancel']){
    const original=controls[phase];
    controls[phase]=function(...args){
      if(phase==='start'){
        clearTimeout(deadline);
        group??={before:counters(),gestures:0,moves:0,inputs:[],intervals:[],moveTimes:[],paint:[],overflow:false};
        group.gestures++;group.lastMove=undefined;group.lastFrame=undefined;group.dragging=false;
      }
      if(group && phase==='move'){
        const at=frames.now();
        group.dragging=true;group.moves++;
        if(group.lastMove!==undefined)add(group.moveTimes,at-group.lastMove);
        group.lastMove=at;
      }
      const value=original.apply(this,args);
      if(group && (phase==='end'||phase==='cancel')){
        group.dragging=false;clearTimeout(deadline);deadline=setTimeout(finish,800);
      }
      return value;
    };
  }
  const paintPending=frames.paintPending;
  frames.paintPending=function(...args){
    const count=this.metrics.paints;
    paintPending.apply(this,args);
    if(!group||this.metrics.paints===count)return;
    const sample=this.metrics.samples.at(-1);
    add(group.paint,sample.paintMs);
    if(sample.inputMs!==undefined)add(group.inputs,sample.inputMs);
    if(group.dragging&&sample.inputMs!==undefined){
      if(group.lastFrame!==undefined)add(group.intervals,sample.at-group.lastFrame);
      group.lastFrame=sample.at;
    }
  };
  host.onVisibility=hidden=>{if(hidden)reset();visible?.(hidden);};
  engine.dispose=()=>{reset();dispose.call(engine);};
}
