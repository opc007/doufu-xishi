import {boundedOpacity,opacityNumber} from './opacity.js';
import { UiEvent } from './tree.js';
import { splitLayers } from './background.js';
import { affine,transformList,scalar } from './matrix.js';
const list=v=>splitLayers(String(v||''));
const ms=v=>(parseFloat(v)||0)*(String(v).trim().endsWith('ms')?1:1000);
const supported=new Set(['transform','opacity','filter','boxShadow','backgroundColor','borderColor','backgroundPosition','width','height']);
const identity=[1,0,0,1,0,0];
export function ease(value, p){
  p=Math.max(0,Math.min(1,p));
  const named={ease:[.25,.1,.25,1],'ease-in':[.42,0,1,1],'ease-out':[0,0,.58,1],'ease-in-out':[.42,0,.58,1]};
  if(value==='linear')return p;
  const steps=String(value).match(/^steps\(\s*(\d+)\s*(?:,\s*([\w-]+))?\)/);
  if(steps){const n=+steps[1],mode=steps[2]||'end',start=['start','jump-start','jump-both'].includes(mode)?1:0,divisor=n+(mode==='jump-both'?1:mode==='jump-none'?-1:0);return Math.max(0,Math.min(1,(Math.floor(p*n)+start)/Math.max(1,divisor)));}
  if(value==='step-start')return 1;if(value==='step-end')return 0;
  if(p<=0)return 0;if(p>=1)return 1;
  const a=named[value]??String(value).match(/^cubic-bezier\(([^)]+)\)/)?.[1].split(',').map(Number)??named.ease;
  const curve=(t,b,c)=>3*(1-t)*(1-t)*t*b+3*(1-t)*t*t*c+t*t*t;
  let lo=0,hi=1,t=p;
  for(let i=0;i<22;i++){const x=curve(t,a[0],a[2]);if(Math.abs(x-p)<1e-8)break;if(x<p)lo=t;else hi=t;t=(lo+hi)/2;}
  return curve(t,a[1],a[3]);
}
const numberRE=/[-+]?(?:\d*\.)?\d+(?:e[-+]?\d+)?/gi;
function numeric(a,b,p){
  const av=String(a).match(numberRE)?.map(Number),bv=String(b).match(numberRE)?.map(Number);
  if(!av||!bv||av.length!==bv.length||String(a).replace(numberRE,'#')!==String(b).replace(numberRE,'#'))return null;
  let i=0;return String(b).replace(numberRE,()=>String(av[i]+(bv[i]-av[i++])*p));
}
function decompose(m){
  const [a,b,c,d,x,y]=m,scale=Math.hypot(a,b);
  return [x,y,Math.atan2(b,a),scale,scale?(a*d-b*c)/scale:Math.hypot(c,d),scale?(a*c+b*d)/(scale*scale):0];
}
function compatibleTransforms(a,b,p,node,styles){
  let aa=a==='none'?[]:transformList(a),bb=b==='none'?[]:transformList(b);
  const kind=fn=>/^translate[XY]?$/.test(fn)?'translate':/^scale[XY]?$/.test(fn)?'scale':fn==='rotate'?'rotate':null;
  if(!aa.length&&!bb.length)return null;
  if(!aa.length)aa=bb.map(([fn])=>[fn,fn.startsWith('scale')?['1']:['0']]);
  if(!bb.length)bb=aa.map(([fn])=>[fn,fn.startsWith('scale')?['1']:['0']]);
  if(aa.length!==bb.length)return null;
  const box=node.box??{width:0,height:0},out=[],lerp=(a,b)=>a+(b-a)*p;
  const vector=([fn,args],type)=>{
    if(type==='translate')return[fn==='translateY'?0:styles.px(args[0]??0,box.width),fn==='translateX'?0:styles.px(fn==='translateY'?(args[0]??0):(args[1]??0),box.height)];
    if(type==='scale')return[fn==='scaleY'?1:scalar(args[0]??1),fn==='scaleX'?1:scalar(args[1]??args[0]??1)];
    return[scalar(args[0]??0,true)];
  };
  for(let i=0;i<aa.length;i++){
    const type=kind(aa[i][0]);if(!type||type!==kind(bb[i][0]))return null;
    const av=vector(aa[i],type),bv=vector(bb[i],type);if(![...av,...bv].every(Number.isFinite))return null;
    const values=av.map((v,index)=>lerp(v,bv[index]));out.push(type==='translate'?`translate(${values[0]}px,${values[1]}px)`:type==='scale'?`scale(${values[0]},${values[1]})`:`rotate(${values[0]}rad)`);
  }
  return out.join(' ');
}
export function interpolate(key,a,b,p,node,styles){
  a=String(a??(key==='opacity'?'1':'none'));b=String(b??(key==='opacity'?'1':'none'));
  if(key==='opacity'){const value=v=>v.startsWith('calc(')?styles.px(v,1):opacityNumber(v),x=value(a),y=value(b);return boundedOpacity(x+(y-x)*p);}
  if(a===b||p===0)return a;if(p===1)return b;
  // Matching transform functions interpolate their arguments, including the
  // authored rotation angle. Matrix decomposition handles none/list changes.
  if(key==='transform'&&(a==='none'||b==='none')) {
    const other=a==='none'?b:a;
    if(/^(?:\s*(?:translate[XY]?|scale[XY]?|rotate)\([^()]+\)\s*)+$/.test(other)) {
      const neutral=other.replace(/(translate[XY]?|scale[XY]?|rotate)\(([^()]+)\)/g,(_,fn,args)=>fn+'('+args.replace(numberRE,fn.startsWith('scale')?'1':'0')+')');
      const value=numeric(a==='none'?neutral:a,b==='none'?neutral:b,p);if(value!==null)return value;
    }
  }
  const n=numeric(a,b,p);if(n!==null)return n;
  if(key==='transform'){
    const compatible=compatibleTransforms(a,b,p,node,styles);if(compatible!==null)return compatible;
    const box=node.box??{width:0,height:0},px=(v,extent)=>styles.px(v,extent)||0;
    const aa=decompose(a==='none'?identity:affine(a,box.width,box.height,px)),bb=decompose(b==='none'?identity:affine(b,box.width,box.height,px));
    if(bb[2]-aa[2]>Math.PI)aa[2]+=2*Math.PI;if(aa[2]-bb[2]>Math.PI)bb[2]+=2*Math.PI;
    const [x,y,r,sx,sy,k]=aa.map((v,i)=>v+(bb[i]-v)*p),c=Math.cos(r),s=Math.sin(r);
    return `matrix(${c*sx},${s*sx},${c*sx*k-s*sy},${s*sx*k+c*sy},${x},${y})`;
  }
  return p<.5?a:b;
}
export class CssAnimationEvents {
  constructor(tree,styles){this.tree=tree;this.styles=styles;this.running=new Map();this.previous=new Map();this.transitions=new Map();this.warnings=new Set();this.offset=0;this.noted=new WeakMap();this.descriptionCache=new WeakMap();}
  now(){return (this.tree.host.frameTime??this.tree.host.now?.()??Date.now())-this.offset;}
  note(node){if(!node?.isConnected)return;const time=this.hiddenAt??this.now();this.noted.set(node,{time});}
  descriptions(s){
    const cached=this.descriptionCache.get(s),version=this.styles.keyframeNames.size;if(cached?.version===version)return cached.values;
    const names=list(s.animationName),values=key=>list(s['animation'+key]);
    const result=names.flatMap((name,i)=>{
      if(!name||name==='none'||!this.styles.keyframeNames.has(name))return [];
      const at=(key,fallback)=>{const v=values(key);return v[i%v.length]||fallback;};
      const d={name,duration:ms(at('Duration','0s')),delay:ms(at('Delay','0s')),count:at('IterationCount','1')==='infinite'?Infinity:+at('IterationCount','1'),timing:at('TimingFunction','ease'),direction:at('Direction','normal'),fill:at('FillMode','none'),play:at('PlayState','running')};
      d.key=[i,name,d.duration,d.delay,d.count,d.timing,d.direction,d.fill].join('|');return d.duration>0?[d]:[];
    });
    this.descriptionCache.set(s,{version,values:result});return result;
  }
  style(node,pseudo){return node[pseudo==='before'?'generatedBefore':'generatedAfter']?.computed??node._paintPseudos?.[pseudo]?.computed??this.styles.of(node,pseudo);}
  reapply(){for(const [node,record]of this.previous)if(node.isConnected&&!node.layoutHidden)node.computed=record.output;}
  targets(root=this.tree.documentElement){
    const nodes=[];
    const visit=n=>{if(!n||n.layoutHidden)return;if(n.nodeType===1)nodes.push(n);if(!n._pseudoOwner){
      for(const kind of ['before','after']){
        if(!this.styles.mayGeneratePseudo(n,kind)){if(n._paintPseudos?.[kind])n._paintPseudos[kind].layoutHidden=true;continue;}
        const generated=n[kind==='before'?'generatedBefore':'generatedAfter'];
        if(generated){visit(generated);continue;}
        const style=this.styles.of(n,kind);if(!style.content||['none','normal'].includes(style.content)||style.display==='none')continue;
        n._paintPseudos??={};const p=n._paintPseudos[kind]??=this.tree.createNode('pseudo');
        p.parent=n;p._pseudoOwner=n;p._pseudoName=kind;p.layoutHidden=false;
        const size=(key,extent,first,last)=>{const value=this.styles.px(style[key],extent);return Number.isFinite(value)?value:Math.max(0,extent-(this.styles.px(style[first],extent)||0)-(this.styles.px(style[last],extent)||0));};
        p.box={x:0,y:0,width:size('width',n.box.width,'left','right'),height:size('height',n.box.height,'top','bottom')};visit(p);
      }
    }
    if(n.name!=='svg')for(const c of n._children)visit(c);};
    visit(root);return nodes;
  }
  sample(subset=null){
    const now=this.hiddenAt??this.now(),nodes=subset??this.targets(),connected=new Set(nodes);let moving=false;
    const previousSizes=this.styles.layoutMotion,sizes=subset?new Map(previousSizes):new Map();
    if(subset)for(const node of nodes)sizes.delete(node);
    for(const [node,entries]of this.running)if(!subset&&(!connected.has(node)||!node.isConnected)){for(const e of entries.values())clearTimeout(e.timer);this.running.delete(node);this.previous.delete(node);this.transitions.delete(node);}
    for(const node of nodes){
      const base=this.styles.of(node);this.tree.host.primeVisual?.(node,base);
      const prior=this.previous.get(node);
      if(prior?.base===base&&!this.running.get(node)?.size&&!this.transitions.get(node)?.size){node.computed=base;prior.time=now;continue;}
      let note=this.noted.get(node)??this.noted.get(node._pseudoOwner);
      if(prior&&prior.base!==base)for(let p=node._pseudoOwner??node.parentElement;p;p=p.parentElement){const ancestor=this.noted.get(p);if(ancestor&&ancestor.time>=(prior.time??-Infinity)&&(!note||ancestor.time>note.time))note=ancestor;}
      const changedAt=note&&note.time>=(prior?.time??-Infinity)?note.time:now,entries=this.running.get(node)??new Map();
      this.running.set(node,entries);
      const descriptions=this.descriptions(base),keys=new Set(descriptions.map(d=>d.key));
      for(const [key,e]of entries)if(!keys.has(key)){clearTimeout(e.timer);entries.delete(key);}
      let output=base;
      const assign=(key,value)=>{if(output===base)output=this.styles.cloneStyle(base);output[key]=value;};
      if(!this.styles.reducedMotion){
        let ts=this.transitions.get(node);if(!ts)this.transitions.set(node,ts=new Map());
        if(prior&&prior.base!==base){
          const properties=list(base.transitionProperty||'all'),durations=list(base.transitionDuration),delays=list(base.transitionDelay),timings=list(base.transitionTimingFunction);
          for(const key of supported){
            if(prior.base[key]===base[key])continue;
            const dash=key.replace(/[A-Z]/g,c=>'-'+c.toLowerCase());let i=properties.lastIndexOf(dash);if(i<0)i=properties.lastIndexOf('all');
            const duration=ms(durations[i%durations.length]);
            if(i>=0&&duration>0)ts.set(key,{a:prior.output[key],b:base[key],start:changedAt+ms(delays[i%delays.length]),duration,timing:timings[i%timings.length]||'ease'});
            else ts.delete(key);
          }
        }
        for(const [key,t]of ts){const p=Math.max(0,Math.min(1,(now-t.start)/t.duration));assign(key,interpolate(key,t.a,t.b,ease(t.timing,p),node,this.styles));if(p===1)ts.delete(key);else moving=true;}
      }
      for(const d of descriptions){
        let e=entries.get(d.key);
        if(!e){
          e={...d,start:note?changedAt:now,ended:false};entries.set(d.key,e);
          // Reduced-motion/static acceptance keeps its event lifecycle without
          // introducing a perpetual drawing loop.
          if(this.styles.reducedMotion&&Number.isFinite(d.count))e.timer=setTimeout(()=>this.end(node,e),Math.max(0,d.delay+d.duration*d.count));
        }
        if(this.styles.reducedMotion)continue;
        if(d.play==='paused'){e.pauseAt??=now;}else if(e.pauseAt!==undefined){e.start+=now-e.pauseAt;delete e.pauseAt;}
        const elapsed=(e.pauseAt??now)-e.start-d.delay,total=d.duration*d.count;
        let phase;
        if(elapsed<0){if(d.fill==='both'||d.fill==='backwards')phase=0;}
        else if(elapsed>=total){if(!e.ended)this.end(node,e);if(d.fill==='both'||d.fill==='forwards')phase=d.count%1||1;}
        else phase=(elapsed%d.duration)/d.duration;
        const iteration=Math.max(0,elapsed>=total?Math.ceil(d.count)-1:Math.floor(elapsed/d.duration));
        if(phase!==undefined){
          if(d.direction==='reverse'||d.direction==='alternate'&&iteration%2===1||d.direction==='alternate-reverse'&&iteration%2===0)phase=1-phase;
          const frames=this.styles.keyframes.get(d.name)??[],props=new Set(frames.flatMap(f=>Object.keys(f.values)));
          for(const key of props){
            if(key==='animationTimingFunction')continue;
            if(!supported.has(key)){this.warnings.add('Unsupported animated property: '+key);continue;}
            const track=frames.filter(f=>key in f.values).map(f=>({offset:f.offset,value:this.styles.vars(f.values[key],base),timing:f.values.animationTimingFunction}));
            if(!track.length)continue;
            if(track[0].offset!==0)track.unshift({offset:0,value:base[key]});if(track.at(-1).offset!==1)track.push({offset:1,value:base[key]});
            let j=0;while(j<track.length-2&&phase>=track[j+1].offset)j++;
            const a=track[j],b=track[j+1],p=(phase-a.offset)/(b.offset-a.offset||1);
            assign(key,interpolate(key,a.value,b.value,ease(a.timing||d.timing,p),node,this.styles));
          }
        }
        if(elapsed<total&&d.play!=='paused')moving=true;
      }
      if(!node._pseudoOwner){const size={};for(const k of ['width','height'])if((output[k]??'')!==(base[k]??''))size[k]=output[k];if(Object.keys(size).length)sizes.set(node,size);}
      this.styles.owners.set(output,node);node.computed=output;this.previous.set(node,{base,output,time:now});
    }
    this.layoutNodes=new Set(subset?nodes.filter(n=>previousSizes?.has(n)||sizes.has(n)):[...(previousSizes?.keys()??[]),...sizes.keys()]);
    this.styles.layoutMotion=sizes;this.layoutChanged=this.layoutNodes.size>0;
    this.moving=subset?(this.moving||moving):moving;return moving;
  }
  end(node,e){
    if(e.ended||!node.isConnected||node.layoutHidden)return;e.ended=true;
    node.fire(new UiEvent('animationend',{animationName:e.name,elapsedTime:e.duration*e.count/1000,pseudoElement:node._pseudoName?'::'+node._pseudoName:''}));
  }
  visibility(hidden){
    if(hidden&&this.hiddenAt===undefined)this.hiddenAt=this.now();
    else if(!hidden&&this.hiddenAt!==undefined){this.offset+=this.now()-this.hiddenAt;delete this.hiddenAt;}
  }
  dispose(){for(const es of this.running.values())for(const e of es.values())clearTimeout(e.timer);this.running.clear();this.previous.clear();this.transitions.clear();}
}
