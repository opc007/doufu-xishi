// Direct Canvas2D adapter. Only the clock and the optional atlas decoder are shared
// with the page compiler. No style engine, document tree or HTML layout is loaded.
import {FrameLoop} from '../runtime/frame-loop.js';
import {createGame} from 'native:game';
export {unpack as decodeAssetMap} from '../runtime/packed-data.js';

export async function start(host, settings) {
  const canvas=host.canvas, ctx=canvas.getContext('2d');
  if (!ctx) throw Error('Cannot obtain the native Canvas2D context');
  const layout={fullRuns:0};
  let view, game, needsLayout=true, pendingInput, disposed=false, tapPending=false;
  const painter={host, draw(){
    if (disposed) return;
    if (needsLayout) arrange();
    ctx.save();
    try {
      ctx.setTransform(canvas.width/view.width,0,0,canvas.height/view.height,0,0);
      ctx.clearRect(0,0,view.width,view.height);
      game.paint(ctx, view);
    } finally { ctx.restore(); }
  }};
  const frames=new FrameLoop(host,()=>painter.draw(), error=>{throw error;});
  function requestPaint() {
    if (disposed) return;
    if (pendingInput !== undefined) frames.inputAt??=pendingInput;
    frames.invalidate();
  }
  function arrange() {
    const s=host.size();
    if (![s.width,s.height,s.dpr].every(v=>Number.isFinite(v)&&v>0)) throw Error('Invalid viewport');
    view={...s,safeArea:host.systemInfo?.safeArea};
    const w=Math.round(s.width*s.dpr), h=Math.round(s.height*s.dpr);
    if(canvas.width!==w)canvas.width=w;
    if(canvas.height!==h)canvas.height=h;
    needsLayout=false;
    game.layout(view);
    layout.fullRuns++;
  }
  const api={
    host, settings, now:()=>frames.now(),
    invalidate:requestPaint,
    relayout(){needsLayout=true;requestPaint();},
    requestFrame:fn=>frames.request(fn), cancelFrame:id=>frames.cancel(id)
  };
  game=await createGame(api);
  for(const key of ['getState','layout','paint','input']) {
    if(typeof game?.[key]!=='function')throw Error('Native game missing '+key);
  }
  function input(kind,event) {
    if(disposed||frames.hidden)return false;
    // An accepted, stationary tap can submit once after synchronous state changes.
    // Leave scrolling, cancellation and active animation on the shared frame clock.
    const tapEnd=kind==='end'&&tapPending;
    if(kind!=='key')tapPending=kind==='start';
    pendingInput=frames.now();
    try {
      if(needsLayout)arrange();
      const handled=game.input(kind,event,view);
      if(typeof handled!=='boolean')throw Error('input must return a synchronous boolean');
      if(handled&&tapEnd&&frames.dirty&&!frames.callbacks.size)frames.finishInput();
      return handled;
    } finally {pendingInput=undefined;}
  }
  const events={resize:api.relayout};
  for(const key of ['start','move','end','cancel','wheel','key'])events[key]=e=>input(key,e);
  const priorVisibility=host.onVisibility, priorPressure=host.memoryPressure;
  host.onVisibility=hidden=>{
    priorVisibility?.call(host,hidden);
    if(disposed)return;
    if(hidden){tapPending=false;delete frames.inputAt;}
    frames.visibility(hidden);
    game.visibility?.(hidden);
  };
  host.memoryPressure=()=>{
    priorPressure?.call(host);
    if(!disposed)game.memoryPressure?.();
  };
  const fidelity={getState:()=>game.getState()};
  if(game.getFullState)fidelity.getFullState=()=>game.getFullState();
  const engine={
    renderer:'native-canvas2d', frames, layout, painter, global:{__fidelity:fidelity},
    draw:()=>painter.draw(),
    async settleAssets(){
      await game.settleAssets?.();
      if(frames.dirty)frames.paintPending(null,'settle');
      else if(!frames.metrics.paints)painter.draw();
    },
    dispose(){
      if(disposed)return;
      disposed=true;
      frames.dispose();
      host.unbindInput?.();
      host.onVisibility=priorVisibility;host.memoryPressure=priorPressure;
      game.dispose?.();
    }
  };
  host.bind(events);
  arrange();
  requestPaint();
  return engine;
}
