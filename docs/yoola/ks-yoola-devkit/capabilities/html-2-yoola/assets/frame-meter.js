// Optional trial-only CanvasPort diagnostics. No DOM, storage or network.
// The meter never invalidates the scene to keep an animation running.
(function (U) {
  'use strict';
  const N = 600;
  function samples() {
    const values = new Float64Array(N);
    let count = 0, max = 0, long = 0, sum = 0;
    return {
      push(v) {
        if (!Number.isFinite(v) || v < 0) return;
        if (count >= N) sum -= values[count % N];
        values[count++ % N] = v;
        sum += v;
        if (v > 50) long++;
        if (v > max) max = v;
      },
      tail(n) {
        const a = [];
        for (let i = Math.max(0, count - Math.min(N,n)); i < count; i++) a.push(values[i % N]);
        return a;
      },
      info() {
        const a = this.tail(N).sort((a,b)=>a-b);
        return { count, window:a.length, max:count?max:null, over50:long,
          p95:a.length?a[Math.ceil(.95*a.length)-1]:null,
          rate:sum>0 && a.length>=2 ? Math.round(10000*a.length/sum)/10 : null };
      }
    };
  }
  const number = v=>Number.isFinite(v)?String(Math.round(v*10)/10):'—';
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  const inside=(r,e)=>e.x>=r.x&&e.y>=r.y&&e.x<r.x+r.w&&e.y<r.y+r.h;
  function mount(engine) {
    if (engine.frameMeter) return engine;
    const {frames,painter,layout} = engine;
    const host=painter.host,events=host.events,clock=()=>frames.now();
    if (!events || !host.frame || !host.cancelFrame || !frames.paintPending ||
        !frames.invalidate || !painter.draw || !Number.isFinite(layout.fullRuns))
      throw Error('Frame meter needs a CanvasPort frame loop and input host');
    let mode='ready', active=null, report=null, visible=!frames.hidden, pointer=null;
    let right=true, vertical=.30, raf=null, ui=false, pending=false, disposed=false;
    let live='—', lastLabel=0, overlayDrawing=false;
    const playing=()=>mode==='running' && visible && !disposed && !ui && !overlayDrawing;
    const counters=()=>({
      fullLayouts:layout.fullRuns,
      overlayBuilds:engine.overlayCache?.stats.builds??0, overlayHits:engine.overlayCache?.stats.hits??0,
      tileBuilds:engine.scrollCache?.stats.builds??0,tileHits:engine.scrollCache?.stats.hits??0,
      backgroundBuilds:engine.surfaceBudget?.stats.builds??0,backgroundHits:engine.surfaceBudget?.stats.hits??0
    });
    const original={paint:painter.draw,submit:frames.paintPending,invalidate:frames.invalidate,
      dispose:engine.dispose,visibility:host.onVisibility,pressure:host.memoryPressure};
    function breakSeries(){
      active.lastPaint=null;active.lastPulse=null;active.idleAt=null;active.idlePulses=0;
    }
    function pulse() {
      raf=null;
      if(!playing())return;
      const t=clock(),a=active;
      if(a.lastPulse!==null&&t>a.lastPulse)a.callback.push(t-a.lastPulse);
      a.lastPulse=t;
      // A responsive host with no pending game work is idle. Never discard a
      // long interval just because it was long (a blocked thread has no pulses).
      if(a.lastPaint!==null&&!frames.dirty&&!frames.callbacks.size&&!engine.motion?.moving){
        if(a.idleAt===null)a.idleAt=t;
        a.idlePulses++;
        if(a.idlePulses>=3 && t-a.idleAt>=200){a.lastPaint=null;a.breaks++;}
      }else{a.idleAt=null;a.idlePulses=0;}
      raf=host.frame(pulse);
    }
    function cancelPulse(){
      if(raf!==null)host.cancelFrame(raf);
      raf=null;
    }
    function commit(at,ms,input,direct){
      const a=active;
      a.paints++;
      if(direct)a.direct++;
      a.paint.push(ms);
      if(Number.isFinite(input))a.input.push(input);
      if(a.lastPaint!==null&&at>a.lastPaint)a.gap.push(at-a.lastPaint);
      a.lastPaint=at;a.idleAt=null;a.idlePulses=0;
      if(at-lastLabel>=250){
        const v=a.gap.tail(32);
        const total=v.reduce((n,v)=>n+v,0);
        live=v.length>=2&&total>0?String(Math.round(1000*v.length/total)):'—';
        lastLabel=at;
      }
    }
    function snapshot() {
      if(mode!=='running')return report;
      const a=active,now=clock(),m=counters(),size=host.size();
      for(const k in m)m[k]-=a.base[k];
      return {schema:1,width:size.width,height:size.height,dpr:size.dpr,deviceDpr:size.deviceDpr??size.dpr,
        durationMs:Math.round(a.elapsed+(visible?now-a.start:0)),requests:a.requests,merged:a.merged,
        repaints:a.paints,directPaints:a.direct,pressure:a.pressure,idleBreaks:a.breaks,...m,
        intervals:a.gap.info(),callbackIntervals:a.callback.info(),paint:a.paint.info(),input:a.input.info(),
        tailMs:a.gap.tail(64),cacheBytes:engine.surfaceBudget?.memory().cacheBytes??null};
    }
    function redraw(){
      if(!visible||disposed)return;
      ui=true;
      try{engine.draw();}finally{ui=false;}
    }
    function start(){
      if(disposed||mode==='running')return;
      report=null;mode='running';live='—';lastLabel=0;
      active={start:clock(),elapsed:0,paint:samples(),gap:samples(),callback:samples(),input:samples(),
        requests:0,merged:0,paints:0,direct:0,pressure:0,breaks:0,base:counters()};
      breakSeries();redraw();
      active.base=counters();active.start=clock();
      if(visible)raf=host.frame(pulse);
    }
    function stop(){
      if(mode!=='running')return report;
      report=snapshot();mode='summary';active=null;cancelPulse();
      console.log('[Yoola/FPS]',JSON.stringify(report));
      redraw();return report;
    }
    function fold(){if(mode==='summary'){mode='ready';redraw();}}
    function bounds(){
      const {width:w,height:h}=host.size(),gap=7,sw=mode==='running'?108:50,sh=mode==='running'?49:36;
      const minY=Math.min(Math.max((host.systemInfo?.safeArea?.top??0)+60,105),h*.36);
      const dock={x:right?w-sw-gap:gap,y:clamp(Math.round(h*vertical),minY,h-sh-12),w:sw,h:sh};
      const scale=Math.min(1.12,(w-20)/334,(h-26)/434);
      const x=(w-scale*334)/2,y=(h-scale*434)/2;
      const button=(vx,vy,vw,vh)=>({x:x+vx*scale,y:y+vy*scale,w:vw*scale,h:vh*scale});
      return {w,h,dock,x,y,scale,close:button(282,2,50,48),again:button(169,370,146,47),fold:button(19,370,142,47)};
    }
    function display(){
      if(!visible||disposed||U.overlayInput||overlayDrawing)return;
      const c=host.canvas.getContext('2d'),b=bounds(),x=b.dock.x,y=b.dock.y;
      const teal='#54ead2',muted='#b5c5d4',light='#f6fcff',bg='#0e1928',gold='#ffbd6e';
      function box(x,y,w,h,r,color){
        c.fillStyle=color;
        if(!r){c.fillRect(x,y,w,h);return;}
        c.beginPath();c.moveTo(x+r,y);c.lineTo(x+w-r,y);c.quadraticCurveTo(x+w,y,x+w,y+r);
        c.lineTo(x+w,y+h-r);c.quadraticCurveTo(x+w,y+h,x+w-r,y+h);c.lineTo(x+r,y+h);
        c.quadraticCurveTo(x,y+h,x,y+h-r);c.lineTo(x,y+r);c.quadraticCurveTo(x,y,x+r,y);c.closePath();c.fill();
      }
      function label(text,x,y,size,color,align='left',heavy=false){
        c.textAlign=align;c.textBaseline='middle';c.fillStyle=color;
        c.font=(heavy?'bold ':'')+size+'px sans-serif';c.fillText(String(text),x,y);
      }
      overlayDrawing=true;
      c.save();
      try{
        c.setTransform(host.canvas.width/b.w,0,0,host.canvas.height/b.h,0,0);
        c.globalAlpha=1;c.globalCompositeOperation='source-over';
        if('filter' in c)c.filter='none';
        if(mode!=='summary'){
          box(x,y,b.dock.w,b.dock.h,11,'rgba(13,25,40,.93)');
          if(mode==='ready'){
            box(x+7,y+14,6,8,2,teal);label('FPS',x+30,y+19,13,light,'center',true);
          }else{
            box(x+9,y+10,7,7,3,'#ff7e77');label(live+' FPS',x+24,y+15,15,teal,'left',true);
            label('重绘 '+active.paints,x+9,y+34,11,light);label('点停',x+99,y+34,11,muted,'right');
          }
          return;
        }
        const s=report,m=s.intervals;
        box(0,0,b.w,b.h,0,'rgba(3,9,17,.50)');
        c.translate(b.x,b.y);c.scale(b.scale,b.scale);
        box(0,0,334,434,18,bg);
        label('帧率检测',19,25,17,light,'left',true);
        label(number(s.durationMs/1000)+' 秒',109,26,12,muted);
        label('×',309,24,23,muted,'center');
        label(number(m.rate),19,66,32,teal,'left',true);
        label('绘制 FPS',19,94,12,muted);
        label(number(s.callbackIntervals.rate)+' Hz',315,66,21,light,'right',true);
        label('帧回调频率',315,94,12,muted,'right');
        box(19,111,296,40,6,'#1c2b40');
        if(!s.tailMs.length)label('暂无连续绘制，请在检测时操作游戏',167,131,12,muted,'center');
        const bars=s.tailMs;
        for(let i=0;i<bars.length;i++){
          const v=bars[i],h=Math.max(2,Math.min(34,v*.46)),step=286/bars.length;
          box(24+i*step,148-h,Math.max(1,step-1.5),h,0,v>50?'#ff8078':v>34?gold:teal);
        }
        const row=(i,name,value,warn=false)=>{
          const y=169+i*23;
          label(name,19,y,13,muted);label(value,315,y,13,warn?gold:light,'right',true);
        };
        row(0,'重绘请求 / 实际重绘',s.requests+' / '+s.repaints);
        row(1,'合并请求 / 完整布局',s.merged+' / '+s.fullLayouts);
        row(2,'底图创建 / 复用',s.overlayBuilds+' / '+s.overlayHits);
        row(3,'间隔 P95 / 最长',number(m.p95)+' / '+number(m.max)+' ms',m.p95>34);
        row(4,'绘制 / 输入 P95',number(s.paint.p95)+' / '+number(s.input.p95)+' ms',s.input.p95>50);
        row(5,'超过 50 ms 的间隔',m.over50+' / '+m.count,m.over50>0);
        row(6,'缓存 / 内存告警',(s.cacheBytes==null?'—':number(s.cacheBytes/1048576))+' MiB / '+s.pressure,s.pressure>0);
        label(s.width+'×'+s.height+'  ·  '+s.dpr+'×  ·  FPS 与 P95 取最近 '+N+' 个样本',167,335,11,muted,'center');
        label('截屏发给 Agent，附上刚才的操作',167,354,12,teal,'center');
        box(19,370,142,47,11,'#25364b');box(169,370,146,47,11,teal);
        label('收起',90,394,15,light,'center',true);label('重新检测',242,394,15,bg,'center',true);
      }finally{c.restore();overlayDrawing=false;}
    }
    frames.invalidate=function(...args){
      if(playing()){active.requests++;if(this.dirty)active.merged++;}
      return original.invalidate.apply(this,args);
    };
    painter.draw=function(...args){
      if(pending)return original.paint.apply(this,args);
      const measure=playing(),before=measure&&clock();
      const result=original.paint.apply(this,args);
      if(measure&&playing()){const end=clock();commit(end,end-before,undefined,true);}
      display();return result;
    };
    frames.paintPending=function(...args){
      const before=this.metrics.paints;
      let result;
      pending=true;
      try{result=original.submit.apply(this,args);}finally{pending=false;}
      if(this.metrics.paints!==before){
        if(playing()){
          const m=this.metrics.samples.at(-1);
          commit(m.at,m.paintMs,m.inputMs,false);
        }
        display();
      }
      return result;
    };
    function intercept(kind,e){
      if(kind==='start'){
        if(U.overlayInput)return false;
        const b=bounds();
        if(mode==='summary'){
          const hit=inside(b.close,e)||inside(b.fold,e)?'fold':inside(b.again,e)?'again':'blank';
          pointer={hit};return true;
        }
        if(!inside(b.dock,e))return false;
        pointer={x:e.x,y:e.y,hit:'dock'};return true;
      }
      if(!pointer)return false;
      const saved=pointer;
      if(kind!=='move')pointer=null;
      if(kind==='cancel'||U.overlayInput)return true;
      if(saved.hit==='dock'){
        if(Math.hypot(e.x-saved.x,e.y-saved.y)>7)saved.moved=true;
        if(kind==='end'){
          if(saved.moved){const b=bounds();right=e.x>=b.w/2;vertical=clamp(e.y/b.h,0,1);redraw();}
          else if(mode==='ready')start();else stop();
        }
      }else if(kind==='end'){
        const b=bounds();
        if(saved.hit==='fold'&&(inside(b.close,e)||inside(b.fold,e)))fold();
        else if(saved.hit==='again'&&inside(b.again,e))start();
      }
      return true;
    }
    for(const key of ['start','move','end','cancel','wheel','key']){
      if(typeof events[key]!=='function')continue;
      original[key]=events[key];
      events[key]=function(e,...args){
        if(key==='key'||key==='wheel'){
          if(!U.overlayInput&&mode==='summary')return true;
        }else if(intercept(key,e))return true;
        return original[key].call(this,e,...args);
      };
    }
    host.onVisibility=function(hidden){
      if(visible===!!hidden){
        pointer=null;
        if(mode==='running'){
          if(hidden){active.elapsed+=clock()-active.start;cancelPulse();}
          else active.start=clock();
          breakSeries();
        }
        visible=!hidden;
        if(visible&&mode==='running')raf=host.frame(pulse);
      }
      return original.visibility?.call(host,hidden);
    };
    host.memoryPressure=function(...args){
      if(playing())active.pressure++;
      return original.pressure?.apply(this,args);
    };
    engine.dispose=function(...args){
      disposed=true;cancelPulse();active=null;pointer=null;
      for(const k of ['start','move','end','cancel','wheel','key'])if(original[k])events[k]=original[k];
      painter.draw=original.paint;frames.paintPending=original.submit;frames.invalidate=original.invalidate;
      host.onVisibility=original.visibility;host.memoryPressure=original.pressure;
      return original.dispose.apply(this,args);
    };
    engine.frameMeter={start,stop,fold,snapshot,bounds,get mode(){return mode}};
    display();return engine;
  }
  U.canvasReady=U.canvasReady.then(mount);
})(globalThis.AIGCUtils);
