/* Native touch extension. The original devkit files remain unchanged. */
(function(root){
  const bindings=[['start','onTouchStart','offTouchStart'],['move','onTouchMove','offTouchMove'],['end','onTouchEnd','offTouchEnd'],['cancel','onTouchCancel','offTouchCancel']];
  function bind(handlers){
    const api=typeof ks==='undefined'?null:ks;
    for(const [,on]of bindings)if(typeof api?.[on]!=='function')throw Error('Native touch API unavailable: '+on);
    let active=null,last=null,stopped=false;
    const registered=[];
    const point=touch=>{
      if(!touch)return null;
      const x=touch.clientX??touch.pageX??touch.x,y=touch.clientY??touch.pageY??touch.y;
      // Native touch coordinates already use logical window pixels. DPR is
      // applied to rendering only, not divided out of touch positions.
      return Number.isFinite(x)&&Number.isFinite(y)?{x,y,identifier:touch.identifier??0}:null;
    };
    const matching=list=>{for(let i=0;i<(list?.length||0);i++)if((list[i].identifier??0)===active)return list[i];return null;};
    function route(kind,event={}){
      if(stopped)return;
      const changed=event.changedTouches,all=event.touches;
      if(kind==='start'){
        if(active!==null)return;
        const p=point(changed?.[0]??all?.[0]??event);if(!p)return;
        active=p.identifier;last=p;handlers.start?.(p);return;
      }
      if(active===null)return;
      if(changed?.length&&!matching(changed))return;
      const p=point(matching(changed)??matching(all)??event)??last;
      if(kind==='move'){if(p){last=p;handlers.move?.(p);}return;}
      active=null;last=null;
      handlers[kind]?.(p);
    }
    for(const [kind,on,off]of bindings){const callback=event=>route(kind,event);api[on](callback);registered.push({off,callback});}
    function stop(){
      if(stopped)return;
      route('cancel');stopped=true;
      for(const {off,callback}of registered)if(typeof api[off]==='function')api[off](callback);
    }
    stop.cancel=()=>route('cancel');
    return stop;
  }
  root.KwaiTouch={bind};
})(typeof window!=='undefined'?window:globalThis);
