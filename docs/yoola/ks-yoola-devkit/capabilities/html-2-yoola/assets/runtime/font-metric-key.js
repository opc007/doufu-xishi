const indexes=new WeakMap();
const fontKeys=new Map();
function familyParts(value){
  const families=[];let part='',quote='',escaped=false;
  for(const c of String(value)){
    if(escaped){part+=c;escaped=false;continue;}
    if(c==='\\'){part+=c;escaped=true;continue;}
    if(quote){part+=c;if(c===quote)quote='';continue;}
    if(c==='"'||c==="'"){quote=c;part+=c;continue;}
    if(c===','){families.push(part);part='';}else part+=c;
  }
  families.push(part);return families;
}
const familyName=value=>value.trim().replace(/^(['"])(.*)\1$/,'$2').toLowerCase();
export function aliasFontFamilies(value,aliases){
  const names=new Map(Object.entries(aliases).map(([key,value])=>[familyName(key),value]));
  return familyParts(value).map(part=>names.has(familyName(part))?JSON.stringify(String(names.get(familyName(part)))):part).join(',');
}
export function fontMetricKey(font){
  const input=String(font),cached=fontKeys.get(input);if(cached!==undefined)return cached;
  const match=input.trim().match(/^(.*?)\s*([\d.]+)px\s+(.+)$/);
  if(!match)return input;
  const prefix=match[1].trim().toLowerCase().split(/\s+/).map(v=>v==='bold'?'700':v).filter(v=>v&&v!=='normal'&&v!=='400');
  const key=JSON.stringify([prefix,Number(match[2]),familyParts(match[3]).map(familyName)]);
  if(fontKeys.size>=512)fontKeys.clear();fontKeys.set(input,key);return key;
}
function splitMetricKey(key){
  for(const marker of ['|punct|','|pair|']){const at=key.lastIndexOf(marker);if(at>=0)return[key.slice(0,at),key.slice(at+1)];}
  const suffix=key.match(/\|(?:[\d.-]+\|)?(?:latin|cjk|x-height)$/);return suffix?[key.slice(0,suffix.index),key.slice(suffix.index+1)]:null;
}
export function fontMetric(table,actualFont,suffix,referenceFont){
  const direct=table[actualFont+'|'+suffix];if(direct!==undefined)return direct;
  let index=indexes.get(table);
  if(!index){index=new Map();for(const [key,value]of Object.entries(table)){const parts=splitMetricKey(key);if(parts)index.set(fontMetricKey(parts[0])+'|'+parts[1],value);}indexes.set(table,index);}
  return index.get(fontMetricKey(referenceFont??actualFont)+'|'+suffix);
}
export function referenceTextWidth(table,actualFont,text,referenceFont){
  const values=table[fontMetricKey(referenceFont??actualFont)];
  return values&&Object.prototype.hasOwnProperty.call(values,text)?values[text]:undefined;
}
