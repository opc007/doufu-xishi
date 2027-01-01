// One persistent controller per independently scrolling surface. The caller owns
// hit testing, coordinates and the lifetime of the surface. All units are logical.
export function createScroller(api,{slop=6,decay=210}={}) {
  if(!Number.isFinite(slop)||slop<0||!Number.isFinite(decay)||decay<=0)throw Error('Invalid scroll parameters');
  let top=0,max=0,extent=0,drag=null,glide=null;
  function set(value) {
    if(!Number.isFinite(value))throw Error('Invalid scroll position');
    const next=Math.min(max,Math.max(0,value));
    if(next===top)return false;
    top=next;api.invalidate();return true;
  }
  function stop(){
    if(glide)api.cancelFrame(glide.frame);
    glide=null;
  }
  function cancel(){stop();drag=null;}
  function coast(speed,now) {
    const state={time:now,speed};
    glide=state;
    function tick(time) {
      if(glide!==state)return;
      const dt=time-state.time;
      if(dt<0||dt>160){glide=null;return;}
      const f=Math.exp(-dt/decay);
      if(dt)set(top+state.speed*decay*(1-f));
      state.speed*=f;state.time=time;
      if(!top||top>=max||Math.abs(state.speed)<.025){glide=null;return;}
      state.frame=api.requestFrame(tick);
    }
    state.frame=api.requestFrame(tick);
  }
  function move(y) {
    if(!drag)return;
    const d=drag,now=api.now(),distance=d.first-y;
    if(!d.moved&&Math.abs(distance)<=slop)return;
    const delta=d.moved?d.last-y:distance-Math.sign(distance)*slop;
    d.last=y;d.moved=true;
    const prev=top;
    set(top+delta);
    const dt=now-d.time;
    if(dt>0)d.speed=dt<=90?(top-prev)/dt:0;
    else if(prev===top)d.speed=0;
    d.time=now;
  }
  return {
    get offset(){return top;},get active(){return !!drag;},get moving(){return !!glide||!!drag?.moved;},
    configure(height,content){
      if(!Number.isFinite(height)||height<=0||!Number.isFinite(content)||content<0)throw Error('Invalid scroll extent');
      extent=height;max=Math.max(0,content-height);set(top);
    },
    start(y){
      const interrupted=!!glide;stop();
      drag={first:y,last:y,speed:0,time:api.now(),moved:false,interrupted};
    },
    move,
    end(y){
      if(!drag)return false;
      if(y!==drag.last)move(y);
      const d=drag;drag=null;
      const now=api.now();
      if(d.moved&&Math.abs(d.speed)>.18&&now-d.time<65)coast(d.speed,now);
      return !d.moved&&!d.interrupted;
    },
    cancel,
    jump(value){cancel();set(value);},
    rows(rowHeight,count,extra=1){
      if(!(Number.isFinite(rowHeight)&&rowHeight>0&&Number.isInteger(count)&&count>=0&&Number.isInteger(extra)&&extra>=0))throw Error('Invalid row window');
      const first=Math.min(count,Math.max(0,Math.floor(top/rowHeight)-extra));
      return {first,end:Math.min(count,Math.ceil((top+extent)/rowHeight)+extra),y:first*rowHeight-top};
    }
  };
}
