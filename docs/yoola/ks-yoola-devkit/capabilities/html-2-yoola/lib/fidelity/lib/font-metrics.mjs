// Build-time measurement only. The uploaded runtime consumes plain numbers.
export async function captureFontMetrics(page){
 return page.evaluate(async()=>{
  const list=new Map(),observedPairs=new Map();
  for(const node of document.querySelectorAll('body *')){
   if(['SCRIPT','STYLE','LINK'].includes(node.tagName))continue;
   const text=[...node.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join('').trim();
   for(const pseudo of ['', '::before','::after']){
   const s=getComputedStyle(node,pseudo||null);if(pseudo&&(!s.content||['none','normal'].includes(s.content)||s.display==='none'))continue;
   const canvas=document.createElement('canvas').getContext('2d');canvas.font=[s.fontStyle,s.fontWeight,s.fontSize,s.fontFamily].join(' ');
   const font=canvas.font;
   const lang=(node.closest('[lang]')?.lang||document.documentElement.lang||'und').toLowerCase();
   const pairKey=font+'|'+lang,pairs=observedPairs.get(pairKey)??new Set();
   const chars=[...text];for(let i=1;i<chars.length;i++)if(/[、。，．：；！？）》」』】〕〉”’]/.test(chars[i-1])&&/[、。，．：；！？）》」』】〕〉”’]/.test(chars[i]))pairs.add(chars[i-1]+chars[i]);observedPairs.set(pairKey,pairs);
   for(const kind of ['latin','cjk'])list.set(font+'|'+s.lineHeight+'|'+kind+'|'+lang,{font,kind,lang,fontStyle:s.fontStyle,fontWeight:s.fontWeight,fontSize:s.fontSize,fontFamily:s.fontFamily,line:s.lineHeight});
   }
  }
  const normalMetrics={},lineMetrics={};
  await Promise.all([...new Set([...list.values()].filter(x=>parseFloat(x.fontSize)>0).map(x=>x.font))].map(font=>document.fonts.load(font,'国Mg、。，．：；！？）》」』】〕〉”’')));await document.fonts.ready;
  const probe=document.createElement('div');probe.style.cssText='all:initial!important;position:fixed!important;left:-10000px!important;top:0!important;visibility:hidden!important;padding:0!important;border:0!important;margin:0!important;white-space:nowrap!important;width:max-content!important;display:block!important;';document.body.appendChild(probe);
  const punctuation=new Map(),cached=window.__yoolaPunctuationMetrics??=new Map();
  try{for(const item of list.values()){
   for(const key of ['fontStyle','fontWeight','fontSize','fontFamily'])probe.style.setProperty(key.replace(/[A-Z]/g,m=>'-'+m.toLowerCase()),item[key],'important');probe.style.setProperty('line-height',item.line,'important');
   probe.replaceChildren(document.createTextNode(item.kind==='cjk'?'国':'Mg'));
   const marker=document.createElement('span');marker.style.cssText='all:initial!important;font:inherit!important;line-height:inherit!important;display:inline-block!important;position:static!important;vertical-align:baseline!important;width:0!important;height:0!important;padding:0!important;border:0!important;margin:0!important;';probe.appendChild(marker);
   const r=probe.getBoundingClientRect(),baseline=marker.getBoundingClientRect().top-r.top;
   if(item.line==='normal')normalMetrics[item.font+'|'+item.kind]={height:r.height,baseline};
   else{const h=Math.floor(parseFloat(item.line)*64)/64;lineMetrics[item.font+'|'+h+'|'+item.kind]={height:r.height,baseline};}
   const middle=document.createElement('span');middle.style.cssText=marker.style.cssText;middle.style.setProperty('vertical-align','middle','important');probe.appendChild(middle);
   const xHeight=2*(marker.getBoundingClientRect().top-middle.getBoundingClientRect().top);
   if(Number.isFinite(xHeight)&&xHeight>0)lineMetrics[item.font+'|x-height']={height:xHeight};
   punctuation.set(item.font+'|'+item.lang,item);
  }
  for(const [key,item]of punctuation){
   const cacheKey=document.fonts.size+'|'+key;let values=cached.get(cacheKey);
   if(!values){
    values={};const c=document.createElement('canvas').getContext('2d');c.font=item.font;probe.lang=item.lang;
    for(const name of ['fontStyle','fontWeight','fontSize','fontFamily'])probe.style.setProperty(name.replace(/[A-Z]/g,m=>'-'+m.toLowerCase()),item[name],'important');
    for(const [name,value]of Object.entries({'white-space':'normal','word-break':'normal','line-break':'normal','text-spacing-trim':'normal','letter-spacing':'0px','line-height':'normal','text-align':'left'}))probe.style.setProperty(name,value,'important');
    for(const char of '、。，．：；！？）》」』】〕〉'){
     const text='国'+char,raw=c.measureText(text).width,cw=c.measureText(char).width;probe.style.setProperty('width',Math.max(1,raw-cw/4)+'px','important');probe.replaceChildren(document.createTextNode(text));
     const range=document.createRange();range.selectNodeContents(probe);const rects=range.getClientRects(),trim=raw-range.getBoundingClientRect().width;
     if(rects.length===1&&trim>cw*.1&&trim<cw*.8)values[char]={trim};
    }
    if(cached.size>512)cached.clear();cached.set(cacheKey,values);
   }
   for(const [char,value]of Object.entries(values))lineMetrics[item.font+'|punct|'+item.lang+'|'+char]=value;
   const pairKey=document.fonts.size+'|pair|'+key;let pairValues=cached.get(pairKey);if(!pairValues){pairValues={};cached.set(pairKey,pairValues);}
   for(const pair of observedPairs.get(key)??[]){
    if(!(pair in pairValues)){
     probe.lang=item.lang;for(const name of ['fontStyle','fontWeight','fontSize','fontFamily'])probe.style.setProperty(name.replace(/[A-Z]/g,m=>'-'+m.toLowerCase()),item[name],'important');
     for(const [name,value]of Object.entries({'white-space':'nowrap','word-break':'normal','line-break':'normal','letter-spacing':'0px','line-height':'normal','text-align':'left','width':'max-content'}))probe.style.setProperty(name,value,'important');
     probe.replaceChildren(document.createTextNode('国'+pair+'国'));const range=document.createRange();range.selectNodeContents(probe);
     probe.style.setProperty('text-spacing-trim','space-all','important');const full=range.getBoundingClientRect().width;
     probe.style.setProperty('text-spacing-trim','normal','important');const normal=range.getBoundingClientRect().width,trim=full-normal,f=parseFloat(item.fontSize);
     pairValues[pair]=trim>f*.1&&trim<f*1.6?{trim}:null;
    }
    if(pairValues[pair])lineMetrics[item.font+'|pair|'+item.lang+'|'+pair]=pairValues[pair];
   }
  }}finally{probe.remove();}
  return {normalMetrics,lineMetrics,samples:[...list.values()]};
 });
}
export const mergeFontMetrics=(a,b)=>({normalMetrics:{...a.normalMetrics,...b.normalMetrics},lineMetrics:{...a.lineMetrics,...b.lineMetrics}});
export const fontMetricsModule=data=>'export const normalMetrics='+JSON.stringify(data.normalMetrics)+',lineMetrics='+JSON.stringify(data.lineMetrics)+';\n';
