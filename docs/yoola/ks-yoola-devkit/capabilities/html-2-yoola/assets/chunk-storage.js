(function(U){
  // Commit the small manifest last. A failed multi-key write leaves the prior
  // save readable; never substitute an empty save when a chunk is missing.
  U.createChunkStorage=function(api,prefix){
    let serial=0;
    const meta=value=>value && typeof value==='object' && value.canvasChunks===1;
    const part=(key,id,index)=>key+':part:'+id+':'+index;
    const cleanup=(key,value)=>{if(meta(value))for(let i=0;i<value.count;i++){try{api.removeSync(part(key,value.id,i));}catch(_){}}};
    return {
      get(key){
        key=prefix+key;const value=api.getSync(key);
        if(!meta(value))return value??null;
        const chunks=[];
        for(let i=0;i<value.count;i++){
          const chunk=api.getSync(part(key,value.id,i));
          if(typeof chunk!=='string')throw Error('存档分片缺失，请保留数据并重试');
          chunks.push(chunk);
        }
        const text=chunks.join('');if(text.length!==value.length)throw Error('存档分片长度不一致，请保留数据');
        return text;
      },
      set(key,value){
        key=prefix+key;value=String(value);const previous=api.getSync(key);
        if(value.length<=100000){api.setSync(key,value);cleanup(key,previous);return;}
        const id=Date.now().toString(36)+'-'+(++serial),count=Math.ceil(value.length/100000);
        let written=0;
        try{
          for(let i=0;i<count;i++){api.setSync(part(key,id,i),value.slice(i*100000,(i+1)*100000));written++;}
          api.setSync(key,{canvasChunks:1,id,count,length:value.length});
        }catch(error){for(let i=0;i<written;i++){try{api.removeSync(part(key,id,i));}catch(_){}}throw error;}
        cleanup(key,previous);
      },
      remove(key){key=prefix+key;const previous=api.getSync(key);api.removeSync(key);cleanup(key,previous);}
    };
  };
})(window.AIGCUtils);
