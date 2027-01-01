(function(U){
  function cancelled(){return Object.assign(Error('已取消领取'),{code:'AD_CANCELLED',userMessage:'已取消领取'});}
  U.PlatformActions={
    async rewarded(engine,count=1,native=false){
      for(let n=0;n<count;n++){
        if(!native){
          const preview=engine?.painter?.host?.previewReward;
          if(typeof preview!=='function')throw Object.assign(Error('预览不可用'),{code:'PREVIEW_UNAVAILABLE'});
          await preview(engine,cancelled);continue;
        }
        const id=window.KwaiAdConfig?.rewardedAdUnitId;
        if(!id || /^__/.test(id))throw Object.assign(Error('领取通道暂未配置，请稍后再试'),{code:'AD_NOT_CONFIGURED',userMessage:'领取通道暂未配置，请稍后再试'});
        await new Promise((resolve,reject)=>KwaiAd.showRewarded(resolve,()=>reject(cancelled())));
      }
    },
    share(){return new Promise((resolve,reject)=>KwaiRepost.shareAppMessage({query:{from:'canvas-share'},onSuccess:resolve,onCancel:()=>reject(Error('已取消分享')),onFail:reject}));},
    shortcut(){return new Promise((resolve,reject)=>KwaiShortcut.add({onSuccess:resolve,onFail:reject}));}
  };
})(window.AIGCUtils);
