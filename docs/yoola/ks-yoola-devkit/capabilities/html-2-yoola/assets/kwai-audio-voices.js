/* Bounded cancellable native sound voices; official SDK files remain intact. */
(function(root){
  function create(limit,configuration={}){
    const api=configuration.api??(typeof ks==='undefined'?null:ks),voices=new Set(),stats={requested:0,submitted:0,playEvents:0,ended:0,errors:0};let hidden=false;
    if(typeof api?.createInnerAudioContext!=='function')throw Error('Native audio API unavailable');
    function stop(v){if(v.stopped)return;v.stopped=true;voices.delete(v);if(v.audio){try{v.audio.stop();v.audio.destroy();}catch{}}}
    function stopAll(){for(const v of [...voices])stop(v);}
    function play(src,options={}){
      if(hidden||!src||!(Number(options.volume??1)>0))return {stop(){}};
      while(voices.size>=limit)stop(voices.values().next().value);
      stats.requested++;const v={stopped:false,audio:null};voices.add(v);
      const ready=path=>{if(v.stopped||hidden)return;const a=v.audio=api.createInnerAudioContext();a.loop=false;a.volume=Math.max(0,Math.min(1,Number(options.volume??1)));if(Number.isFinite(options.rate))a.playbackRate=options.rate;a.onPlay?.(()=>stats.playEvents++);a.onEnded?.(()=>{stats.ended++;stop(v);});a.onError?.(error=>{stats.errors++;stop(v);console.warn('[Canvas2D audio]',src,error);});a.src=path;stats.submitted++;a.play();};
      const loader=root.AIGCUtils?.ResourceLoader;
      try{if(configuration.resolve)configuration.resolve(src,ready,error=>{
        if(v.stopped)return;
        stats.errors++;stop(v);console.warn('[Canvas2D audio]',src,String(error?.errMsg||error?.message||error));
      });else if(loader)loader.resolve(src,ready);else ready(src);}catch(error){stop(v);throw error;}
      return {stop:()=>stop(v)};
    }
    return {play,stopAll,visibility(value){hidden=!!value;if(hidden)stopAll();},get active(){return voices.size;},get stats(){return {...stats};}};
  }
  root.KwaiAudioVoices={create};
})(typeof window!=='undefined'?window:globalThis);
