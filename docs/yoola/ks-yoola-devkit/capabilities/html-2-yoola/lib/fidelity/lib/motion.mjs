// The JS test clock does not advance the browser's compositor timeline. Own
// reference animation currentTime explicitly; never disable animations in a
// temporal comparison. Call after each input and at each clock boundary.
export async function armReferenceMotion(page,selector='body'){
  await page.evaluate(selector=>{
    window.__fidelityMotion??=new Map();
    const freeze=()=>{
      const now=performance.now();
      for(const animation of document.getAnimations())if(!__fidelityMotion.has(animation)){
        __fidelityMotion.set(animation,{start:now});
        animation.pause();animation.currentTime=0;
      }
    };
    window.__fidelityMotionObserver?.disconnect();
    const observer=new MutationObserver(freeze);
    observer.observe(document.querySelector(selector),{subtree:true,attributes:true,childList:true});
    window.__fidelityMotionObserver=observer;
    freeze();
  },selector);
}
export async function sampleReferenceMotion(page){
  return page.evaluate(async()=>{
    window.__fidelityMotion??=new Map();const now=performance.now();
    for(const animation of document.getAnimations()){
      let record=__fidelityMotion.get(animation);
      if(!record){record={start:now};__fidelityMotion.set(animation,record);animation.pause();try{await animation.ready;}catch(error){if(error.name==='AbortError'){__fidelityMotion.delete(animation);continue;}throw error;}}
      animation.currentTime=Math.max(0,now-record.start);
    }
  });
}
export async function advanceMotion(session,ms,{quantum=16}={}){
  while(ms>0){const step=Math.min(ms,quantum);await session.advance(step);ms-=step;await sampleReferenceMotion(session.pages.reference.page);}
  await sampleReferenceMotion(session.pages.reference.page);
  await session.pages.candidate.page.evaluate(()=>window.__canvasFull?.draw());
}
