// One native rAF drives source callbacks and painting. A callback which changes
// the scene is painted in this frame, rather than scheduling a second rAF.
export class FrameLoop {
  constructor(host, paint, report) {
    this.host=host;this.paint=paint;this.report=report;
    this.callbacks=new Map();this.next=0;this.dirty=false;this.handle=null;
    this.metrics={frames:0,paints:0,inputPaints:0,maxInputMs:0,maxPaintMs:0,samples:[]};
  }
  now(){return this.host.now?.()??Date.now();}
  schedule(){
    if(this.handle!==null||this.hidden||this.inFrame||this.disposed)return;
    this.handle=this.host.frame(()=>this.tick());
  }
  request(fn){const id=++this.next;this.callbacks.set(id,fn);this.schedule();return id;}
  cancel(id){this.callbacks.delete(id);}
  invalidate(){this.dirty=true;this.schedule();}
  input(){this.inputAt??=this.now();this.invalidate();}
  finishInput(){
    // Commit a completed tap after its handlers and queued microtasks. The
    // source's rAF callbacks retain their original native-frame boundary.
    // Start/move still coalesce, so a tap contributes one real input sample.
    if(this.inputFlushQueued)return;this.inputFlushQueued=true;
    Promise.resolve().then(()=>{
      this.inputFlushQueued=false;
      if(this.hidden||this.disposed||this.inFrame||!this.dirty||this.inputAt===undefined||this.host.canCommitInput?.()===false)return;
      this.inFrame=true;this.host.frameTime=this.now();
      try{this.paintPending(null,'input-end');}finally{
        delete this.host.frameTime;this.inFrame=false;
        if(this.dirty||this.callbacks.size)this.schedule();
      }
    });
  }
  tick(){
    this.handle=null;if(this.hidden||this.disposed)return;
    this.inFrame=true;const now=this.now();this.host.frameTime=now;this.metrics.frames++;
    const interval=this.lastAt===undefined?null:now-this.lastAt;this.lastAt=now;
    const callbacks=[...this.callbacks];this.callbacks.clear();
    for(const [,fn]of callbacks)try{fn(now);}catch(e){this.report(e);}
    this.paintPending(interval,'frame');
    delete this.host.frameTime;this.inFrame=false;
    if(this.dirty||this.callbacks.size)this.schedule();
  }
  paintPending(interval,trigger){
    if(this.dirty){
      this.dirty=false;const started=this.now();
      try{this.paint();}catch(e){this.report(e);}
      const ended=this.now(),duration=ended-started,m=this.metrics;m.paints++;
      m.maxPaintMs=Math.max(m.maxPaintMs,duration);
      const sample={paintId:m.paints,paintMs:duration,at:ended,intervalMs:interval,trigger};
      if(this.inputAt!==undefined){sample.inputMs=ended-this.inputAt;m.inputPaints++;m.maxInputMs=Math.max(m.maxInputMs,sample.inputMs);delete this.inputAt;}
      m.samples.push(sample);if(m.samples.length>180)m.samples.shift();
      if(this.measurement){const window=this.measurement;window.total++;if(window.samples.length<window.limit)window.samples.push(sample);else window.overflow=true;}
    }
  }
  beginMeasurement({limit=12000}={}){
    if(!Number.isInteger(limit)||limit<1||limit>100000)throw new Error('Invalid performance measurement limit');
    if(this.measurement)throw new Error('Performance measurement already active');
    this.measurement={startedAt:this.now(),limit,total:0,overflow:false,samples:[]};
  }
  endMeasurement(){
    if(!this.measurement)throw new Error('No active performance measurement');
    const window=this.measurement;delete this.measurement;
    return {...this.snapshot(window.samples),startedAt:window.startedAt,endedAt:this.now(),total:window.total,overflow:window.overflow,samples:window.samples};
  }
  snapshot(samples=this.metrics.samples){
    const stats=key=>{const a=samples.map(s=>s[key]).filter(Number.isFinite).sort((a,b)=>a-b);return {count:a.length,p50:a[Math.floor(a.length*.5)]??0,p95:a[Math.floor(a.length*.95)]??0,max:a.at(-1)??0};};
    const gap=stats('intervalMs');
    return {build:'html-to-yoola-1.1.0',frames:this.metrics.frames,paint:stats('paintMs'),inputToPaint:stats('inputMs'),frameInterval:gap,estimatedFps:gap.p50?Math.round(1000/gap.p50):0};
  }
  visibility(hidden){
    this.hidden=hidden;delete this.lastAt;
    if(hidden&&this.handle!==null){this.host.cancelFrame?.(this.handle);this.handle=null;}
    if(!hidden){this.dirty=true;this.schedule();}
  }
  dispose(){this.disposed=true;this.host.cancelFrame?.(this.handle);this.handle=null;this.callbacks.clear();}
}
