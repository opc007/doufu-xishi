import { lineMetrics } from './font-metrics.generated.js';
import { fontMetric } from './font-metric-key.js';

export function textLanguage(styles, style) {
  for (let node=styles.owners.get(style);node;node=node.parentElement)
    if(node.attribs?.lang)return node.attribs.lang.toLowerCase();
  return 'und';
}

// Measured font/language pairs are distinct from conditional line-end hanging:
// a pair can consume less width even in an unconstrained line.
export function pairSpacing(text,font,lang,mode,referenceFont) {
  if(mode==='space-all'||!/[、。，．：；！？）》」』】〕〉”’]{2}/.test(text))return [];
  const chars=[...text],out=[];
  for(let i=1;i<chars.length;i++){
    const metric=fontMetric(lineMetrics,font,'pair|'+lang+'|'+chars[i-1]+chars[i],referenceFont);
    if(metric?.trim>0)out.push({index:i,trim:metric.trim});
  }
  return out;
}
export const hasPairSpacing=(text,mode)=>mode!=='space-all'&&/[、。，．：；！？）》」』】〕〉”’]{2}/.test(text);
