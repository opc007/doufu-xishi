// A static local underlay is explicit: it cannot represent live sibling ink.
// Canonicalize common CSS paint values across DOM CSSOM and our authored styles.
export function staticUnderlayStyle(style){
 const color=value=>{const s=String(value??'transparent').trim().toLowerCase(),named={transparent:[0,0,0,0],black:[0,0,0,1],white:[255,255,255,1]};if(named[s])return named[s];const h=s.match(/^#([a-f\d]{3,8})$/i);if(h){let x=h[1];if(x.length===3||x.length===4)x=[...x].map(c=>c+c).join('');if(x.length===6||x.length===8)return[parseInt(x.slice(0,2),16),parseInt(x.slice(2,4),16),parseInt(x.slice(4,6),16),x.length===8?parseInt(x.slice(6,8),16)/255:1];}const m=s.match(/^rgba?\((.*)\)$/);if(m){const a=m[1].split(/[\s,/]+/).filter(Boolean);if(a.length===3||a.length===4){const v=a.map((n,i)=>parseFloat(n)*(n.endsWith('%')?(i===3?.01:2.55):1));if(v.every(Number.isFinite))return[...v.slice(0,3),v[3]??1];}}return null;};
 const colors=/rgba?\([^)]*\)|#[a-f\d]{3,8}\b|\b(?:transparent|black|white)\b/gi;
 const canonical=value=>{const urls=[];let text=String(value??'').replace(/url\(["']?([^"')]+)["']?\)/gi,(_,v)=>{urls.push(v.split('/').at(-1));return'__underlayurl_'+(urls.length-1)+'__';}).toLowerCase().replace(colors,v=>{const c=color(v);return c?'rgba('+c.map(n=>Math.round(n*1e6)/1e6).join(',')+')':v;}).replace(/\s+/g,'');return text.replace(/__underlayurl_(\d+)__/g,(_,i)=>'url('+urls[Number(i)]+')');};
 const backgroundColor=String(style.backgroundColor).toLowerCase()==='currentcolor'?style.color:style.backgroundColor,image=String(style.backgroundImage||'none'),base=color(backgroundColor);let opaque=base?.[3]===1;
 if(!opaque&&/^linear-gradient\(/i.test(image)){
  const stops=image.match(colors)??[],remainder=image.replace(colors,'').replace(/linear-gradient|(?:deg|rad|turn)\b|\b(?:to|top|bottom|left|right)\b/gi,'');
  opaque=stops.length>=2&&stops.every(s=>color(s)?.[3]===1)&&/^[\s\d.,%()+-]*$/.test(remainder);
 }
 const position=String(style.backgroundPosition||'0 0').trim().split(/\s+/).map(v=>['0%','0px'].includes(v)?'0':v).join(' '),size=String(style.backgroundSize||'auto').replace(/^auto auto$/,'auto');
 return{opaque,signature:JSON.stringify([canonical(backgroundColor||'transparent'),canonical(image),canonical(size),canonical(position),canonical(String(style.backgroundRepeat||'repeat').replace(/^repeat repeat$/,'repeat')),canonical(style.backgroundOrigin||'padding-box'),canonical(style.backgroundClip||'border-box')])};
}
