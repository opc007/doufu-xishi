import { affine } from './matrix.js';
import { normalMetrics, lineMetrics, textWidths } from "./font-metrics.generated.js";
import { textLanguage, pairSpacing, hasPairSpacing } from './text-spacing.js';
import { fontMetric,referenceTextWidth } from './font-metric-key.js';
const finite = (value, fallback = 0) =>
  Number.isFinite(value) ? value : fallback;
const mul = (a, b) => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];
const translate = (x, y) => [1, 0, 0, 1, x, y];
// Keep CJK closing punctuation with the preceding glyph, and opening
// punctuation with its following glyph. Character-by-character wrapping can
// otherwise fit an extra line and shift an entire auto-sized modal.
export function lineUnits(text,s={}){
  if(s.lineBreak==='anywhere'||s.wordBreak==='break-all')return [...text];
  const units=[];
  for(const char of text){
    if(units.length&&(/[，。！？；：、”’）】》」』〕〉]/.test(char)||/[“‘（【《「『〔〈]$/.test(units.at(-1))))units[units.length-1]+=char;
    else units.push(char);
  }
  return units;
}
export class Layout {
  constructor(tree, styles, context, size) {
    this.tree = tree;
    this.styles = styles;
    this.ctx = context;
    this.size = size;
    this.visited = 0;
    this.fullRuns=0;this.matrixRuns=0;
    this.textWidths = new Map();
    this.numericValues = new Map();
    this.lineHeights = new WeakMap();
    this.baselines = new WeakMap();
    this.intrinsicWidths = new WeakMap();
    this.inlineStruts = new WeakMap();
    this.flowChildrenMemo = new WeakMap();
  }
  px(v, available, font = 16, fallback = 0) {
    const key=String(v)+'|'+available+'|'+font;
    let value=this.numericValues.get(key);
    if(value===undefined){value=this.styles.px(v,available,font);if(this.numericValues.size>=8192)this.numericValues.clear();this.numericValues.set(key,value);}
    return finite(value,fallback);
  }
  position(v,extent,font=16){
    const value=this.styles.px(v,extent,font);
    return Number.isFinite(value)?Math.floor(value*64)/64:value;
  }
  definiteDimension(style,cb,axis){
    if(style.aspectRatio&&style.aspectRatio!=='auto'||['none','contents'].includes(style.display))return null;
    const font=this.font(style),extent=axis==='width'?cb.width:cb.height,value=this.styles.px(style[axis],extent,font);
    if(!Number.isFinite(value))return null;
    const padding=this.edges(style,'padding',cb.width),borders=this.edges(style,'border',cb.width),sides=axis==='width'?[1,3]:[0,2],extra=style.boxSizing==='border-box'?0:sides.reduce((v,i)=>v+padding[i]+borders[i],0),suffix=axis==='width'?'Width':'Height';
    const min=this.px(style['min'+suffix],extent,font)+extra,max=this.px(style['max'+suffix],extent,font,Infinity)+extra;
    const size=axis==='width'?Math.max(min,Math.max(0,Math.min(value+extra,max))):Math.min(Math.max(value+extra,min),max);
    return{value:Math.max(0,Math.floor(size*64)/64),borders,padding};
  }
  font(s) {
    if(typeof s.fontSize==='string'&&s.fontSize.endsWith('px'))return parseFloat(s.fontSize);
    return this.px(s.fontSize, 16, 16, 16);
  }
  line(s) {
    const sample=this.styles.owners.get(s)?.text?.trim().slice(0,80)||'Mg';
    const kind=s.lineHeight==='normal'?(/[\u3000-\u9fff]/.test(sample)?'cjk:':'latin:')+sample:'fixed:'+(/[\u3000-\u9fff]/.test(sample)?'cjk':'latin');
    const cached=this.lineHeights.get(s);if(cached?.has(kind))return cached.get(kind);
    const f = this.font(s);
    let height;
    if (s.lineHeight === "normal") {
      this.ctx.font = s.font;
      const owner = this.styles.owners.get(s),
        sample = owner?.text?.trim().slice(0, 80) || "Mg";
      const measured = fontMetric(normalMetrics,this.ctx.font,/[\u3000-\u9fff]/.test(sample)?'cjk':'latin',this.styles.referenceFonts.get(s));
      if(measured)height=measured.height;
      else{const m=this.ctx.measureText(sample);height=(m.fontBoundingBoxAscent??f*.8)+(m.fontBoundingBoxDescent??f*.4);}
    } else
      height = /^[\d.]+$/.test(s.lineHeight)
        ? +s.lineHeight * f
        : this.px(s.lineHeight, f, f, f * 1.2);
    height=Math.floor(height*64)/64;
    const values=cached??new Map();if(values.size>=32)values.clear();values.set(kind,height);this.lineHeights.set(s,values);
    return height;
  }

  baseline(s) {
    const sample=this.styles.owners.get(s)?.text??'',kind=(/[\u3000-\u9fff]/.test(sample)?'cjk':'latin')+'|'+this.line(s);
    const cached=this.baselines.get(s);if(cached?.has(kind))return cached.get(kind);
    const value=this.baselineValue(s);
    const values=cached??new Map();if(values.size>=32)values.clear();values.set(kind,value);this.baselines.set(s,values);
    return value;
  }
  baselineValue(s) {
    this.ctx.font = s.font;
    const sample = this.styles.owners.get(s)?.text ?? "";
    const kind = /[\u3000-\u9fff]/.test(sample) ? "cjk" : "latin";
    if (s.lineHeight !== "normal") {
      const measured = fontMetric(lineMetrics,this.ctx.font,this.line(s)+'|'+kind,this.styles.referenceFonts.get(s));
      if (measured) return measured.baseline;
    }
    if (s.lineHeight === "normal") {
      const sample = this.styles.owners.get(s)?.text ?? "",
        measured = fontMetric(normalMetrics,this.ctx.font,/[\u3000-\u9fff]/.test(sample)?'cjk':'latin',this.styles.referenceFonts.get(s));
      if (measured) return measured.baseline;
    }
    const m = this.ctx.measureText("Mg"),
      a = m.fontBoundingBoxAscent ?? this.font(s) * 0.8,
      d = m.fontBoundingBoxDescent ?? this.font(s) * 0.2;
    return (this.line(s) - a - d) / 2 + a;
  }
  xHeight(s) {
    this.ctx.font=s.font;
    const measured=fontMetric(lineMetrics,this.ctx.font,'x-height',this.styles.referenceFonts.get(s));
    return measured?.height??this.ctx.measureText('x').actualBoundingBoxAscent??this.font(s)*.5;
  }
  widthOf(text, s) {
    const lang=hasPairSpacing(text,s.textSpacingTrim)?textLanguage(this.styles,s):'',key=s.font+'|'+s.letterSpacing+'|'+s.textSpacingTrim+'|'+lang+'|'+text;
    const cached=this.textWidths.get(key);
    if(cached!==undefined)return cached;
    this.ctx.font = s.font;
    const value=(
      (referenceTextWidth(textWidths,this.ctx.font,text,this.styles.referenceFonts.get(s))??this.ctx.measureText(text).width) +
      Math.max(0, [...text].length) * this.px(s.letterSpacing, 0, this.font(s))-
      pairSpacing(text,this.ctx.font,lang,s.textSpacingTrim,this.styles.referenceFonts.get(s)).reduce((sum,item)=>sum+item.trim,0)
    );
    if(this.textWidths.size>=24000)this.textWidths.clear();
    this.textWidths.set(key,value);
    return value;
  }
  lineWidth(text,s,available){
    const raw=this.widthOf(text,s),last=[...text].at(-1);
    if(raw<=available+1/64||s.textSpacingTrim==='space-all'||!/[、。，．：；！？）》」』】〕〉]/.test(last??''))return raw;
    const lang=textLanguage(this.styles,s);
    this.ctx.font=s.font;const metric=fontMetric(lineMetrics,this.ctx.font,'punct|'+lang+'|'+last,this.styles.referenceFonts.get(s));if(!metric)return raw;
    const compact=raw-metric.trim;
    return compact<=available+1/64?compact:raw;
  }
  edges(s, key, w) {
    const f = this.font(s);
    return ["Top", "Right", "Bottom", "Left"].map((side) =>
      this.px(s[key + side + (key === "border" ? "Width" : "")], w, f),
    );
  }
  collapse(a, b) {
    return Math.max(0, a, b) + Math.min(0, a, b);
  }
  topMarginChild(n, w) {
    const s = this.styles.layoutOf(n), parent = n.parentElement && this.styles.layoutOf(n.parentElement);
    if (s.display !== "block" || /flex|grid/.test(parent?.display || "") ||
        ["absolute", "fixed"].includes(s.position) ||
        ["auto", "hidden", "scroll", "clip"].includes(s.overflowY || s.overflow) ||
        this.px(s.paddingTop,w,this.font(s)) || this.px(s.borderTopWidth,w,this.font(s))) return null;
    if (n.generatedBefore) return null;
    for (const child of n._children) {
      if(n.name==='details'&&!n.open&&child.name!=='summary')continue;
      if (child.nodeType === 3) { if (child.data.trim()) return null; continue; }
      const cs = this.styles.layoutOf(child);
      if (cs.display === "none" || ["absolute", "fixed"].includes(cs.position)) continue;
      return cs.display.startsWith("inline") ? null : child;
    }
    return null;
  }
  topMargin(n, w) {
    return this.marginTotal(this.marginGroup(n,'top',w));
  }
  marginTotal(group){return group.positive+group.negative;}
  joinMargins(a,b){return {positive:Math.max(a.positive,b.positive),negative:Math.min(a.negative,b.negative)};}
  marginGroup(n,side,w){
    const s=this.styles.layoutOf(n),value=this.px(s[side==='top'?'marginTop':'marginBottom'],w,this.font(s)),own={positive:Math.max(0,value),negative:Math.min(0,value)},child=side==='top'?this.topMarginChild(n,w):this.bottomMarginChild(n,w);
    return child?this.joinMargins(own,this.marginGroup(child,side,this.blockInnerWidth(n,w))):own;
  }
  blockInnerWidth(n,w){
    const s=this.styles.layoutOf(n),f=this.font(s),p=this.edges(s,'padding',w),b=this.edges(s,'border',w),m=this.edges(s,'margin',w),horizontal=p[1]+p[3]+b[1]+b[3],extra=s.boxSizing==='border-box'?0:horizontal;
    const set=this.styles.px(s.width,w,f);let outer=Number.isFinite(set)?set+extra:w-m[1]-m[3];
    outer=Math.max(this.px(s.minWidth,w,f)+extra,Math.min(outer,this.px(s.maxWidth,w,f,Infinity)+extra));
    return Math.max(0,Math.floor(outer*64)/64-horizontal);
  }
  bottomMarginChild(n,w){
    const s=this.styles.layoutOf(n),parent=n.parentElement&&this.styles.layoutOf(n.parentElement),f=this.font(s);
    if(n.name==='html'||s.display!=='block'||/flex|grid/.test(parent?.display||'')||['absolute','fixed'].includes(s.position)||s.float&&s.float!=='none'||['auto','hidden','scroll','clip'].includes(s.overflowY||s.overflow)||s.height&&!['auto',''].includes(s.height)||s.aspectRatio&&!['auto',''].includes(s.aspectRatio)||this.px(s.minHeight,this.size().height,f)>0||this.px(s.paddingBottom,w,f)||this.px(s.borderBottomWidth,w,f))return null;
    if(this.styles.mayGeneratePseudo(n,'after')){const p=this.styles.layoutOf(n,'after');if(p.display!=='none'&&!['absolute','fixed'].includes(p.position)&&p.content&&!['none','normal'].includes(p.content))return null;}
    for(const child of n._children.slice().reverse()){
      if(n.name==='details'&&!n.open&&child.name!=='summary')continue;
      if(child.nodeType===3){if(child.data.trim())return null;continue;}
      const cs=this.styles.layoutOf(child);if(cs.display==='none'||['absolute','fixed'].includes(cs.position)||cs.float&&cs.float!=='none')continue;
      return cs.display.startsWith('inline')?null:child;
    }
    return null;
  }
  hide(n) {
    n.box = { x: 0, y: 0, width: 0, height: 0 };
    n.layoutHidden = true;
    n.world = null;
    for (const c of n._children) this.hide(c);
  }
  flowChildren(n) {
    if (n._pseudoOwner) return n._children;
    const revision=this.tree.flowRevision,styles=this.tree.styleRevision,scope=this.tree.styleScopeRevision,selectors=this.tree.selectorRevision;
    const memo=this.flowChildrenMemo.get(n);
    if(memo&&memo.revision===revision&&memo.styles===styles&&memo.scope===scope&&memo.selectors===selectors)return memo.children;
    const boxChildren = n._children.flatMap(child => {
      if (child.nodeType !== 1 || this.styles.layoutOf(child).display !== "contents") return [child];
      child.computed = this.styles.layoutOf(child);
      child.layoutHidden = false;
      child.box = {x:0,y:0,width:0,height:0};
      return this.flowChildren(child);
    });
    const generated = {};
    for (const kind of ["before", "after"]) {
      if(!this.styles.mayGeneratePseudo(n,kind))continue;
      const s = this.styles.layoutOf(n, kind);
      if (
        !s.content ||
        ["none", "normal"].includes(s.content) ||
        s.display === "none" ||
        ["absolute", "fixed"].includes(s.position) ||
        String(s.width).includes("%") ||
        String(s.height).includes("%")
      )
        continue;
      const p = n["_flow" + kind] ?? this.tree.createNode("pseudo");
      p.parent = n;
      p._pseudoOwner = n;
      p._pseudoName = kind;
      p._children = [];
      p._cachedText=undefined;
      const text = s.content.replace(/^['"]|['"]$/g, "")
        .replace(/\\([a-f\d]{1,6})\s?/gi,(_,code)=>String.fromCodePoint(parseInt(code,16)))
        .replace(/attr\(\s*([\w-]+)\s*\)/g,(_,name)=>n.getAttribute(name)??'');
      if (text) {
        const t = this.tree.createText(text);
        t.parent = p;
        p._children.push(t);
      }
      generated[kind] = p;
      n["_flow" + kind] = p;
    }
    n.generatedBefore = generated.before;
    n.generatedAfter = generated.after;
    const children = String(this.styles.layoutOf(n).display).includes("grid")
      ? boxChildren.map((child) => {
          if (child.nodeType !== 3 || !child.data.trim()) return child;
          const wrapper = (child._gridBox ??=
            this.tree.createNode("anonymous"));
          wrapper.parent = n;
          wrapper._anonymousOwner = n;
          wrapper._children = [child];
          return wrapper;
        })
      : boxChildren;
    const result=[generated.before, ...children, generated.after].filter(Boolean);
    this.flowChildrenMemo.set(n,{revision,styles,scope,selectors,children:result});
    return result;
  }
  intrinsic(n, limit) {
    const owner=n.nodeType===3?n.parentElement:n,base=this.styles.layoutOf(owner);
    const dependencies=[n._flowStamp,n._skinRevision,n._styleScopeStamp,this.tree.styleRevision,this.tree.globalFlowRevision,base,this.tree.host.images?.size];
    let cached=this.intrinsicWidths.get(n);
    if(!cached||dependencies.some((v,i)=>v!==cached.dependencies[i])){cached={dependencies,values:new Map()};this.intrinsicWidths.set(n,cached);}
    if(cached.values.has(limit))return cached.values.get(limit);
    const width = this.intrinsicValue(n, limit);
    if (n.nodeType === 3) {if(cached.values.size>=64)cached.values.clear();cached.values.set(limit,width);return width;}
    const s = this.styles.layoutOf(n), f = this.font(s);
    const value=Math.max(this.px(s.minWidth,limit,f),Math.min(width,this.px(s.maxWidth,limit,f,Infinity)));
    if(cached.values.size>=64)cached.values.clear();cached.values.set(limit,value);
    return value;
  }
  intrinsicValue(n, limit) {
    if (n.nodeType === 3) {
      const parent = n.parentElement,
        s = this.styles.layoutOf(parent);
      let text = n.data.replace(/\s+/g, " ");
      if (/flex|grid/.test(s.display)) text = text.trim();
      else {
        const flow = parent._children.filter(c => c.nodeType === 3 ||
          (this.styles.layoutOf(c).display !== 'none' &&
           !['absolute','fixed'].includes(this.styles.layoutOf(c).position)));
        if (n === flow[0] && parent._pseudoName!=='after') text = text.trimStart();
        if (n === flow.at(-1) && parent._pseudoName!=='before') text = text.trimEnd();
      }
      return this.widthOf(text, s);
    }
    const s = this.styles.layoutOf(n);
    if (s.display === "none") return 0;
    const set = this.styles.px(s.width, limit, this.font(s));
    if (Number.isFinite(set)) return set;
    const p = this.edges(s, "padding", limit),
      b = this.edges(s, "border", limit);
    if (n.name === "svg") return Number(n.attribs.width) || 32;
    if (n.name === "img") return n.naturalWidth || 32;
    if (n.name === "canvas") return n.width;
    if (n.name === "input" && ["checkbox", "radio"].includes(n.type)) return 13;
    if (["input", "select", "textarea"].includes(n.name)) return 150;
    const widths = this.flowChildren(n)
      .filter((c) =>
        c.nodeType === 3
          ? !!c.data.trim()
          : this.styles.layoutOf(c).display !== "none" &&
            !['absolute','fixed'].includes(this.styles.layoutOf(c).position) &&
            (n.name !== "details" || n.open || c.name === "summary"),
      )
      .map((c) => {
        if (c.name === "br") return NaN;
        const width = this.intrinsic(c, limit);
        if (c.nodeType === 3) return width;
        const margin = this.edges(this.styles.layoutOf(c), "margin", limit);
        return width + margin[1] + margin[3];
      });
    const lines=[0];
    for(const width of widths) {
      if(Number.isNaN(width))lines.push(0);
      else lines[lines.length-1]+=width;
    }
    return (
      Math.ceil(
        Math.min(
          limit,
          (lines.length>1 && !s.display.includes('flex') ? Math.max(...lines) :
          (s.display.includes("flex") && s.flexDirection === "column") ||
          (!s.display.includes("flex") &&
            n._children.some(
              (c) =>
                c.nodeType === 1 &&
                ["block", "flex", "grid"].includes(this.styles.layoutOf(c).display),
            ))
            ? Math.max(0, ...widths)
            : widths.reduce((a, b) => a + b, 0) +
              (s.display.includes("flex")
                ? this.px(s.columnGap, limit) * Math.max(0, widths.length - 1)
                : 0)) +
            p[1] +
            p[3] +
            b[1] +
            b[3] + (n.name === "summary" && s.display === "block" ? this.font(s)*1.05 : 0),
        ) * 64,
      ) / 64
    );
  }
  run({deferMatrix=false,force=false}={}) {
    this.matrixRuns++;
    const { width, height } = this.size();
    if(!force&&this.flowRevision===this.tree.flowRevision&&this.viewportWidth===width&&this.viewportHeight===height) {
      this.visited=0;
      for(const {node,delta} of (this.stickyShifts??[]).slice().reverse())this.shift(node,0,-delta);
      this.stickyShifts=[];
      this.clampScroll(this.tree.documentElement);
      this.sticky(this.tree.documentElement);
      if(!deferMatrix)this.matrix(this.tree.documentElement,[1,0,0,1,0,0],{x:0,y:0});
      return;
    }
    this.fullRuns++;
    // Intrinsic probes and final layout share the same flow boxes during one
    // synchronous pass. Rebuild on each full pass, including size animation.
    this.flowChildrenMemo=new WeakMap();
    this.allowRootMemo=!force||!!this.styles.layoutMotion?.size;
    this.motionLayoutRoots=new Set();
    if(force)for(let n of this.styles.layoutMotion?.keys()??[]){for(let p=n;p;p=p.parentElement)this.motionLayoutRoots.add(p);}
    for(const {node,delta}of (this.stickyShifts??[]).slice().reverse())this.shift(node,0,-delta);
    if(this.viewportWidth!==width||this.viewportHeight!==height||this.fontAliasMap!==this.styles.fontAliases){
      this.textWidths.clear();this.numericValues.clear();this.lineHeights=new WeakMap();this.baselines=new WeakMap();this.intrinsicWidths=new WeakMap();this.fontAliasMap=this.styles.fontAliases;
    }
    this.viewportWidth=width;this.viewportHeight=height;
    this.styles.viewport={width,height};
    this.visited = 0;
    this.node(this.tree.documentElement, 0, 0, width, height, width, height);
    this.stickyShifts=[];
    this.clampScroll(this.tree.documentElement);
    this.sticky(this.tree.documentElement);
    if(!deferMatrix)this.matrix(this.tree.documentElement, [1, 0, 0, 1, 0, 0], { x: 0, y: 0 });
    this.flowRevision=this.tree.flowRevision;
  }
  // A top-anchored positioned scroll block is outside ancestor flow. Reflow
  // its real descendants after a max-height write; retain sibling geometry.
  // Do not replace its natural content extent with the clamped border box.
  patchMaxHeight(n,base,next) {
    const a=n._layoutInput,cb=n.absoluteContext;
    if(this.flowRevision!==this.tree.flowRevision||!a||!cb||n.layoutHidden||!n.isConnected||n.modal||this.styles.layoutMotion?.size||this.viewportWidth!==this.size().width||this.viewportHeight!==this.size().height)return false;
    const f=this.font(next),positioned=['absolute','fixed'].includes(next.position);
    if(!positioned||next.display!=='block'||!['auto','scroll','hidden','clip'].includes(next.overflowY)||a.forcedH!==undefined||!['auto','',undefined].includes(next.height)||next.aspectRatio&&next.aspectRatio!=='auto')return false;
    if(!Number.isFinite(this.styles.px(next.width,cb.width,f))||!Number.isFinite(this.styles.px(next.top,cb.height,f))||Number.isFinite(this.styles.px(next.bottom,cb.height,f))||next.marginTop==='auto'||next.marginBottom==='auto'||!Number.isFinite(this.styles.px(next.maxHeight,cb.height,f)))return false;
    const unsafe=node=>node._children.some(child=>child.nodeType===1&&(['fixed','sticky'].includes(this.styles.of(child).position)||this.styles.layoutMotion?.has(child)||unsafe(child)));
    if(unsafe(n))return false;
    const before={...n.box};
    this.flowChildrenMemo=new WeakMap();this.visited=0;
    this.node(n,a.x,a.y,a.availableW,a.availableH,a.forcedW,a.forcedH);
    this.shift(n,before.x-n.box.x,before.y-n.box.y);
    this.localMaxHeightRuns=(this.localMaxHeightRuns??0)+1;
    return true;
  }
  // A clipped, fixed-size block with one empty block child cannot propagate
  // that child's size into sibling/ancestor flow. Keep its real geometry and
  // scroll extents current without laying out the whole document per frame.
  patchSizeMotion(nodes) {
    if(this.flowRevision!==this.tree.flowRevision)return false;
    const jobs=[];
    for(const n of nodes){
      if(!n.isConnected||n.layoutHidden)continue;
      const p=n.parent,a=n._layoutInput,pa=p?._layoutInput;
      if(!a||!pa||n._children.some(c=>c.nodeType!==3||c.text.trim())||n.generatedBefore||n.generatedAfter)return false;
      const s=this.styles.layoutOf(n),ps=this.styles.layoutOf(p),f=this.font(s),pf=this.font(ps);
      const visible=c=>c.nodeType===1||c.nodeType===3&&c.text.trim();
      if(p._children.filter(visible).length!==1||ps.display!=='block'||s.display!=='block'||!['static','relative'].includes(s.position)||!['hidden','clip'].includes(ps.overflowX)||!['hidden','clip'].includes(ps.overflowY))return false;
      const width=pa.forcedW??this.styles.px(ps.width,pa.availableW,pf);
      // A normal-flow block's auto width fills its allocated line; the empty
      // clipped child cannot determine it. Absolute/shrink-to-fit and replaced
      // parents still need a complete layout.
      const lineWidth=(!ps.width||ps.width==='auto')&&['static','relative'].includes(ps.position)&&!p.modal&&Number.isFinite(pa.availableW)&&!['img','svg','canvas','input','select','textarea','button'].includes(p.name);
      if((!Number.isFinite(width)&&!lineWidth)||!Number.isFinite(pa.forcedH??this.styles.px(ps.height,pa.availableH,pf)))return false;
      if(['before','after'].some(k=>{const c=this.styles.of(n,k).content;return c&&!['none','normal'].includes(c);}))return false;
      const padding=p.padding??[0,0,0,0],b=p.borders??[0,0,0,0],iw=p.box.width-padding[1]-padding[3]-b[1]-b[3],ih=p.box.height-padding[0]-padding[2]-b[0]-b[2];
      const np=this.edges(s,'padding',a.availableW),nb=this.edges(s,'border',a.availableW),m=this.edges(s,'margin',a.availableW);
      let w=a.forcedW??this.styles.px(s.width,a.availableW,f),h=a.forcedH??this.styles.px(s.height,a.availableH,f);
      if(s.boxSizing!=='border-box'){if(a.forcedW===undefined)w+=np[1]+np[3]+nb[1]+nb[3];if(a.forcedH===undefined)h+=np[0]+np[2]+nb[0]+nb[2];}
      // Complex constraints and positioned offsets retain the complete path.
      if(!Number.isFinite(w)||!Number.isFinite(h)||w<0||h<0||w>iw+.001||h>ih+.001||m.some(Boolean)||['minWidth','maxWidth','minHeight','maxHeight','aspectRatio'].some(k=>s[k]&&!['0','0px','none','auto'].includes(s[k])))return false;
      if(s.position==='relative'&&['left','top','right','bottom'].some(k=>Number.isFinite(this.styles.px(s[k],iw,f))&&this.styles.px(s[k],iw,f)!==0))return false;
      jobs.push({n,p,a,padding,b});
    }
    for(const {n,p,a,padding,b}of jobs){
      // Ancestor alignment or fast subtree movement can shift the parent after
      // the child's original layout call. Anchor to its current content box.
      this.node(n,p.box.x+padding[3]+b[3],p.box.y+padding[0]+b[0],a.availableW,a.availableH,a.forcedW,a.forcedH);
      p.contentWidth=n.box.width+padding[1]+padding[3]+b[1]+b[3];
      p.contentHeight=n.box.height+padding[0]+padding[2]+b[0]+b[2];
    }
    return true;
  }
  node(n,x,y,availableW,availableH,forcedW,forcedH){
    const root=this.allowRootMemo&&n.nodeType===1&&n!==this.tree.documentElement&&n!==this.tree.body&&!this.motionLayoutRoots?.has(n);
    if(root){
      const style=this.styles.of(n),font=this.font(style),width=forcedW??this.styles.px(style.width,availableW,font),height=forcedH??this.styles.px(style.height,availableH,font);
      if(Number.isFinite(width)&&Number.isFinite(height)&&style.position!=='sticky'&&(['absolute','fixed'].includes(style.position)||(n.parentElement===this.tree.body&&this.tree.body.computed?.display==='block'))){
        const key=[x,y,availableW,availableH,forcedW,forcedH,n._flowStamp,n._styleScopeStamp,this.tree.globalFlowRevision,this.tree.styleRevision].join('|'),memo=n._rootLayoutMemo;
        if(memo?.key===key&&memo.baseStyle===style){this.rootMemoHits=(this.rootMemoHits??0)+1;this.shift(n,memo.x-n.box.x,memo.y-n.box.y);return n.box;}
        const box=this.layoutNode(n,x,y,availableW,availableH,forcedW,forcedH);n._rootLayoutMemo={key,baseStyle:style,x:box.x,y:box.y};return box;
      }
    }
    return this.layoutNode(n,x,y,availableW,availableH,forcedW,forcedH);
  }
  emptyInlineBox(n,s){
    return n.nodeType===1&&s.display==='inline-block'&&!['input','select','textarea','button','img','svg','canvas'].includes(n.name)&&n._children.every(c=>c.nodeType===3&&!c.data.trim())&&!['before','after'].some(kind=>{if(!this.styles.mayGeneratePseudo(n,kind))return false;const p=this.styles.layoutOf(n,kind);return p.display!=='none'&&!['absolute','fixed'].includes(p.position)&&p.content&&!['none','normal'].includes(p.content);});
  }
  inlineParagraph(n,flow,x,y,width,style,availableH){
    // Plain centered/right-aligned text needs the same line-fragment layout
    // as nested inline text. A union box cannot align shorter wrapped lines,
    // and moving a multi-line text node also moves its earlier lines.
    const plainAligned=['center','right'].includes(style.textAlign)&&
      !['nowrap','pre'].includes(style.whiteSpace)&&
      flow.some(child=>child.nodeType===3)&&flow.every(child=>child.nodeType===3||child.name==='br')&&
      this.lineWidth(flow.map(child=>child.nodeType===3?child.data:'').join('').replace(/\s+/g,' ').trim(),style,width)>width+1/64;
    if(!plainAligned&&!flow.some(child=>child.nodeType===1&&(this.styles.layoutOf(child).display==='inline'||this.emptyInlineBox(child,this.styles.layoutOf(child))||child.name==='input'&&['checkbox','radio'].includes(child.type))))return null;
    const leaves=[],inlines=[],owners=new Map();let supported=true;
    const collect=(node,parents)=>{
      if(node.nodeType===3){leaves.push({node,style:node.parentElement===n?style:this.styles.layoutOf(node.parentElement),parents});return;}
      const s=this.styles.layoutOf(node);if(s.display==='none'){this.hide(node);return;}
      if((node.name==='input'&&['checkbox','radio'].includes(node.type)||this.emptyInlineBox(node,s))&&!parents.length&&s.display==='inline-block'&&s.position==='static'&&(!s.transform||s.transform==='none')&&(!s.float||s.float==='none')&&(!s.verticalAlign||['baseline','middle'].includes(s.verticalAlign)||Number.isFinite(this.styles.px(s.verticalAlign,this.line(s),this.font(s))))){
        const w=this.styles.px(s.width,width,this.font(s)),h=this.styles.px(s.height,availableH,this.font(s));
        if(!Number.isFinite(w)||!Number.isFinite(h)){supported=false;return;}
        leaves.push({node,style:s,parents,atomic:true});return;
      }
      if(node.name==='br'){leaves.push({node,style:s,parents,break:true});return;}
      if(s.display!=='inline'||s.position!=='static'||s.float&&s.float!=='none'||['img','svg','canvas','input','select','textarea'].includes(node.name)||s.transform&&s.transform!=='none'||s.verticalAlign&&s.verticalAlign!=='baseline'||this.edges(s,'margin',width).some(Boolean)||this.edges(s,'padding',width).some(Boolean)||this.edges(s,'border',width).some(Boolean)||s.backgroundImage&&s.backgroundImage!=='none'||s.backgroundColor&&!['transparent','rgba(0, 0, 0, 0)'].includes(s.backgroundColor)||s.boxShadow&&s.boxShadow!=='none'){supported=false;return;}
      inlines.push(node);owners.set(node,s);for(const child of this.flowChildren(node))collect(child,[...parents,node]);
    };
    for(const child of this.flowChildren(n))collect(child,[]);
    if(!supported||leaves.filter(item=>!item.break).length<(plainAligned?1:2))return null;
    for(const leaf of leaves)if(leaf.atomic){
      this.node(leaf.node,x,y,width,availableH);const margin=this.edges(leaf.style,'margin',width);
      leaf.margin=margin;leaf.width=leaf.node.box.width+margin[1]+margin[3];leaf.height=leaf.node.box.height+margin[0]+margin[2];
      leaf.baseline=leaf.style.verticalAlign==='middle'?(leaf.height+this.xHeight(style))/2:leaf.height+this.px(leaf.style.verticalAlign,this.line(leaf.style),this.font(leaf.style));
    }
    const byNode=new Map(leaves.map(item=>[item.node,[]]));
    const strut=plainAligned?(this.inlineStruts.get(n)??style):style;
    let cursor=y,line=[],used=0,lastWasSpace=false;
    const flush=(force=false)=>{
      if(!line.length){if(force)cursor+=this.line(style);return;}
      const above=Math.max(this.baseline(style),this.baseline(strut),...line.map(item=>item.atomic?item.baseline:this.baseline(item.style))),below=Math.max(this.line(style)-this.baseline(style),this.line(strut)-this.baseline(strut),...line.map(item=>item.atomic?item.height-item.baseline:this.line(item.style)-this.baseline(item.style)));
      const height=above+below,shift=style.textAlign==='center'?(width-used)/2:['right','end'].includes(style.textAlign)?width-used:0;
      const origin=plainAligned?Math.floor((x+Math.max(0,shift))*64)/64:x+Math.max(0,shift);
      for(const item of line){if(item.atomic){this.shift(item.node,x+item.x+Math.max(0,shift)+item.margin[3]-item.node.box.x,cursor+above-item.baseline+item.margin[0]-item.node.box.y);continue;}byNode.get(item.node).push({text:item.text,width:item.width,x:origin+item.x,y:cursor+above,font:item.style.font,letterSpacing:this.px(item.style.letterSpacing,0,this.font(item.style)),color:item.style.color,lineTop:cursor,lineBottom:cursor+height});}
      cursor+=height;line=[];used=0;lastWasSpace=false;
    };
    for(let i=0;i<leaves.length;i++){
      const leaf=leaves[i];if(leaf.atomic){
        if(used>1/64&&used+leaf.width>width+1/64)flush();line.push({...leaf,x:used});used+=leaf.width;lastWasSpace=false;continue;
      }if(leaf.break){flush(true);leaf.node.box={x,y:cursor,width:0,height:0};leaf.node.computed=leaf.style;leaf.node.layoutHidden=false;continue;}
      let text=leaf.node.data.replace(/\s+/g,' ');if(i===leaves.length-1)text=text.trimEnd();
      for(let unit of lineUnits(text,leaf.style)){
        if(unit===' '&&(!line.length||lastWasSpace))continue;
        let prior=line.at(-1),same=prior?.node===leaf.node,base=used-(same?prior.width:0),chunk=(same?prior.text:'')+unit,w=this.lineWidth(chunk,leaf.style,width-base);
        if(leaf.style.whiteSpace!=='nowrap'&&used>1/64&&base+w>width+1/64){flush();if(unit===' ')continue;prior=null;same=false;base=0;chunk=unit;w=this.lineWidth(chunk,leaf.style,width);}
        if(same){prior.text=chunk;prior.width=w;}else line.push({...leaf,text:chunk,x:base,width:w});used=base+w;lastWasSpace=unit===' ';
      }
    }
    flush();
    for(const leaf of leaves){
      if(leaf.break||leaf.atomic)continue;const runs=byNode.get(leaf.node);leaf.node.textRuns=runs;leaf.node.layoutHidden=false;leaf.node.computed=leaf.style;
      const left=runs.length?Math.min(...runs.map(r=>r.x)):x,right=runs.length?Math.max(...runs.map(r=>r.x+r.width)):left;
      leaf.node.box={x:left,y:runs[0]?.lineTop??y,width:right-left,height:runs.length?runs.at(-1).lineBottom-runs[0].lineTop:0};
    }
    for(const node of inlines.reverse()){
      const s=owners.get(node),runs=leaves.filter(leaf=>leaf.parents.includes(node)).flatMap(leaf=>byNode.get(leaf.node)??[]);node.computed=s;node.layoutHidden=false;
      this.ctx.font=s.font;const metrics=this.ctx.measureText(node.text||'Mg'),a=metrics.fontBoundingBoxAscent??this.font(s)*.8,d=metrics.fontBoundingBoxDescent??this.font(s)*.2;
      const left=runs.length?Math.min(...runs.map(r=>r.x)):x,right=runs.length?Math.max(...runs.map(r=>r.x+r.width)):left,top=runs.length?Math.min(...runs.map(r=>r.y))-a:y,bottom=runs.length?Math.max(...runs.map(r=>r.y))+d:top;
      node.box={x:left,y:top,width:Math.ceil((right-left)*64)/64,height:bottom-top};node.contentWidth=node.box.width;node.contentHeight=node.box.height;delete node._inlineFlow;
    }
    return cursor-y;
  }
  layoutNode(n, x, y, availableW, availableH, forcedW, forcedH) {
    if (++this.visited > 100000) throw Error("UI layout exceeded node budget");
    if (n.nodeType === 3) {
      n.box = { x, y, width: 0, height: 0 };
      return n.box;
    }
    const s = this.styles.layoutOf(n);
    n._layoutInput={x,y,availableW,availableH,forcedW,forcedH,style:s};
    n.computed = s;
    if (s.display === "none" || (n.name === "input" && n.type === "hidden")) {
      this.hide(n);
      return n.box;
    }
    n.layoutHidden = false;
    n._absoluteDescendants=[];
    const f = this.font(s),
      m = this.edges(s, "margin", availableW),
      p = this.edges(s, "padding", availableW),
      b = this.edges(s, "border", availableW);
    m[0] = this.topMargin(n, availableW);
    const horizontal = p[1] + p[3] + b[1] + b[3],
      vertical = p[0] + p[2] + b[0] + b[2];
    const intrinsicWidth = [
      "max-content",
      "fit-content",
      "min-content",
    ].includes(s.width);
    let width =
      forcedW ??
      (intrinsicWidth
        ? this.intrinsic(n, availableW)
        : this.styles.px(s.width, availableW, f));
    if (!Number.isFinite(width))
      width = ["inline", "inline-block", "inline-flex", "inline-grid", "table"].includes(
        s.display,
      )
        ? this.intrinsic(n, availableW)
        : n.name === "button" || (n.name==='legend'&&n.parentElement?.name==='fieldset')
          ? this.intrinsic(n, availableW)
          : availableW - m[1] - m[3];
    else if (
      forcedW === undefined &&
      !intrinsicWidth &&
      s.boxSizing !== "border-box"
    )
      width += horizontal;
    width = Math.max(
      0,
      Math.min(width, this.px(s.maxWidth, availableW, f, Infinity)+(s.boxSizing==="border-box"?0:horizontal)),
    );
    width = Math.max(width, this.px(s.minWidth, availableW, f)+(s.boxSizing==="border-box"?0:horizontal));
    width=Math.floor(width*64)/64;
    let height = forcedH ?? this.styles.px(s.height, availableH, f);
    if (!Number.isFinite(height) && s.aspectRatio && s.aspectRatio !== "auto") {
      const parts = String(s.aspectRatio).split("/").map(Number),
        ratio = parts[0] / (parts[1] || 1);
      if (ratio > 0)
        height =
          (s.boxSizing === "border-box" ? width : width - horizontal) / ratio;
    }
    // Borderless absolute sprites resolve percentage dimensions in browser
    // layout units before percentage transforms and child images use them.
    // Keep that 1/64 CSS-pixel size rather than rotating an unrounded box.
    if(s.position==='absolute'&&horizontal===0&&vertical===0&&String(s.width).endsWith('%')&&String(s.height).endsWith('%')&&Number.isFinite(width)&&Number.isFinite(height)){width=Math.floor(width*64)/64;height=Math.floor(height*64)/64;}
    const fixedH = Number.isFinite(height);
    if (fixedH && forcedH === undefined && s.boxSizing !== "border-box")
      height += vertical;
    // Definite min/max constraints establish the percentage-height containing
    // block before descendants are laid out (including aspect-ratio boxes).
    if (fixedH) {
      height = Math.max(height, this.px(s.minHeight, availableH, f)+(s.boxSizing==="border-box"?0:vertical));
      height = Math.min(height, this.px(s.maxHeight, availableH, f, Infinity)+(s.boxSizing==="border-box"?0:vertical));
      height=Math.floor(height*64)/64;
    }
    let bx = x + m[3],
      by = y + m[0];
    if (s.marginLeft === "auto" && s.marginRight === "auto")
      bx = x + (availableW - width) / 2;
    bx=Math.floor(bx*64)/64;by=Math.floor(by*64)/64;
    n.box = { x: bx, y: by, width, height: fixedH ? height : 0 };
    n.padding = p;
    n.borders = b;
    const marker =
      n.name === "summary" && s.display === "block" ? this.font(s) * 1.05 : 0;
    const ix = bx + p[3] + b[3] + marker,
      iy = by + p[0] + b[0],
      iw = Math.max(0, width - horizontal - marker),
      ih = Math.max(0, (fixedH ? height : availableH) - vertical);
    const flow = [],
      absolute = [];
    for (const child of n.name === "svg" ? [] : this.flowChildren(n)) {
      if(n.name==='details'&&!n.open&&child.name!=='summary'){this.hide(child);continue;}
      if (child.nodeType === 3) {
        if (child.data.trim()) flow.push(child);
        continue;
      }
      const cs = this.styles.layoutOf(child);
      if (
        cs.display === "none" ||
        (n.name === "details" && !n.open && child.name !== "summary")
      ) {
        this.hide(child);
        continue;
      }
      if (cs.position==='absolute'){
        let owner=n;while(owner&&!this.absoluteContainer(owner))owner=owner.parentElement;owner??=this.tree.documentElement;
        if(owner===n)absolute.push(child);else(owner._absoluteDescendants??=[]).push(child);
      }
      else if(cs.position==='fixed')absolute.push(child);
      else flow.push(child);
    }
    const flowH = fixedH ? ih : NaN;
    let contentH = 0,
      contentW = iw;
    if (n.name === "svg") {
      const view = (n.attribs.viewBox ?? n.attribs.viewbox ?? "")
        .split(/[\s,]+/)
        .map(Number);
      height = fixedH
        ? height
        : Number(n.attribs.height) || (iw * (view[3] || 1)) / (view[2] || 1);
    } else if (n.name === "img") {
      height = fixedH
        ? height
        : (n.naturalWidth ? (iw * n.naturalHeight) / n.naturalWidth : 32) +
          vertical;
    } else if (n.name === "canvas") {
      height = fixedH ? height : (iw * n.height) / (n.width || iw) + vertical;
    } else if (["input", "select", "textarea"].includes(n.name)) {
      height = fixedH
        ? height
        : n.name === "input" && ["checkbox", "radio"].includes(n.type)
          ? 13
          : Math.max(this.line(s) + vertical +
              (n.name === "select" && s.appearance !== "none" ? 2 : 0), 22);
      n.textRuns = ["range", "checkbox", "radio"].includes(n.type)
        ? []
        : [
            {
              text:
                (n.name === "select"
                  ? (n.options.find((o) => o.selected) ?? n.options[0])?.text
                  : n.value) ||
                n.attribs.placeholder ||
                "",
              x: ix,
              y: iy + this.baseline(s),
              font: s.font,
              letterSpacing: this.px(s.letterSpacing,0,this.font(s)),
              color: s.color,
            },
          ];
    } else if (s.display === "flex" || s.display === "inline-flex") {
      const column = String(s.flexDirection).startsWith("column"),
        gap = this.px(column ? s.rowGap : s.columnGap, column ? ih : iw, f),
        crossGap = this.px(column ? s.columnGap : s.rowGap, iw, f);
      const entries = flow
        .filter((c) => c.nodeType !== 3 || c.data.trim())
        .map((c) => {
          if (c.nodeType === 3)
            return {
              n: c,
              basis: column ? this.line(s) : this.widthOf(c.data.trim(), s),
              grow: 0,
              shrink: 1,
            };
          const cs = this.styles.layoutOf(c),
            cm = this.edges(cs, "margin", iw);
          let basis = this.styles.px(
            cs.flexBasis,
            column ? ih : iw,
            this.font(cs),
          );
          if (!Number.isFinite(basis)) {
            if (column) {
              this.node(c, 0, 0, iw, flowH, undefined, undefined);
              basis = c.box.height + cm[0] + cm[2];
            } else basis = this.intrinsic(c, iw) + cm[1] + cm[3];
          }
          const marginMain=cm[column?0:1]+cm[column?2:3];
          const minimum=this.px(cs[column?'minHeight':'minWidth'],column?ih:iw,this.font(cs))+marginMain;
          const maximum=this.px(cs[column?'maxHeight':'maxWidth'],column?ih:iw,this.font(cs),Infinity)+marginMain;
          return {
            n: c,
            basis: finite(basis),
            hypothetical:Math.max(minimum,Math.min(finite(basis),maximum)),
            grow: +cs.flexGrow || 0,
            shrink: cs.flexShrink === "0" ? 0 : 1,
            cm,
            cs,
            autoBefore: cs[column ? "marginTop" : "marginLeft"] === "auto",
            autoAfter: cs[column ? "marginBottom" : "marginRight"] === "auto",
          };
        });
      const maxBlockMain=column&&!fixedH?this.px(s.maxHeight,availableH,f,Infinity)-vertical:Infinity;
      const constrained=column&&!fixedH&&Number.isFinite(maxBlockMain);
      const natural=entries.reduce((sum,e)=>sum+e.basis,0)+gap*Math.max(0,entries.length-1);
      const mainSize = column ? (fixedH ? ih : constrained?Math.min(natural,Math.max(0,maxBlockMain)):Infinity) : iw;
      const rows = [];
      let row = [],
        used = 0;
      for (const e of entries) {
        if (
          s.flexWrap !== "nowrap" &&
          Number.isFinite(mainSize) &&
          row.length &&
          used + gap + (e.hypothetical??e.basis) > mainSize
        ) {
          rows.push(row);
          row = [];
          used = 0;
        }
        row.push(e);
        used += (e.hypothetical??e.basis) + (row.length > 1 ? gap : 0);
      }
      if (row.length) rows.push(row);
      let crossAt = 0,
        maxMain = 0;
      for (const list of rows) {
        const total =
            list.reduce((sum, e) => sum + e.basis, 0) +
            gap * Math.max(0, list.length - 1),
          free = Number.isFinite(mainSize) ? mainSize - total : 0,
          grow = list.reduce((sum, e) => sum + e.grow, 0),
          shrink = list.reduce((sum, e) => sum + e.shrink * e.basis, 0);
        const autoCount = list.reduce(
            (sum, e) => sum + (e.autoBefore ? 1 : 0) + (e.autoAfter ? 1 : 0),
            0,
          ),
          autoSpace = !grow && free > 0 && autoCount ? free / autoCount : 0;
        const allocation=new Map();
        if(column&&free<0){
          let remaining=-free,active=list.filter(e=>e.shrink>0);
          const minimum=e=>e.n.nodeType===3?e.basis:e.cs?.minHeight&&e.cs.minHeight!=='auto'?this.px(e.cs.minHeight,ih,this.font(e.cs)):!['auto','scroll','hidden'].includes(e.cs?.overflowY||e.cs?.overflow)?e.basis:0;
          for(const e of list)allocation.set(e,e.basis);
          while(remaining>.0001&&active.length){
            const weight=active.reduce((sum,e)=>sum+e.shrink*e.basis,0);if(!weight)break;
            const frozen=active.filter(e=>allocation.get(e)-remaining*e.shrink*e.basis/weight<minimum(e));
            if(frozen.length){for(const e of frozen){const value=minimum(e);remaining-=Math.max(0,allocation.get(e)-value);allocation.set(e,value);}active=active.filter(e=>!frozen.includes(e));}
            else{for(const e of active)allocation.set(e,allocation.get(e)-remaining*e.shrink*e.basis/weight);remaining=0;}
          }
        }
        let at = 0,
          rowCross = 0;
        const extraGap =
          !grow &&
          !autoSpace &&
          s.justifyContent === "space-between" &&
          list.length > 1
            ? Math.max(0, free) / (list.length - 1)
            : 0;
        if (!grow && !autoSpace) {
          if (s.justifyContent === "center") at = Math.max(0, free) / 2;
          else if (
            s.justifyContent === "flex-end" ||
            s.justifyContent === "end"
          )
            at = Math.max(0, free);
        }
        for (const e of list) {
          if (e.autoBefore) at += autoSpace;
          const main = allocation.has(e)?allocation.get(e):Math.max(
              0,
              e.basis +
                (free > 0 && grow
                  ? (free * e.grow) / grow
                  : free < 0 && shrink
                    ? (free * e.shrink * e.basis) / shrink
                    : 0),
            ),
            margin = e.cm ?? [0, 0, 0, 0];
          e.main = main;
          e.at = at;
          if (e.n.nodeType === 3) {
            const text = e.n.data.trim(),
              lines = [];
            let line = "";
            const allocation = column ? iw : main;
            for (const ch of lineUnits(text,s)) {
              if (
                line &&
                this.lineWidth(line + ch,s,allocation) > allocation + 1 / 64 &&
                s.whiteSpace !== "nowrap"
              ) {
                lines.push(line);
                line = "";
              }
              line += ch;
            }
            if (line) lines.push(line);
            const width = column
              ? Math.min(
                  iw,
                  Math.max(0, ...lines.map((t) => this.lineWidth(t,s,allocation))),
                )
              : main;
            const align =
              column && s.alignItems === "center"
                ? (iw - width) / 2
                : column && ["end", "flex-end"].includes(s.alignItems)
                  ? iw - width
                  : 0;
            const xx = ix + (column ? crossAt + align : at),
              yy = iy + (column ? at : crossAt);
            e.n.box = {
              x: xx,
              y: yy,
              width,
              height: Math.max(1, lines.length) * this.line(s),
            };
            e.n.layoutHidden = false;
            e.n.textRuns = lines.map((text, i) => ({
              text,
              x: xx,
              y: yy + i * this.line(s) + this.baseline(s),
              font: s.font,
              letterSpacing: this.px(s.letterSpacing,0,this.font(s)),
              color: s.color,
            }));
            rowCross = Math.max(rowCross, column ? width : e.n.box.height);
          } else {
            const align = e.cs.alignSelf || s.alignItems,
              crossWidth =
                column &&
                !Number.isFinite(
                  this.styles.px(e.cs.width, iw, this.font(e.cs)),
                )
                  ? align === "stretch"
                    ? Math.max(0, iw - margin[1] - margin[3])
                    : Math.min(iw, this.intrinsic(e.n, iw))
                  : undefined;
            this.node(
              e.n,
              column ? ix + crossAt : ix + at,
              column ? iy + at : iy + crossAt,
              iw,
              flowH,
              column ? crossWidth : Math.max(0, main - margin[1] - margin[3]),
              column ? Math.max(0, main - margin[0] - margin[2]) : undefined,
            );
            rowCross = Math.max(
              rowCross,
              column
                ? e.n.box.width + margin[1] + margin[3]
                : e.n.box.height + margin[0] + margin[2],
            );
          }
          at += main + gap + extraGap + (e.autoAfter ? autoSpace : 0);
        }
        const baselineItems = !column ? list.filter(e =>
          (e.cs?.alignSelf || s.alignItems) === "baseline") : [];
        const itemBaseline = e => {
          const firstRun = node => node.textRuns?.[0] ??
            node._children?.filter(c => !c.layoutHidden).map(firstRun).find(Boolean);
          return (firstRun(e.n)?.y ?? (e.n.box.y + this.baseline(e.cs || s))) - e.n.box.y;
        };
        const sharedBaseline = Math.max(0, ...baselineItems.map(e => itemBaseline(e) + (e.cm?.[0] || 0)));
        if (baselineItems.length) rowCross = Math.max(rowCross, sharedBaseline +
          Math.max(...baselineItems.map(e => e.n.box.height - itemBaseline(e) + (e.cm?.[2] || 0))));
        const crossAvailable = column ? iw : fixedH ? ih : Math.max(rowCross,this.px(s.minHeight,availableH,f)-(s.boxSizing==="border-box"?vertical:0));
        for (const e of list)
          if (e.n.nodeType !== 3 || !column) {
            const align = e.cs?.alignSelf || s.alignItems;
            if (
              align === "stretch" &&
              !column &&
              !Number.isFinite(this.styles.px(e.cs?.height, ih, this.font(e.cs??s)))
            ) {
              this.node(
                e.n,
                e.n.box.x - (e.cm?.[3] ?? 0),
                e.n.box.y - (e.cm?.[0] ?? 0),
                iw,
                ih,
                e.n.box.width,
                Math.max(
                  0,
                  crossAvailable - (e.cm?.[0] ?? 0) - (e.cm?.[2] ?? 0),
                ),
              );
            }
            const actual = column ? e.n.box.width : e.n.box.height;
            let delta = 0;
            if (align === "baseline" && !column)
              delta = sharedBaseline - itemBaseline(e) - (e.cm?.[0] || 0);
            else if (column && e.cs.marginLeft === "auto" && e.cs.marginRight === "auto")
              delta = 0; // node() has already distributed these cross-axis margins.
            else if (align === "center") delta = (crossAvailable - actual) / 2;
            else if (align === "flex-end" || align === "end")
              delta = crossAvailable - actual;
            if (delta !== 0)
              this.shift(e.n, column ? delta : 0, column ? 0 : delta);
          }
        maxMain = Math.max(maxMain, at - gap - extraGap);
        crossAt += rowCross + crossGap;
      }
      contentH = column ? maxMain : Math.max(0, crossAt - crossGap);
      contentW = column ? Math.max(0, crossAt - crossGap) : maxMain;
    } else if (
      (s.display === "grid" || s.display === "inline-grid") &&
      flow.some((c) => c.nodeType === 1)
    ) {
      const gapX = this.px(s.columnGap, iw, f),
        gapY = this.px(s.rowGap, iw, f),
        columns = this.tracks((!s.gridTemplateColumns||s.gridTemplateColumns==='none')&&s.justifyContent&&!['normal','stretch'].includes(s.justifyContent)?'auto':s.gridTemplateColumns, iw, gapX, flow,f),
        items = [],
        occupied = [];
      let cursorRow = 0,
        cursorCol = 0;
      const freeColumns=Math.max(0,iw-columns.reduce((a,b)=>a+b,0)-gapX*Math.max(0,columns.length-1));
      const columnOffset=s.justifyContent==='center'?freeColumns/2:['end','flex-end'].includes(s.justifyContent)?freeColumns:0;
      const position = (value, count) => {
        if (!value || value === "auto") return { start: null, span: 1 };
        const p = String(value)
          .split("/")
          .map((v) => v.trim());
        let start = /^-?\d+$/.test(p[0]) ? +p[0] : null;
        if (start !== null) start = start < 0 ? count + start + 1 : start - 1;
        let span = +(
          p[0].match(/span\s+(\d+)/)?.[1] ??
          p[1]?.match(/span\s+(\d+)/)?.[1] ??
          1
        );
        if (start !== null && p[1] && /^-?\d+$/.test(p[1])) {
          const end = +p[1] < 0 ? count + +p[1] + 1 : +p[1] - 1;
          span = end - start;
        }
        return { start, span: Math.max(1, Math.min(count, span)) };
      };
      const areas = {};
      const areaRows = [
        ...String(s.gridTemplateAreas || "").matchAll(/[\"']([^\"']+)[\"']/g),
      ].map((m) => m[1].trim().split(/\s+/));
      for (let r = 0; r < areaRows.length; r++)
        for (let col = 0; col < areaRows[r].length; col++) {
          const name = areaRows[r][col];
          if (name === ".") continue;
          const area = (areas[name] ??= { r, col, rows: 1, cols: 1 });
          area.rows = Math.max(area.rows, r - area.r + 1);
          area.cols = Math.max(area.cols, col - area.col + 1);
        }
      const available = (r, col, rs, cs) => {
        for (let rr = r; rr < r + rs; rr++)
          for (let cc = col; cc < col + cs; cc++)
            if (occupied[rr]?.[cc]) return false;
        return col + cs <= columns.length;
      };
      for (const child of flow) {
        if (child.nodeType === 3) continue;
        const cs = this.styles.layoutOf(child),
          area = areas[cs.gridArea],
          col = area
            ? { start: area.col, span: area.cols }
            : position(cs.gridColumn || cs.gridColumnStart, columns.length),
          row = area
            ? { start: area.r, span: area.rows }
            : position(cs.gridRow || cs.gridRowStart, 1000);
        let rr = row.start ?? cursorRow,
          cc = col.start ?? cursorCol;
        if (col.start !== null && row.start === null) cc = col.start;
        for (
          let guard = 0;
          guard < 10000 && !available(rr, cc, row.span, col.span);
          guard++
        ) {
          if (col.start !== null) rr++;
          else {
            cc++;
            if (cc + col.span > columns.length) {
              rr++;
              cc = 0;
            }
          }
        }
        for (let r = rr; r < rr + row.span; r++) {
          occupied[r] ??= [];
          for (let c = cc; c < cc + col.span; c++) occupied[r][c] = true;
        }
        cursorRow = rr;
        cursorCol = cc + col.span;
        if (cursorCol >= columns.length) {
          cursorRow++;
          cursorCol = 0;
        }
        const cw =
            columns.slice(cc, cc + col.span).reduce((a, b) => a + b, 0) +
            gapX * (col.span - 1),
          xx = ix + columnOffset + columns.slice(0, cc).reduce((a, b) => a + b, 0) + gapX * cc,
          cm = this.edges(cs, "margin", iw),
          specified = Number.isFinite(
            this.styles.px(cs.width, cw, this.font(cs)),
          ),
          justify = cs.justifySelf || s.justifyItems;
        this.node(
          child,
          xx,
          0,
          cw,
          String(cs.height).includes("%") && (!s.gridTemplateRows || ["none","auto"].includes(s.gridTemplateRows)) ? NaN : flowH,
          specified?undefined:justify&& !['normal','stretch'].includes(justify)?Math.min(cw-cm[1]-cm[3],this.intrinsic(child,cw)):cw-cm[1]-cm[3],
          undefined,
        );
        if (justify === "center")
          this.shift(child, (cw - child.box.width - cm[1] - cm[3]) / 2, 0);
        else if(['end','flex-end','right'].includes(justify))this.shift(child,cw-child.box.width-cm[1]-cm[3],0);
        items.push({
          n: child,
          row: rr,
          col: cc,
          rs: row.span,
          cs: col.span,
          cw,
          cm,
          computed: cs,
        });
      }
      const rowHeight = Array.from({ length: occupied.length }, () => 0),
        explicitRows = String(s.gridTemplateRows || "")
          .split(/\s+/)
          .map((v) => this.styles.px(v, ih, f));
      for (let i = 0; i < rowHeight.length; i++)
        if (Number.isFinite(explicitRows[i])) rowHeight[i] = explicitRows[i];
      for (const e of items.filter((e) => e.rs === 1 && !Number.isFinite(explicitRows[e.row])))
        rowHeight[e.row] = Math.max(
          rowHeight[e.row],
          e.n.box.height + e.cm[0] + e.cm[2],
        );
      for (const e of items.filter((e) => e.rs > 1)) {
        const total =
            rowHeight.slice(e.row, e.row + e.rs).reduce((a, b) => a + b, 0) +
            gapY * (e.rs - 1),
          missing = e.n.box.height + e.cm[0] + e.cm[2] - total;
        const auto = Array.from({length:e.rs},(_,i)=>e.row+i).filter(r=>!Number.isFinite(explicitRows[r]));
        if (missing > 0 && auto.length)
          for (const r of auto) rowHeight[r] += missing / auto.length;
      }
      const minGridHeight = Math.max(0, this.px(s.minHeight, availableH, f) -
        (s.boxSizing === "border-box" ? vertical : 0));
      const targetGridHeight = Math.max(fixedH ? ih : 0, minGridHeight);
      const freeRows = targetGridHeight > 0
          ? Math.max(
              0,
              targetGridHeight -
                rowHeight.reduce((a, b) => a + b, 0) -
                gapY * Math.max(0, rowHeight.length - 1),
            )
          : 0,
        autoRows = rowHeight
          .map((_, i) => i)
          .filter((i) => !Number.isFinite(explicitRows[i]));
      let gridOffset = 0;
      if (
        freeRows &&
        (!s.alignContent || ["normal", "stretch"].includes(s.alignContent)) &&
        autoRows.length
      )
        for (const i of autoRows) rowHeight[i] += freeRows / autoRows.length;
      else if (s.alignContent === "center") gridOffset = freeRows / 2;
      else if (["end", "flex-end"].includes(s.alignContent))
        gridOffset = freeRows;
      for (const e of items) {
        const yy =
            iy +
            gridOffset +
            rowHeight.slice(0, e.row).reduce((a, b) => a + b, 0) +
            e.row * gapY,
          rh =
            rowHeight.slice(e.row, e.row + e.rs).reduce((a, b) => a + b, 0) +
            gapY * (e.rs - 1),
          align = e.computed.alignSelf || s.alignItems;
        this.shift(e.n, 0, yy + e.cm[0] - e.n.box.y);
        if (String(e.computed.height).includes("%"))
          this.node(e.n, e.n.box.x - e.cm[3], yy, e.cw, rh,
            e.n.box.width, undefined);
        if (
          align === "stretch" &&
          !Number.isFinite(
            this.styles.px(e.computed.height, ih, this.font(e.computed)),
          )
        )
          this.node(
            e.n,
            e.n.box.x - e.cm[3],
            yy,
            e.cw,
            flowH,
            e.n.box.width,
            rh - e.cm[0] - e.cm[2],
          );
        else if (align === "center" || align === "end" || align === "flex-end")
          this.shift(
            e.n,
            0,
            (rh - e.n.box.height - e.cm[0] - e.cm[2]) /
              (align === "center" ? 2 : 1),
          );
      }
      contentH =
        rowHeight.reduce((a, b) => a + b, 0) +
        Math.max(0, rowHeight.length - 1) * gapY;
    } else {
      const paragraph=this.inlineParagraph(n,flow,ix,iy,iw,s,flowH);
      if(paragraph!==null)contentH=paragraph;
      else {
      const formatStyle=this.inlineStruts.get(n)??s;
      const formatAbove=Math.max(this.baseline(s),this.baseline(formatStyle)),formatLine=formatAbove+Math.max(this.line(s)-this.baseline(s),this.line(formatStyle)-this.baseline(formatStyle));
      n._inlineBaseline=formatStyle!==s?formatAbove:undefined;
      let cursor = iy,
        lineX = ix,
        lineH = formatLine,
        previousMargin = 0;
      let previousMarginGroup={positive:0,negative:0};
      let inlineLine = [];
      const buttonContentWidth = n.name === "button" && ["block","inline-block"].includes(s.display)
        ? Math.min(iw,Math.max(0,...flow.map(child=>{
            const margin=child.nodeType===1?this.edges(this.styles.layoutOf(child),"margin",iw):[0,0,0,0];
            return this.intrinsic(child,iw)+margin[1]+margin[3];
          }))) : iw;
      const flush = () => {
        if (!inlineLine.length) return;
        const strut=Math.max(this.baseline(s),this.baseline(formatStyle)),entries=inlineLine.flatMap(child=>{
          const cs=child.nodeType===3?s:this.styles.layoutOf(child);
          const vertical=child.nodeType===3?0:this.styles.px(cs.verticalAlign,this.line(cs),this.font(cs));
          if(child.nodeType===1&&cs.verticalAlign&&cs.verticalAlign!=='baseline'&&!Number.isFinite(vertical))return [];
          if(child.nodeType===1&&!['inline','inline-flex'].includes(cs.display)&&!['img','svg','canvas'].includes(child.name)&&!this.emptyInlineBox(child,cs)){
            if(cs.display==='inline-grid'){const run=child.textRuns?.[0]??child._children.flatMap(c=>c.textRuns??[])[0];if(run){const delta=strut-(run.y-child.box.y);this.shift(child,0,delta);lineH=Math.max(lineH,child.box.height+delta);}}
            return [];
          }
          let baseline;
          if(child._inlineFlow)baseline=child._inlineFlow.baseline;
          else if(['img','svg','canvas'].includes(child.name))baseline=child.box.height;
          else if(['inline-grid','inline-flex','inline-block'].includes(cs.display)){
            const runs=[];const visit=n=>{runs.push(...(n.textRuns??[]));for(const c of n._children??[])if(!['absolute','fixed'].includes(c.computed?.position))visit(c);};visit(child);
            const run=cs.display==='inline-block'?runs.at(-1):runs[0];baseline=run?run.y-child.box.y:child.box.height;
          }else baseline=child.nodeType===3?Math.max(this.baseline(cs),strut):(child._inlineBaseline??this.baseline(cs));
          const margin=child.nodeType===1&&cs.display!=='inline'?this.edges(cs,'margin',iw):[0,0,0,0];
          return [{child,baseline:baseline+margin[0]+finite(vertical),height:(child._inlineFlow?.height??(child.nodeType===3?this.line(cs):child.box.height))+margin[0]+margin[2],global:(child._inlineFlow?.global??(child.nodeType===3?(child.textRuns?.at(-1)?.y??cursor+baseline):child.box.y+baseline))+finite(vertical)}];
        });
        const above=Math.max(strut,...entries.map(e=>e.baseline)),below=Math.max(formatLine-strut,...entries.map(e=>e.height-e.baseline));
        lineH=Math.max(lineH,above+below);
        for(const e of entries){const delta=cursor+above-e.global;if(!delta)continue;
          if(e.child.nodeType===3&&e.child.textRuns?.length>1){for(const run of e.child.textRuns)if(run.y>=cursor)run.y+=delta;e.child.box.height=Math.max(e.child.box.height,cursor+lineH-e.child.box.y);}
          else this.shift(e.child,0,delta);
        }
        const used = inlineLine.at(-1).box.x + inlineLine.at(-1).box.width - ix,
          shift =
            s.textAlign === "center"
              ? (iw - used) / 2
              : s.textAlign === "right"
                ? iw - used
                : 0;
        if (shift > 0) inlineLine.forEach((c) => this.shift(c, shift, 0));
        cursor += lineH;
        lineX = ix;
        lineH = formatLine;
        inlineLine = [];
      };
      for (const child of flow) {
        if (child.name === "br") {
          const empty = !inlineLine.length;
          flush();
          if (empty) cursor += this.line(s);
          child.box = {x:ix,y:cursor,width:0,height:0};
          child.layoutHidden = false;
          previousMargin = 0;previousMarginGroup={positive:0,negative:0};
          continue;
        }
        const cs = child.nodeType === 3 ? s : this.styles.layoutOf(child);
        const tail=child.nodeType===1&&['left','right'].includes(cs.float)?flow.slice(flow.indexOf(child)+1):null;
        const clearfix=tail&&['both',cs.float].includes(this.styles.layoutOf(n,'after').clear);
        const terminalFloat=tail&&tail.every(c=>c.nodeType===1&&['both',cs.float].includes(this.styles.layoutOf(c).clear))&&(fixedH||tail.length>0||clearfix);
        if(terminalFloat){
          flush();const cm=this.edges(cs,'margin',iw),cw=Math.min(iw,Math.max(0,this.intrinsic(child,iw)));
          this.node(child,ix+cm[3],cursor+cm[0],iw,flowH,Number.isFinite(this.styles.px(cs.width,iw,this.font(cs)))?undefined:cw,undefined);
          if(cs.float==='right')this.shift(child,ix+iw-cm[1]-child.box.width-child.box.x,0);
          cursor=child.box.y+child.box.height+cm[2];previousMargin=cm[2];previousMarginGroup={positive:Math.max(0,cm[2]),negative:Math.min(0,cm[2])};continue;
        }
        const inline = child.nodeType===3||["inline","inline-block","inline-flex","inline-grid"].includes(cs.display);
        this.inlineStruts.delete(child);delete child._inlineFlow;
        if (!inline) {
          flush();
          const cm = this.edges(cs, "margin", iw);
          const topGroup=this.marginGroup(child,'top',iw),bottomGroup=this.marginGroup(child,'bottom',iw);
          cm[0] = this.marginTotal(topGroup);cm[2]=this.marginTotal(bottomGroup);
          const collapsedFirst = child === this.topMarginChild(n, iw);
          const buttonContent = n.name === "button" &&
            ["block", "inline-block"].includes(s.display) && !Number.isFinite(this.styles.px(cs.width,iw,this.font(cs)));
          const childW = buttonContent ? buttonContentWidth : iw;
          this.node(
            child,
            ix + (buttonContent && s.textAlign === "center" ? (iw-childW)/2 : 0),
            collapsedFirst ? cursor - cm[0] : cursor +
              this.marginTotal(this.joinMargins(previousMarginGroup,topGroup)) - previousMargin - cm[0],
            childW,
            flowH,
            undefined,
            undefined,
          );
          cursor = child.box.y + child.box.height + cm[2];
          previousMargin = cm[2];
          previousMarginGroup=bottomGroup;
          continue;
        }
        if (child.nodeType === 3) {
          let text = child.data.replace(/\s+/g, " ");
          if (lineX === ix) text = text.trimStart();
          if (child === flow.at(-1) && !['pre','pre-wrap','break-spaces'].includes(cs.whiteSpace)) text = text.trimEnd();
          const runs = [];
          let chunk = "";
          const push = () => {
            if (!chunk) return;
            const w = this.lineWidth(chunk,cs,ix+iw-lineX);
            runs.push({
              text: chunk,
              width:w,
              x: lineX,
              y: cursor + Math.max(this.baseline(cs),this.baseline(formatStyle)),
              font: cs.font,
              letterSpacing: this.px(cs.letterSpacing,0,this.font(cs)),
              color: cs.color,
            });
            lineX += w;
            chunk = "";
          };
          let firstY = cursor,
            firstX = lineX;
          for (const char of lineUnits(text,cs)) {
            const width = this.lineWidth(chunk+char,cs,ix+iw-lineX);
            if (
              cs.whiteSpace !== "nowrap" &&
              (chunk || lineX > ix + 1 / 64) &&
              lineX + width > ix + iw + 1 / 64 &&
              lineX + width > ix + 1
            ) {
              push();
              cursor += lineH;
              lineX = ix;
              lineH = formatLine;
            }
            chunk += char;
          }
          push();
          child.textRuns = runs;
          child.box = {
            x: firstX,
            y: firstY,
            width: Math.max(
              0,
              ...runs.map((r) => r.x + (r.width??this.widthOf(r.text,cs)) - firstX),
            ),
            height: cursor - firstY + lineH,
          };
          child.layoutHidden = false;
          inlineLine.push(child);
        } else {
          const cw = Math.min(iw, this.intrinsic(child, iw));
          if (lineX + cw > ix + iw && lineX > ix) flush();
          const pureInline=cs.display==='inline'&&!['input','select','textarea','button','img','svg','canvas'].includes(child.name)&&!child.generatedBefore&&!child.generatedAfter&&['static','relative'].includes(cs.position)&&(!cs.transform||cs.transform==='none')&&this.edges(cs,'padding',iw).every(v=>v===0)&&this.edges(cs,'border',iw).every(v=>v===0)&&!cs.backgroundImage?.includes('url(');
          if(pureInline)this.inlineStruts.set(child,formatStyle);
          this.node(child, lineX, cursor, cw, flowH, cw, undefined);
          let inlineFlowHeight=child.box.height;
          if(pureInline){
            const runs=[];const collectRuns=c=>{runs.push(...(c.textRuns??[]));for(const q of c._children)collectRuns(q);};collectRuns(child);
            if(runs.length){
              this.ctx.font=cs.font;const metrics=this.ctx.measureText(child.text||'Mg'),a=metrics.fontBoundingBoxAscent??this.font(cs)*.8,d=metrics.fontBoundingBoxDescent??this.font(cs)*.2;
              const left=Math.min(...runs.map(r=>r.x)),right=Math.max(...runs.map(r=>r.x+(r.width??this.widthOf(r.text,cs)))),top=Math.min(...runs.map(r=>r.y))-a,bottom=Math.max(...runs.map(r=>r.y))+d;
              const singleLine=new Set(runs.map(r=>r.y)).size===1;
              const simple=child._children.every(c=>c.nodeType===3);child._inlineFlow={height:singleLine&&simple?this.line(cs):inlineFlowHeight,baseline:singleLine?(simple?this.baseline(cs):runs[0].y-child.box.y):(child._inlineBaseline??this.baseline(cs)),global:runs[0].y};
              child.box={x:left,y:top,width:Math.ceil((right-left)*64)/64,height:bottom-top};child._inlineBaseline=a;
            }
          }
          const cm = this.edges(cs, "margin", iw);
          lineX = child.box.x + child.box.width+cm[1];
          lineH = Math.max(lineH, inlineFlowHeight + cm[0] + cm[2]);
          previousMargin = 0;
          previousMarginGroup={positive:0,negative:0};
          inlineLine.push(child);
        }
      }
      flush();
      contentH = cursor - iy - (flow.at(-1)===this.bottomMarginChild(n,availableW)?previousMargin:0);
      }
    }
    height = fixedH ? height : Math.max(0, finite(height, contentH + vertical));
    height = Math.max(height, this.px(s.minHeight, availableH, f)+(s.boxSizing==="border-box"?0:vertical));
    height = Math.min(height, this.px(s.maxHeight, availableH, f, Infinity)+(s.boxSizing==="border-box"?0:vertical));
    height=Math.floor(height*64)/64;
    n.box.height = Math.max(0, height);
    if (n.name === "button" && ["block", "inline-block"].includes(s.display)) {
      const delta=(height-vertical-contentH)/2;
      if(delta>0)for(const child of flow)this.shift(child,0,delta);
    }
    if (!n.value && n.attribs.placeholder && n.textRuns?.length)
      n.textRuns[0].color = this.styles.layoutOf(n, "placeholder").color;
    if (
      (n.name === "select" ||
        (n.name === "input" &&
          !["checkbox", "radio", "range", "hidden"].includes(n.type))) &&
      n.textRuns?.length
    ) {
      const run = n.textRuns[0];
      run.y = by + (height - this.line(s)) / 2 + this.baseline(s);
      if (n.name === "select" && s.appearance !== "none") run.x += 4;
    }
    if (
      ["grid", "inline-grid"].includes(s.display) &&
      !flow.some((c) => c.nodeType === 1) &&
      s.alignItems === "center"
    ) {
      const delta = (height - vertical - contentH) / 2;
      if (delta > 0) for (const c of flow) this.shift(c, 0, delta);
    }
    n.contentHeight = contentH + vertical;
    n.contentWidth = contentW + horizontal;
    for (const child of [...absolute,...n._absoluteDescendants]) {
      const cs = this.styles.layoutOf(child),
        fixed = cs.position === "fixed",
        viewport=fixed||!this.absoluteContainer(n),
        cb = viewport
          ? { x: 0, y: 0, ...this.size() }
          : {
              x: bx + b[3],
              y: by + b[0],
              width: width - b[1] - b[3],
              height: height - b[0] - b[2],
            },
        cf = this.font(cs),
        left = this.position(cs.left, cb.width, cf),
        right = this.position(cs.right, cb.width, cf),
        top = this.position(cs.top, cb.height, cf),
        bottom = this.position(cs.bottom, cb.height, cf),
        cw = this.styles.px(cs.width, cb.width, cf),
        ch = this.styles.px(cs.height, cb.height, cf);
      const forceW =
          !Number.isFinite(cw) &&
          Number.isFinite(left) &&
          Number.isFinite(right)
            ? cb.width - left - right
            : !Number.isFinite(cw)
              ? Math.min(
                  Math.max(0, cb.width - finite(left) - finite(right)),
                  this.intrinsic(child, cb.width),
                )
              : undefined,
        forceH =
          child.name !== "dialog" &&
          !Number.isFinite(ch) &&
          Number.isFinite(top) &&
          Number.isFinite(bottom)
            ? cb.height - top - bottom
            : undefined;
      child.absoluteContext=cb;
      child.absoluteOwner=viewport?null:n;
      this.node(
        child,
        cb.x + finite(left),
        cb.y + finite(top),
        cb.width,
        cb.height,
        forceW,
        forceH,
      );
      if (!Number.isFinite(left) && Number.isFinite(right))
        this.shift(
          child,
          cb.x + cb.width - right - child.box.width - child.box.x,
          0,
        );
      if (!Number.isFinite(top) && Number.isFinite(bottom))
        this.shift(
          child,
          0,
          cb.y + cb.height - bottom - child.box.height - child.box.y,
        );
    }
    if (n.modal) {
      const v = this.size();
      this.shift(
        n,
        (s.marginLeft==='auto'&&s.marginRight!=='auto'?v.width-n.box.width-this.px(s.marginRight,v.width,f):s.marginRight==='auto'&&s.marginLeft!=='auto'?this.px(s.marginLeft,v.width,f):s.marginLeft==='auto'&&s.marginRight==='auto'?(v.width-n.box.width)/2:n.box.x)-n.box.x,
        (s.marginTop==='auto'&&s.marginBottom!=='auto'?v.height-n.box.height-this.px(s.marginBottom,v.width,f):s.marginBottom==='auto'&&s.marginTop!=='auto'?this.px(s.marginTop,v.width,f):s.marginTop==='auto'&&s.marginBottom==='auto'?(v.height-n.box.height)/2:n.box.y)-n.box.y,
      );
    }
    if (s.position === "relative")
      this.shift(
        n,
        this.px(s.left, width, f) - this.px(s.right, width, f),
        this.px(s.top, height, f) - this.px(s.bottom, height, f),
      );
    return n.box;
  }
  clampScroll(n){
    if(n.layoutHidden)return;
    const b=n.borders??[0,0,0,0],clientH=Math.round(Math.max(0,n.box.height-b[0]-b[2])),clientW=Math.round(Math.max(0,n.box.width-b[1]-b[3]));
    const maxY=Math.max(0,Math.round((n.contentHeight??n.box.height)-b[0]-b[2])-clientH),maxX=Math.max(0,Math.round((n.contentWidth??n.box.width)-b[1]-b[3])-clientW);
    if(n._scrollTop>maxY)n.scrollTop=maxY;if(n._scrollLeft>maxX)n.scrollLeft=maxX;
    for(const child of n._children)this.clampScroll(child);
  }
  absoluteContainer(node){
    const s=this.styles.layoutOf(node);return s.display!=='contents'&&(s.position!=='static'||s.transform&&s.transform!=='none'||s.filter&&s.filter!=='none'||s.perspective&&s.perspective!=='none'||/(?:paint|layout|strict|content)/.test(s.contain??''));
  }
  sticky(n) {
    if(n.layoutHidden)return;
    if (n.computed?.position === "sticky") {
      let p = n.parent;
      while (p && !["auto", "scroll", "hidden"].includes(p.computed?.overflowY))
        p = p.parent;
      const cb = p?.box;
      if (cb) {
        const bottom = this.styles.px(n.computed.bottom, cb.height),
          top = this.styles.px(n.computed.top, cb.height);
        let y = n.box.y;
        if (Number.isFinite(bottom))
          y = Math.min(
            y,
            cb.y +
              cb.height -
              (p.borders?.[2] ?? 0) - (p.padding?.[2]??0) -
              bottom -
              n.box.height +
              (p.scrollTop ?? 0),
          );
        if (Number.isFinite(top))
          y = Math.max(y, cb.y + (p.borders?.[0] ?? 0)+(p.padding?.[0]??0) + top + (p.scrollTop ?? 0));
        const delta=y-n.box.y;
        if(delta){this.stickyShifts.push({node:n,delta});this.shift(n,0,delta);}
      }
    }
    for (const c of n.name==='svg'?[]:n._children) this.sticky(c);
  }
  tracks(value, width, gap, children = [],font=16) {
    if (!value || value === "none") {
      const minimum=Math.max(width,...children.filter(n=>n.nodeType===1).map(n=>{
        const s=this.styles.layoutOf(n),f=this.font(s),m=this.edges(s,'margin',width);
        const w=this.styles.px(s.width,width,f),min=this.px(s.minWidth,width,f),max=this.px(s.maxWidth,width,f,Infinity);
        if(!Number.isFinite(w)&&!min)return 0;
        const extra=s.boxSizing==='border-box'?0:this.edges(s,'padding',width)[1]+this.edges(s,'padding',width)[3]+this.px(s.borderLeftWidth,width,f)+this.px(s.borderRightWidth,width,f);
        return Math.max(min,Math.min(Number.isFinite(w)?w:0,max))+extra+m[1]+m[3];
      }));
      return [minimum];
    }
    value = value.replace(
      /repeat\(auto-(?:fit|fill),\s*minmax\((\d+)px,\s*1fr\)\)/g,
      (_, min) =>
        "repeat(" +
        Math.max(1, Math.floor((width + gap) / (Number(min) + gap))) +
        ",1fr)",
    );
    let text = value.replace(
      /repeat\((\d+),\s*((?:minmax\([^)]*\)|[^)])+)\)/g,
      (_, n, v) => Array(+n).fill(v).join(" "),
    );
    const tokens = text.match(/minmax\([^)]*\)|[^\s]+/g) ?? ["1fr"];
    let fixed = 0,
      fr = 0;
    const tracks = tokens.map((t, index) => {
      if (t.startsWith("minmax(")) t = t.slice(7, -1).split(",").at(-1).trim();
      if (/fr$/.test(t)) {
        fr += parseFloat(t);
        return { fr: parseFloat(t) };
      }
      if (t === "auto") {
        const px = Math.max(
          0,
          ...children
            .filter((n, i) => {
              if (n.nodeType !== 1) return false;
              const s = this.styles.layoutOf(n),
                col = String(s.gridColumn || s.gridColumnStart)
                  .split("/")[0]
                  .trim();
              if (/^\d+$/.test(col)) return Number(col) - 1 === index;
              const areaRows = [
                  ...String(
                    this.styles.layoutOf(n.parentElement).gridTemplateAreas || "",
                  ).matchAll(/[\"']([^\"']+)[\"']/g),
                ].map((m) => m[1].trim().split(/\s+/)),
                areaCol = areaRows
                  .find((row) => row.includes(s.gridArea))
                  ?.indexOf(s.gridArea);
              if (areaCol >= 0) return areaCol === index;
              return i % tokens.length === index;
            })
            .map((n) => {
              const margin = this.edges(this.styles.layoutOf(n), "margin", width);
              return this.intrinsic(n, width) + margin[1] + margin[3];
            }),
        );
        fixed += px;
        return { px };
      }
      const px = this.px(t,width,font);
      fixed += px;
      return { px };
    });
    const remaining = Math.max(
      0,
      width - fixed - gap * Math.max(0, tracks.length - 1),
    );
    return tracks.map(
      (t) => Math.floor((t.px ?? (remaining * t.fr) / (fr || 1)) * 64) / 64,
    );
  }
  shift(n, dx, dy, descendant=false) {
    if(descendant&&n.computed?.position==='fixed')return;
    dx=Math.floor((n.box.x+dx)*64)/64-n.box.x;dy=Math.floor((n.box.y+dy)*64)/64-n.box.y;
    n.box.x += dx;
    n.box.y += dy;
    for (const r of n.textRuns ?? []) {
      r.x += dx;
      r.y += dy;
    }
    for (const c of [n.generatedBefore, ...n._children, n.generatedAfter].filter(
      Boolean,
    ))
      this.shift(c, dx, dy, true);
  }
  matrixSelf(n, parent, parentBox) {
    const s = n.computed ?? {},
      b = n.box;
    if (s.display === "contents") {
      return mul(parent,translate(-(n.parent?.scrollLeft ?? 0),-(n.parent?.scrollTop ?? 0)));
    }
    let matrix =
      s.position === "fixed"
        ? translate(b.x, b.y)
        : mul(
            parent,
            translate(
              b.x - parentBox.x - (n.parent?.scrollLeft ?? 0),
              b.y - parentBox.y - (n.parent?.scrollTop ?? 0),
            ),
          );
    if(s.transform && s.transform!=='none'){
    const origin = String(s.transformOrigin || "50% 50%").split(" "),
      position = (v, extent) => v === "center" ? extent/2 :
        ["right", "bottom"].includes(v) ? extent :
        ["left", "top"].includes(v) ? 0 : this.px(v, extent),
      ox = position(origin[0], b.width),
      oy = position(origin[1] ?? "center", b.height);
    const t = affine(s.transform,b.width,b.height,(value,extent)=>this.styles.px(value,extent));
    matrix = mul(matrix, mul(translate(ox, oy), mul(t, translate(-ox, -oy))));
    }
    return matrix;
  }
  matrix(n, parent, parentBox) {
    if(n.layoutHidden)return;
    const matrix=n.world=this.matrixSelf(n,parent,parentBox),b=n.box;
    if(n.computed?.display==='contents'){for(const child of n._children)this.matrix(child,matrix,parentBox);return;}
    if (n.generatedBefore) this.matrix(n.generatedBefore, matrix, b);
    if (n.name !== 'svg') for (const child of n._children) this.matrix(child, matrix, b);
    if (n.generatedAfter) this.matrix(n.generatedAfter, matrix, b);
  }
}
