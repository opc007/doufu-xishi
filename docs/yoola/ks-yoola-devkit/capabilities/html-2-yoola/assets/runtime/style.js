import {boundedOpacity} from './opacity.js';
import { simpleSelector, selectorCache } from './simple-selector.js';
import {aliasFontFamilies} from './font-metric-key.js';
import { splitLayers } from "./background.js";
import Parser from "postcss/lib/parser";
import Input from "postcss/lib/input";
import list from "postcss/lib/list";
import { compile } from "css-select";
import { adapter, isFocusVisible } from "./tree.js";
import {classStyleImpact,classTestsChange} from './class-style-impact.js';
import {identitySelector} from './identity-selector.js';
// Index only positive constraints on the selector's final subject. Nested
// :is/:not/:has arguments and attribute values are not subject constraints.
export function selectorBucket(selector) {
  if(selector.includes('\\'))return '*';
  let subject='',last='',depth=0,brackets=0,quote='';
  for(const c of selector.trim()){
    if(quote){if(c===quote)quote='';continue;}
    if(c==='"'||c==="'"){quote=c;continue;}
    if(c==='['){if(!depth&&!brackets)subject+='*';brackets++;continue;}if(c===']'){brackets--;continue;}
    if(brackets)continue;
    if(c==='('){depth++;continue;}if(c===')'){depth--;continue;}
    if(depth)continue;
    if(/[\s>+~]/.test(c)){if(subject)last=subject;subject='';}else subject+=c;
  }
  subject=subject||last;
  if(depth||brackets||quote||/[^\x00-\x7f]|\|/.test(subject))return '*';
  return subject.match(/#[_a-zA-Z-][\w-]*/)?.[0]??subject.match(/\.[_a-zA-Z-][\w-]*/)?.[0]??subject.match(/^[a-z][\w-]*/i)?.[0]?.toLowerCase()??'*';
}
export const camel = (s) =>
  s.startsWith("--") ? s : s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
export function split(value) {
  const text = String(value ?? ""),
    parts = [];
  let token = "",
    depth = 0,
    quote = "";
  for (const ch of text) {
    if (quote) {
      token += ch;
      if (ch === quote) quote = "";
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      token += ch;
      continue;
    }
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (/\s/.test(ch) && depth === 0) {
      if (token) {
        parts.push(token);
        token = "";
      }
    } else token += ch;
  }
  if (token) parts.push(token);
  return parts;
}

// Only top-level slashes separate font-size and line-height. Nested math,
// variables and quoted family names retain their complete token.
export function fontFields(value) {
  let spaced='',depth=0,quote='',escape=false;
  for(const c of String(value)){
    if(escape){spaced+=c;escape=false;continue;}
    if(c==='\\'){spaced+=c;escape=true;continue;}
    if(quote){spaced+=c;if(c===quote)quote='';continue;}
    if(c==='"'||c==="'"){quote=c;spaced+=c;continue;}
    if(c==='(')depth++;if(c===')')depth--;
    spaced+=c==='/'&&!depth?' / ':c;
  }
  const tokens=split(spaced),size=tokens.findIndex(t=>/^(?:(?:calc|clamp|min|max|var)\(|(?:\d*\.)?\d+(?:px|em|rem|%|vw|vh|vmin|vmax|dvw|dvh|cqw|cqh|cqi|cqb|cqmin|cqmax)$)/i.test(t));
  if(size<0)return null;
  let next=size+1,lineHeight='normal';
  if(tokens[next]==='/'){lineHeight=tokens[next+1];next+=2;}
  if(!lineHeight||!tokens[next])return null;
  const prefix=tokens.slice(0,size);
  return {fontStyle:prefix.find(t=>/^(?:italic|oblique)$/.test(t))??'normal',fontWeight:prefix.find(t=>/^(?:bold|bolder|lighter|[1-9]\d{0,2})$/.test(t))??'400',fontSize:tokens[size],lineHeight,fontFamily:tokens.slice(next).join(' ')};
}

// Container-query lengths are not implemented by this layout backend. Keep
// the author's earlier supported fallback rather than overriding it with NaN.
export function unsupportedContainerLength(prop,value){
  if(prop.startsWith('--'))return false;
  const withoutStrings=String(value).replace(/url\((?:[^()]|\([^()]*\))*\)|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/gi,'');
  return /(?:\d|\.)cq(?:w|h|i|b|min|max)\b/i.test(withoutStrings);
}

function outlineParts(value) {
  if(['inherit','initial','unset','revert','revert-layer'].includes(value))return {Width:value,Style:value,Color:value};
  const tokens=split(value),styles=['none','hidden','solid','dashed','dotted','double','groove','ridge','inset','outset','auto'];
  const style=tokens.find(v=>styles.includes(v))??'none';
  const width=tokens.find(v=>/^(?:thin|medium|thick)$|^(?:\d|\.\d)|^(?:calc|min|max|clamp)\(/.test(v))??'medium';
  return {Width:width,Style:style,Color:tokens.filter(v=>v!==width&&v!==style).join(' ')||'currentColor'};
}
export function fields(declarations) {
  const out = {};
  const set = (key, value) => {
    key = camel(key);
    out[key] = value;
    if(key==='outline'){
      const parts=outlineParts(value);
      for(const part of ['Width','Style','Color'])out['outline'+part]=String(value).includes('var(')?{outlineShorthand:value,outlinePart:part}:parts[part];
    }
    if(/^border(Inline|Block)(Start|End)?(Width|Style|Color)?$/.test(key)){
      const [,axis,end,part]=key.match(/^border(Inline|Block)(Start|End)?(Width|Style|Color)?$/),sides=axis==='Block'?['Top','Bottom']:['Left','Right'];
      const selected=end?[sides[end==='Start'?0:1]]:sides,v=split(value);
      selected.forEach((side,i)=>set('border'+side+(part??''),part?(v[i]??v[0]):value));
    }
    if (/^(padding|margin)(Inline|Block)$/.test(key)) {
      const [, prefix, axis] = key.match(/^(padding|margin)(Inline|Block)$/),
        v = split(value);
      out[prefix + (axis === "Inline" ? "Left" : "Top")] = v[0];
      out[prefix + (axis === "Inline" ? "Right" : "Bottom")] = v[1] ?? v[0];
    }
    if (key === "placeItems") {
      const v = split(value);
      out.alignItems = v[0];
      out.justifyItems = v[1] ?? v[0];
    }
    if(key==='placeContent'){const v=split(value);out.alignContent=v[0];out.justifyContent=v[1]??v[0];}
    if (key === "background") {
      const layers = splitLayers(value),
        images = [],
        positions = [],
        sizes = [],
        repeats = [];
      out.backgroundColor = "transparent";
      for (const layer of layers) {
        let spaced = "",
          depth = 0,
          quote = "";
        for (const ch of layer) {
          if (quote) {
            spaced += ch;
            if (ch === quote) quote = "";
            continue;
          }
          if (ch === '\"' || ch === "'") {
            quote = ch;
            spaced += ch;
            continue;
          }
          if (ch === "(") depth++;
          if (ch === ")") depth--;
          spaced += ch === "/" && !depth ? " / " : ch;
        }
        const tokens = split(spaced),
          image =
            tokens.find((t) =>
              /^(?:url|(?:repeating-)?(?:linear|radial|conic)-gradient)\(/.test(
                t,
              ),
            ) ??
            (tokens.length > 1
              ? tokens.find((t) => t.startsWith("var("))
              : null),
          color = tokens.find(
            (t) =>
              t !== image &&
              /^(?:#[a-f\d]+|rgba?\([^)]*\)|hsla?\([^)]*\)|transparent|white|black|red|blue|green|var\([^)]*\))$/i.test(
                t,
              ),
          );
        if (color) out.backgroundColor = color;
        if (!image && tokens.length === 1) out.backgroundColor = tokens[0];
        images.push(image || "none");
        const slash = tokens.indexOf("/"),
          rest = tokens.filter(
            (t) =>
              t !== image &&
              t !== color &&
              !/^(?:repeat(?:-[xy])?|no-repeat|space|round|scroll|fixed|local|border-box|padding-box|content-box)$/.test(
                t,
              ),
          );
        const cut = rest.indexOf("/");
        positions.push(
          (cut >= 0 ? rest.slice(0, cut) : rest).join(" ") || "0% 0%",
        );
        sizes.push(cut >= 0 ? rest.slice(cut + 1).join(" ") || "auto" : "auto");
        repeats.push(
          tokens
            .filter((t) =>
              /^(?:repeat(?:-[xy])?|no-repeat|space|round)$/.test(t),
            )
            .join(" ") || "repeat",
        );
      }
      out.backgroundImage = images.join(",");
      out.backgroundPosition = positions.join(",");
      out.backgroundSize = sizes.join(",");
      out.backgroundRepeat = repeats.join(",");
    }
    if (
      [
        "margin",
        "padding",
        "borderWidth",
        "borderColor",
        "borderStyle",
        "inset",
      ].includes(key)
    ) {
      const v = split(value),
        prefix = key === "inset" ? "" : key.replace(/(Width|Color|Style)$/, ""),
        suffix = key.match(/(Width|Color|Style)$/)?.[1] ?? "";
      ["Top", "Right", "Bottom", "Left"].forEach(
        (side, i) =>
          (out[prefix + (prefix ? side : side.toLowerCase()) + suffix] =
            v[[0, 1, 2, 3][i]] ?? v[i === 2 ? 0 : i === 3 ? 1 : 0] ?? v[0]),
      );
    }
    if (key === "gap") {
      const v = split(value);
      out.rowGap = v[0];
      out.columnGap = v[1] ?? v[0];
    }
    if (key === "border" || /^border(Top|Right|Bottom|Left)$/.test(key)) {
      const v = split(value),
        width = v.find((t) => /^(\d|thin|medium|thick)/.test(t)) ?? "0",
        style =
          v.find((t) => /solid|dashed|dotted|double|none/.test(t)) ?? "none",
        color =
          v.filter((t) => t !== width && t !== style).join(" ") ||
          "currentColor";
      for (const side of key === "border"
        ? ["Top", "Right", "Bottom", "Left"]
        : [key.slice(6)]) {
        out["border" + side + "Width"] = width;
        out["border" + side + "Style"] = style;
        out["border" + side + "Color"] = color;
      }
    }
    if (key === "overflow") {
      out.overflowX = value;
      out.overflowY = value;
    }
    if (key === "flex" && value === "none") {
      out.flexGrow = "0";
      out.flexShrink = "0";
      out.flexBasis = "auto";
      return;
    }
    if (key === "flex" && value === "initial") {
      out.flexGrow = "0";
      out.flexShrink = "1";
      out.flexBasis = "auto";
      return;
    }
    if (key === "flex" && value === "auto") {
      out.flexGrow = "1";
      out.flexShrink = "1";
      out.flexBasis = "auto";
      return;
    }
    if (key === "flex") {
      const v = split(value);
      out.flexGrow = v[0] === "none" ? "0" : v[0] === "auto" ? "1" : v[0];
      out.flexShrink = v[1] ?? "1";
      out.flexBasis = v[2] ?? (v[0] === "auto" ? "auto" : "0%");
    }
    if (key === "flexFlow") {
      const v = split(value);
      out.flexDirection = v.find((s) => /row|column/.test(s)) ?? "row";
      out.flexWrap = v.find((s) => /wrap/.test(s)) ?? "nowrap";
    }
    if (key === "animation") {
      const animations = splitLayers(value).map((part) => {
        const v = split(part),
          times = v.filter((t) => /^-?[\d.]+m?s$/.test(t));
        return {
          name:
            v.find(
              (t) =>
                !(
                  /^-?[\d.]+m?s$/.test(t) ||
                  /^(?:ease(?:-in|-out|-in-out)?|linear|infinite|alternate(?:-reverse)?|reverse|normal|forwards|backwards|both|none|running|paused|[\d.]+)$/.test(
                    t,
                  ) ||
                  /^(?:cubic-bezier|steps)\(/.test(t)
                ),
            ) ?? "none",
          duration: times[0] ?? "0s",
          delay: times[1] ?? "0s",
          count: v.find((t) => t === "infinite" || /^[\d.]+$/.test(t)) ?? "1",
          timing: v.find(t=>/^(?:ease(?:-in|-out|-in-out)?|linear|step-start|step-end|(?:cubic-bezier|steps)\(.+\))$/.test(t))??'ease',
          direction: v.find(t=>/^(normal|reverse|alternate|alternate-reverse)$/.test(t))??'normal',
          fill: v.find(t=>/^(forwards|backwards|both)$/.test(t))??'none',
          play: v.find(t=>/^(running|paused)$/.test(t))??'running',
        };
      });
      out.animationName = animations.map((a) => a.name).join(",");
      out.animationDuration = animations.map((a) => a.duration).join(",");
      out.animationDelay = animations.map((a) => a.delay).join(",");
      out.animationIterationCount = animations.map((a) => a.count).join(",");
      for(const [field,key]of [['TimingFunction','timing'],['Direction','direction'],['FillMode','fill'],['PlayState','play']])out['animation'+field]=animations.map(a=>a[key]).join(',');
    }
    if(key==='transition') {
      const transitions=splitLayers(value).map(part=>{
        const v=split(part),times=v.filter(t=>/^-?[\d.]+m?s$/.test(t));
        return {property:v.find(t=>!times.includes(t)&&!/^(?:ease(?:-in|-out|-in-out)?|linear|(?:cubic-bezier|steps)\(.+\))$/.test(t))??'all',duration:times[0]??'0s',delay:times[1]??'0s',timing:v.find(t=>/^(?:ease(?:-in|-out|-in-out)?|linear|(?:cubic-bezier|steps)\(.+\))$/.test(t))??'ease'};
      });
      for(const [field,key]of [['Property','property'],['Duration','duration'],['Delay','delay'],['TimingFunction','timing']])out['transition'+field]=transitions.map(a=>a[key]).join(',');
    }
    if (key === "font" && value === "inherit") {
      for (const k of [
        "fontFamily",
        "fontSize",
        "fontWeight",
        "fontStyle",
        "lineHeight",
      ])
        out[k] = "inherit";
    }
    if (key === "font") {
      const parsed=fontFields(value);if(parsed)Object.assign(out,parsed);
    }
  };
  for (const [key, value] of Object.entries(declarations)) set(key, value);
  return out;
}
const inherited = [
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontStyle",
  "lineHeight",
  "color",
  "textAlign",
  "letterSpacing",
  "visibility",
  "whiteSpace",
  "pointerEvents",
  "cursor",
  "imageRendering",
  "textSpacingTrim",
];
const blocks = new Set(
  "html body main header footer section article div nav aside form fieldset legend figcaption dl dt dd p h1 h2 h3 h4 h5 h6 ul ol li details summary dialog figure blockquote".split(
    " ",
  ),
);
export class Styles {
  constructor(tree, size) {
    this.variableScopes=new WeakMap();this.styleRecords=new WeakMap();this.candidateLists=new Map();this.scopeCache=new WeakMap();this.scopeKeys=new WeakMap();this.emptyScope=Object.create(null);
    this.referenceFonts=new WeakMap();this.sourceFontFamilies=new WeakMap();
    this.lengthCache=new Map();
    this.simpleSelectors=selectorCache();
    this.tree = tree;
    this.size = size;
    this.rules = [];
    this.activeRules = [];this.focusRules=[];this.pseudoCandidates=new WeakMap();this.importantProperties=new WeakMap();this.inlineSelectorDependencies=false;
    this.structuralRoots = [];
    this.structuralPrefixClasses = new Set();
    this.index = new Map();
    this.contentIndex = new Map();
    this.contentAttributes = new Set();
    this.selectorAttributes=new Set();this.opaqueAttributeSelectors=false;
    this.warnings = new Set();
    this.fonts = [];
    this.keyframeNames = new Set();
    this.keyframes = new Map();
    this.reducedMotion = false;
    this.memo = new WeakMap();
    this.owners = new WeakMap();
    this.revision = -1;
    this.viewport = size();
    this.mediaMatches = new WeakMap();
    this.externalClassDependencies=new Set();
    this.externalIdDependencies=new Set();
    this.externalAttributeDependencies=new Set();
    this.siblingClassDependencies=new Set();
    this.siblingIdDependencies=new Set();
    this.siblingAttributeDependencies=new Set();
    this.structuralPrefixIds=new Set();
    this.structuralPrefixAttributes=new Set();
    this.childStructureFamily=false;
    this.classImpacts=new Map();this.classAttributeImpacts=[];this.opaqueClassImpact=false;this.inheritedZIndex=false;
  }
  add(css) {
    let ast;
    try {
      const parser = new Parser(new Input(css,{from:'scene-style-'+(this.sheetSequence=(this.sheetSequence??0)+1)+'.css'}));
      parser.parse();
      ast = parser.root;
    } catch (e) {
      this.warnings.add(e.message);
      return;
    }
    const walk = (nodes, media = []) => {
      for (const rule of nodes ?? []) {
        if (rule.type === "atrule") {
          if (rule.name.endsWith("keyframes")) {
            this.keyframeNames.add(rule.params);
            const frames=[];
            for(const frame of rule.nodes??[]) {
              const values=fields(Object.fromEntries((frame.nodes??[]).filter(d=>d.type==='decl').map(d=>[d.prop,d.value])));
              for(const key of list.comma(frame.selector)) {
                const offset=key==='from'?0:key==='to'?1:parseFloat(key)/100;
                if(Number.isFinite(offset))frames.push({offset,values});
              }
            }
            frames.sort((a,b)=>a.offset-b.offset);
            this.keyframes.set(rule.params,frames);
          }
          else if (rule.name === "media")
            walk(rule.nodes, [...media, rule.params]);
          else if (rule.name === "supports" || rule.name === "layer")
            walk(rule.nodes, media);
          else if (rule.name === "font-face")
            this.fonts.push(
              Object.fromEntries(
                (rule.nodes ?? [])
                  .filter((d) => d.type === "decl")
                  .map((d) => [camel(d.prop), d.value]),
              ),
            );
          continue;
        }
        if (rule.type !== "rule") continue;
        const normal = {},
          important = {};
        for (const d of rule.nodes ?? [])
          if (d.type === "decl") {
            if(unsupportedContainerLength(d.prop,d.value)){this.warnings.add('Unsupported container-query length: '+d.prop+': '+d.value);continue;}
            if(d.prop==='content')for(const m of d.value.matchAll(/attr\(\s*([\w-]+)\s*\)/g))this.contentAttributes.add(m[1]);
            (d.important ? important : normal)[d.prop] = d.value;
          }
        for (let selector of list.comma(rule.selector)) {
          if (/::?-webkit-(scrollbar|details-marker)/.test(selector)) continue;
          let pseudo = "";
          const match = selector.match(
            /::?(before|after|marker|backdrop|placeholder)$/,
          );
          if (match) {
            pseudo = match[1];
            selector = selector.slice(0, match.index);
          }
          for(const m of selector.matchAll(/\[\s*([\w-]+)/g))this.selectorAttributes.add(m[1].toLowerCase());
          if(selector.includes('[')&&(selector.includes('\\')||/\[\s*(?:\||[\w-]+\|)/.test(selector)))this.opaqueAttributeSelectors=true;
          try {
            const fallback = () => compile(selector, {
              adapter,
              cacheResults: false,
              relativeSelector: false,
              pseudos: {
                "focus-visible": isFocusVisible,
                "focus-within": (el) => el.contains(this.tree.activeElement),
                focus: (el) => el === this.tree.activeElement,
                hover: () => false,
                active: el => this.tree.pressed?.has(el)??false,
                modal: (el) => el.modal,
              },
            });
            const predicate = simpleSelector(selector,this.simpleSelectors) ?? identitySelector(selector,this.simpleSelectors,fallback) ?? fallback();
            const specificity =
              (selector.match(/#[\w-]+/g)?.length ?? 0) * 100 +
              (selector
                .replace(/:where\([^)]*\)/g, "")
                .match(/\.[\w-]+|\[[^\]]+\]|:(?!:)[\w-]+/g)?.length ?? 0) *
                10 +
              (selector.match(/(?:^|[\s>+~])(?:[a-z]+)(?=[\s.#[:>+~]|$)/g)
                ?.length ?? 0);
            const item = {
              predicate,
              pseudo,
              normal: fields(normal),
              important: fields(important),
              specificity,
              order: this.rules.length,
              media,
            };
            try{const impact=classStyleImpact(selector,pseudo,item.normal,item.important);for(const c of impact.classes){const list=this.classImpacts.get(c)??[];list.push(impact);this.classImpacts.set(c,list);}if(impact.tests.length)this.classAttributeImpacts.push(impact);}catch{this.opaqueClassImpact=true;}
            this.inheritedZIndex ||= [item.normal.zIndex,item.important.zIndex].some(v=>v&& !/^(?:auto|-?\d+)$/.test(v));
            // Descendant rules can be invalidated within the changed subtree.
            // Sibling and :has selectors can affect nodes outside it.
            if(/[+~]|:has\(/.test(selector)) {
              for(const m of selector.matchAll(/\.([\w-]+)/g))this.externalClassDependencies.add(m[1]);
              for(const m of selector.matchAll(/#([\w-]+)/g))this.externalIdDependencies.add(m[1]);
              for(const m of selector.matchAll(/\[\s*([\w-]+)/g))this.externalAttributeDependencies.add(m[1]);
              for(const [pseudo,attribute] of [['disabled','disabled'],['checked','checked'],['enabled','disabled']])
                if(selector.includes(':'+pseudo))this.externalAttributeDependencies.add(attribute);
            }
            if(/[+~]/.test(selector)) {
              for(const m of selector.matchAll(/\.([\w-]+)/g))this.siblingClassDependencies.add(m[1]);
              for(const m of selector.matchAll(/#([\w-]+)/g))this.siblingIdDependencies.add(m[1]);
              for(const m of selector.matchAll(/\[\s*([\w-]+)/g))this.siblingAttributeDependencies.add(m[1]);
              for(const [pseudo,attribute]of [['disabled','disabled'],['checked','checked'],['enabled','disabled']])if(selector.includes(':'+pseudo))this.siblingAttributeDependencies.add(attribute);
              if(selector.includes(':empty'))this.childStructureFamily=true;
            }
            if(selector.includes(':has(')) {
              const prefix=selector.slice(0,selector.indexOf(':has('));
              for(const m of prefix.matchAll(/\.([\w-]+)/g))this.structuralPrefixClasses.add(m[1]);
              for(const m of prefix.matchAll(/#([\w-]+)/g))this.structuralPrefixIds.add(m[1]);
              for(const m of prefix.matchAll(/\[\s*([\w-]+)/g))this.structuralPrefixAttributes.add(m[1]);
              for(const [pseudo,attribute]of [['disabled','disabled'],['checked','checked'],['enabled','disabled']])if(prefix.includes(':'+pseudo))this.structuralPrefixAttributes.add(attribute);
              if(/\[\s*class(?:[\s~|^$*=]|\])/.test(prefix))this.structuralClassWildcard=true;
              try {
                if(/:has\(\s*[+~]/.test(selector))throw Error('relative sibling');
                const predicate=compile(prefix||'*',{adapter,cacheResults:false,relativeSelector:false});
                const anchors=[];let from=0,witnessOnly=true;
                while((from=selector.indexOf(':has(',from))>=0){
                  let at=from+5,depth=1,quote='';const start=at;
                  for(;at<selector.length&&depth;at++){
                    const ch=selector[at];
                    if(quote){if(ch===quote&&selector[at-1]!=='\\')quote='';continue;}
                    if(ch==='"'||ch==="'"){quote=ch;continue;}
                    if(ch==='(')depth++;else if(ch===')')depth--;
                  }
                  if(depth)throw Error('unclosed has');
                  const relative=selector.slice(start,at-1);
                  for(const branch of list.comma(relative)){anchors.push(/[+~]/.test(branch)?'*':selectorBucket(branch));const simple=branch.trim();if(/[\s>+~]/.test(simple)||/:(?!not\(|is\(|where\()[a-z-]+/i.test(simple))witnessOnly=false;}
                  from=at;
                }
                predicate.anchors=anchors.includes('*')?null:[...new Set(anchors)];predicate.witnessOnly=witnessOnly;predicate.family=/[+~]/.test(selector);
                this.structuralRoots.push(predicate);
              } catch {this.structuralRoots.push(()=>true);}
            }
            this.rules.push(item);
            const focus=[...selector.matchAll(/:(focus(?:-visible|-within)?)\b/gi)];
            if(focus.length){let subject;try{subject=compile(selector.slice(0,focus[0].index)||'*',{adapter,cacheResults:false,relativeSelector:false});}catch{}this.focusRules.push({subject,kinds:new Set(focus.map(m=>m[1].toLowerCase())),ancestors:selector.includes(':has(')||focus.some(m=>m[1].toLowerCase()==='focus-within')});}
            this.inlineSelectorDependencies ||= /\[\s*style\b/i.test(selector);
            if(selector.includes(':active')) {
              let subject;
              try{subject=compile(selector.slice(0,selector.indexOf(':active'))||'*',{adapter,cacheResults:false,relativeSelector:false});}catch{}
              this.activeRules.push({...item,subject,family:/[+~]/.test(selector.slice(selector.indexOf(':active')+7))});
            }
            const key = selectorBucket(selector);
            if(['before','after'].includes(pseudo)&&('content' in item.normal||'content' in item.important)){
              const entries=this.contentIndex.get(key)??new Set();entries.add(item);this.contentIndex.set(key,entries);
            }
            (this.index.get(key) ?? this.index.set(key, []).get(key)).push(
              item,
            );
          } catch (e) {
            this.warnings.add(selector + ": " + e.message);
          }
        }
      }
    };
    walk(ast.nodes);
    this.memo = new WeakMap();
    this.tree.invalidate();
  }
  mayGeneratePseudo(node,pseudo) {
    // Generated boxes are not element subjects with their own ::before/after.
    if(node._pseudoOwner)return false;
    if(this.revision!==this.tree.styleRevision)this.viewport=this.size();
    let cached=this.pseudoCandidates.get(node);
    if(!cached||cached.version!==this.rules.length||cached.name!==node.name||cached.id!==node.id||cached.classes!==node.className){
      const candidates=new Set();for(const key of ['*',node.name,'#'+node.id,...node.className.split(/\s+/).map(c=>'.'+c)])for(const rule of this.contentIndex.get(key)??[])candidates.add(rule);
      cached={version:this.rules.length,name:node.name,id:node.id,classes:node.className,candidates};this.pseudoCandidates.set(node,cached);
    }
    // The bucket is only a coarse index. A :is() or complex selector can be
    // indexed under '*', but must not construct empty pseudo styles on every
    // unrelated element. Evaluate attributes/state/ancestors/media live.
    for(const rule of cached.candidates)if(rule.pseudo===pseudo&&this.active(rule.media)&&rule.predicate(node))return true;
    return false;
  }
  clear(node) {
    (this.pendingRoots??=new Set()).add(node);
    const stamp=this.tree.styleScopeRevision=(this.tree.styleScopeRevision??0)+1;
    for(let p=node;p;p=p.parent)p._styleScopeStamp=stamp;
    const clear=n=>{delete n._paintStyleOnly;this.memo.delete(n);for(const c of n._children)clear(c);};clear(node);
  }
  focusMayAffect(from,to,beforeVisible,afterVisible,modalityOnly=false){
    for(const rule of this.focusRules){
      if(modalityOnly&&!rule.kinds.has('focus-visible'))continue;
      if(rule.kinds.size===1&&rule.kinds.has('focus-visible')&&!beforeVisible&&!afterVisible)continue;
      if(!rule.subject)return true;
      for(const node of new Set([from,to]))for(let p=node;p;p=rule.ancestors?p.parentElement:null)if(rule.subject(p))return true;
    }
    return false;
  }
  press(next) {
    const roots=new Set(),union=new Set([...(this.tree.pressed??[]),...next]);
    for(const rule of this.activeRules) {
      if(!rule.subject){roots.add(this.tree.documentElement);continue;}
      for(const node of union)if(rule.subject(node))roots.add(rule.family?(node.parentElement??node):node);
    }
    const affected=new Set();
    const collect=n=>{if(n.nodeType!==1||n.layoutHidden||affected.has(n))return;affected.add(n);for(const c of n._children)collect(c);};
    for(const n of roots)collect(n);
    const before=new Map([...affected].map(n=>[n,this.of(n)]));
    this.tree.pressed=next;this.tree.activeAppearance=new Set();
    for(const n of roots)this.clear(n);
    let flow=false,changed=false;
    const visual=new Set(['opacity','transform','transformOrigin','filter','boxShadow','backgroundColor','background','backgroundImage','borderColor','borderTopColor','borderRightColor','borderBottomColor','borderLeftColor','outline','outlineWidth','outlineStyle','outlineColor','outlineOffset','visibility','pointerEvents']);
    for(const n of affected){const a=before.get(n),b=this.of(n),keys=this.changedKeys(a,b,true);n.computed=b;
      if(keys.length){changed=true;if(next.size&&keys.some(k=>!['cursor','touchAction','userSelect','transform','transformOrigin','opacity','visibility','pointerEvents'].includes(k)))this.tree.activeAppearance.add(n);this.tree.host.noteMotion?.(n);}
      if(keys.some(k=>!visual.has(k)&&!/^animation|^transition/.test(k)))flow=true;
    }
    if(flow)this.tree.invalidate();else if(changed)this.tree.invalidateScroll();
  }
  invalidateInline(node,key) {
    if(key==='maxHeight'&&key in node.inline&&this.revision===this.tree.styleRevision&&!this.inlineSelectorDependencies&&this.tree.host.canUsePaintLayout?.()){
      const cached=this.memo.get(node),base=cached?.[''];
      const inherits=n=>n.nodeType===1&&(this.of(n).maxHeight==='inherit'||['before','after'].some(p=>this.mayGeneratePseudo(n,p)&&this.of(n,p).maxHeight==='inherit')||n._children.some(inherits));
      const pseudoInherits=['before','after'].some(p=>this.mayGeneratePseudo(node,p)&&this.of(node,p).maxHeight==='inherit');
      if(base&&!this.importantProperties.get(base)?.has(key)&&!pseudoInherits&&!node._children.some(inherits)){
        const value=this.vars(node.inline[key],base),next=this.cloneStyle(base,{maxHeight:value});
        this.memo.set(node,{...cached,'':next});this.owners.set(next,node);this.importantProperties.set(next,this.importantProperties.get(base));
        if(this.tree.host.patchMaxHeight?.(node,base,next)){node.computed=next;return 'matrix';}
        this.memo.set(node,cached);
      }
    }
    // Independent leaf transform/opacity cannot change child inheritance or
    // pseudo content. Retain the resolved cascade instead of parsing every
    // rule and inherited custom property for every moving particle.
    if(['transform','opacity'].includes(key)&&key in node.inline&&this.revision===this.tree.styleRevision&&!this.inlineSelectorDependencies&&!node.childElementCount&&!['before','after'].some(p=>this.mayGeneratePseudo(node,p))&&this.tree.host.canUsePaintLayout?.()){
      const cached=this.memo.get(node),base=cached?.[''];
      if(base&&!this.importantProperties.get(base)?.has(key)){
        const raw=this.vars(node.inline[key],base),value=key==='opacity'?boundedOpacity(raw==='inherit'?(node.parentElement?this.of(node.parentElement).opacity:1):String(raw).startsWith('calc(')?this.px(raw,1):raw):raw;
        const next=this.cloneStyle(base,{[key]:value});
        this.memo.set(node,{...cached,'':next});this.owners.set(next,node);this.importantProperties.set(next,this.importantProperties.get(base));node.computed=next;node._paintStyleOnly=true;return 'visual';
      }
    }
    if(!String(key).startsWith('--')||!this.tree.host.canUsePaintLayout?.())return false;
    const entries=[];
    const collect=(n,svg=false)=>{
      if(n.nodeType!==1)return true;
      if(entries.length>72)return false;
      // A display:none branch has no geometry to update. Retain its root in
      // the comparison so variables which reveal it still request layout.
      if(n.layoutHidden&&!svg){const style=this.of(n);if(style.display!=='none')return false;entries.push({owner:n,node:n,style,pseudo:'',hidden:true});return true;}
      if(!n.computed&&!svg)return false;
      entries.push({owner:n,node:n,style:this.of(n),pseudo:''});
      for(const pseudo of ['before','after']){const p=n[pseudo==='before'?'generatedBefore':'generatedAfter']??n._paintPseudos?.[pseudo];if(p||this.mayGeneratePseudo(n,pseudo))entries.push({owner:n,node:p,style:this.of(n,pseudo),pseudo});}
      return n._children.every(c=>collect(c,svg||n.name==='svg'));
    };
    if(!collect(node))return false;
    this.clear(node);
    const paint=new Set(['opacity','transform','transformOrigin','filter','boxShadow','backgroundColor','backgroundImage','backgroundPosition','backgroundSize','backgroundRepeat','borderColor','borderTopColor','borderRightColor','borderBottomColor','borderLeftColor','outline','outlineWidth','outlineStyle','outlineColor','outlineOffset','pointerEvents','visibility','zIndex']);
    const updates=[];let matrix=false;
    for(const entry of entries){
      const next=this.of(entry.owner,entry.pseudo);
      if(entry.hidden&&next.display==='none')continue;
      if(this.changedKeys(entry.style,next).some(k=>!k.startsWith('--')&&!paint.has(k)&&!/^animation|^transition/.test(k)))return false;
      if(['transform','transformOrigin'].some(k=>entry.style[k]!==next[k]))matrix=true;
      if(entry.node)updates.push([entry.node,next]);
    }
    for(const [n,next]of updates)n.computed=next;
    return matrix?'matrix':'paint';
  }
  invalidateStructural(record) {
    const roots=new Set(),target=record.target;
    const matches=(node,key)=>node?.nodeType===1&&(key[0]==='.'?node.className.split(/\s+/).includes(key.slice(1)):key[0]==='#'?node.id===key.slice(1):node.name===key);
    const touches=(predicate,owner)=>{
      const anchors=predicate.anchors;if(!anchors)return true;
      if(record.attributeName==='class'&&anchors.some(k=>k[0]==='.'&&String(record.oldValue??'').split(/\s+/).includes(k.slice(1))))return true;
      if(record.attributeName==='id'&&anchors.includes('#'+record.oldValue))return true;
      const visit=n=>!!n&&(anchors.some(k=>matches(n,k))||(n._children??[]).some(visit));
      if(predicate.witnessOnly){
        if(record.type==='childList')return [...(record.addedNodes??[]),...(record.removedNodes??[])].some(visit);
        return anchors.some(k=>matches(target,k));
      }
      for(let n=target;n&&n!==owner;n=n.parentElement)if(anchors.some(k=>matches(n,k)))return true;
      return [target,...(record.addedNodes??[]),...(record.removedNodes??[])].some(visit);
    };
    for(let n=target;n;n=n.parentElement)for(const p of this.structuralRoots)if(p(n)&&touches(p,n))roots.add(p.family===false?n:(n.parentElement??n));
    for(const root of roots)this.clear(root);
    return roots.size>0;
  }
  invalidateMutation(record) {
    if(!record.target?.isConnected){if(record.target)this.clear(record.target);return true;}
    if(record.type==='childList'&&record.target) {
      // Sibling/nth/empty selectors are confined to this family. A :has subject
      // may restyle a wider family; invalidate that actual ancestor as well.
      this.clear(this.childStructureFamily?(record.target.parentElement??record.target):record.target);
      this.invalidateStructural(record);
      return true;
    }
    if(record.type!=='attributes')return false;
    const name=record.attributeName,node=record.target;
    // Inert changes hit/focus eligibility through the live tree. Without an
    // authored selector or generated-content dependency it has no style or
    // geometry effect, even when a modal locks a very large underlying tree.
    if(name==='inert'&&!this.opaqueAttributeSelectors&&!this.selectorAttributes.has(name)&&!this.contentAttributes.has(name))return 'visual';
    if(this.contentAttributes.has(name)){this.clear(node);return true;}
    if(name==='class'&&this.updateOwnZClass(node,record.oldValue))return 'visual';
    if(this.structuralPrefixAttributes.has(name))return false;
    let related=this.externalAttributeDependencies.has(name),family=this.siblingAttributeDependencies.has(name);
    if(name==='class') {
        const old=new Set(String(record.oldValue??'').split(/\s+/)),next=new Set(node.className.split(/\s+/));
        const changed=[...new Set([...old,...next])].filter(c=>old.has(c)!==next.has(c));
        // If a :has subject itself stops matching, the new tree cannot find
        // its former scope. Retain global invalidation for that case.
        if(this.structuralClassWildcard||changed.some(c=>this.structuralPrefixClasses.has(c)))return false;
        related ||=changed.some(c=>this.externalClassDependencies.has(c));
        family ||=changed.some(c=>this.siblingClassDependencies.has(c));
    }
    if(name==='id'){
      if([record.oldValue,node.id].some(id=>this.structuralPrefixIds.has(id)))return false;
      related ||=[record.oldValue,node.id].some(id=>this.externalIdDependencies.has(id));
      family ||=[record.oldValue,node.id].some(id=>this.siblingIdDependencies.has(id));
    }
    if(family){this.clear(node.parentElement??node);this.invalidateStructural(record);return true;}
    if(related&&this.invalidateStructural(record)){this.clear(node);return true;}
    const candidates=[];
    const collect=(n,svg=false)=>{
      if(n.nodeType!==1)return true;
      if(candidates.length>=64)return false;
      const cached=this.memo.get(n),style=cached?.['']??n.computed??(svg?this.of(n):null);
      if(n.layoutHidden&&!svg){if(this.of(n).display!=='none')return false;candidates.push({node:n,style:this.of(n),hidden:true});return true;}
      if(!style)return false;
      candidates.push({node:n,style,before:cached?.before,after:cached?.after});
      return n._children.every(c=>collect(c,svg||n.name==='svg'));
    };
    // Semantic attributes can participate in selectors, so compare their real
    // computed effect. Accessibility labels alone must not force page layout.
    const eligible=name==='class'||name==='id'||/^(?:aria-|data-)/.test(name)||['title','inert','tabindex'].includes(name);
    const visualCandidate=eligible&&(this.tree.layoutRevision===this.tree.revision||this.tree.host.canUsePaintLayout?.())&&collect(node);
    this.clear(node);
    if(visualCandidate) {
      const paintOnly=new Set(['opacity','transform','transformOrigin','filter','boxShadow','backgroundColor','backgroundImage','backgroundPosition','backgroundSize','backgroundRepeat','borderColor','borderTopColor','borderRightColor','borderBottomColor','borderLeftColor','outline','outlineWidth','outlineStyle','outlineColor','outlineOffset','pointerEvents','visibility','zIndex']);
      const content=s=>s?.content&&!['none','normal'].includes(s.content);
      const changesFlow=(a,b)=>this.changedKeys(a,b).some(key=>!key.startsWith('--')&&!paintOnly.has(key)&&!/^animation|^transition/.test(key));
      const updates=[];
      for(const item of candidates) {
        const next=this.of(item.node);
        if(item.hidden&&next.display==='none')continue;
        if(changesFlow(item.style,next))return true;
        for(const pseudo of ['before','after']){
          const prior=item[pseudo],existing=item.node[pseudo==='before'?'generatedBefore':'generatedAfter']??item.node._paintPseudos?.[pseudo];
          if(!content(prior)&&!existing&&!this.mayGeneratePseudo(item.node,pseudo))continue;
          const after=this.of(item.node,pseudo);
          if(!!content(prior)!==!!content(after)||(content(after)&&(!prior||changesFlow(prior,after))))return true;
          const p=item.node[pseudo==='before'?'generatedBefore':'generatedAfter']??item.node._paintPseudos?.[pseudo];
          if(p)updates.push({node:p,style:after});
        }
        updates.push({node:item.node,style:next});
      }
      for(const item of updates)item.node.computed=item.style;
      return 'visual';
    }
    return true;
  }
  updateOwnZClass(node,oldValue) {
    // A non-inherited stacking-only rule cannot change descendants' cascade
    // or flow. Prove that from parsed dependencies rather than walking and
    // recomputing an arbitrarily large subtree after a toolbar class change.
    if(this.opaqueClassImpact||this.inheritedZIndex||this.revision!==this.tree.styleRevision||this.contentAttributes.has('class'))return false;
    const cached=this.memo.get(node),base=cached?.[''];if(!base)return false;
    const old=new Set(String(oldValue??'').split(/\s+/)),now=new Set(node.className.split(/\s+/)),affected=new Set();
    for(const c of new Set([...old,...now]))if(old.has(c)!==now.has(c))for(const impact of this.classImpacts.get(c)??[])affected.add(impact);
    for(const impact of this.classAttributeImpacts)if(classTestsChange(impact,oldValue,node.getAttribute('class')))affected.add(impact);
    if([...affected].some(impact=>!impact.ownZ))return false;
    if(!affected.size)return true;
    const inherited=n=>n.nodeType===1&&((n.inline.zIndex&&!/^(?:auto|-?\d+)$/.test(n.inline.zIndex))||n._children.some(inherited));
    if(inherited(node))return false;
    this.memo.delete(node);const next=this.of(node);
    if(this.changedKeys(base,next,true).some(k=>k!=='zIndex')){this.memo.set(node,cached);return false;}
    this.memo.set(node,{...cached,'':next});node.computed=next;
    return true;
  }
  active(media) {
    if(!media.length)return true;
    const { width, height } = this.viewport;
    const cached=this.mediaMatches.get(media);
    if(cached?.width===width&&cached.height===height)return cached.value;
    const value=media.every((q) => {
      if (/prefers-reduced-motion/.test(q)) return /:\s*reduce\b/.test(q) === this.reducedMotion;
      const min = q.match(/min-width\s*:\s*([\d.]+)px/),
        max = q.match(/max-width\s*:\s*([\d.]+)px/);
      if ((min && width < +min[1]) || (max && width > +max[1])) return false;
      const minH = q.match(/min-height\s*:\s*([\d.]+)px/),
        maxH = q.match(/max-height\s*:\s*([\d.]+)px/);
      if ((minH && height < +minH[1]) || (maxH && height > +maxH[1]))
        return false;
      if (
        (/orientation\s*:\s*landscape/.test(q) && height > width) ||
        (/orientation\s*:\s*portrait/.test(q) && width > height)
      )
        return false;
      return true;
    });
    this.mediaMatches.set(media,{width,height,value});
    return value;
  }
  layoutOf(node,pseudo='') {
    const base=this.of(node,pseudo,true),size=pseudo?null:this.layoutMotion?.get(node);
    if(!size)return base;
    const out=this.cloneStyle(base,size);this.owners.set(out,node);return out;
  }
  selectorIdentity(node){
    const id=node.id,classes=node.className,version=this.rules.length,prior=node._styleSelectorIdentity;
    const attributes=JSON.stringify(Object.entries(node.attribs).filter(([k])=>this.simpleSelectors.attributes?.has(k)).sort(([a],[b])=>a.localeCompare(b)));
    if(prior?.owner===this&&prior.id===id&&prior.classes===classes&&prior.version===version&&prior.attributes===attributes)return prior;
    const keys=[...new Set(classes.split(/\s+/).filter(c=>c&&(this.simpleSelectors.classes.has(c)||this.index.has('.'+c))))].sort(),knownId=this.simpleSelectors.ids.has(id)||this.index.has('#'+id)?id:'';
    return node._styleSelectorIdentity={owner:this,id,classes,version,attributes,keys,knownId,key:JSON.stringify([node.name,knownId,keys,attributes])};
  }
  simpleFamily(node,candidates){
    const epoch=this.tree.selectorRevision+'|'+(this.tree.attributeRevision??0),{width,height}=this.viewport;
    if(this.familyRules!==this.rules.length||this.familyWidth!==width||this.familyHeight!==height||this.familyMotion!==this.reducedMotion){this.familyRules=this.rules.length;this.familyWidth=width;this.familyHeight=height;this.familyMotion=this.reducedMotion;this.familyChains=new WeakMap();this.familyChainKeys=new Map();this.familySequence=0;this.familyMatches=new Map();}
    // Canonical chain IDs are content identities, not node identities. A text
    // rerender or reparenting invalidates node-to-chain links, while identical
    // current chains can still reuse exact simple-selector cascade records.
    if(this.familyEpoch!==epoch){this.familyEpoch=epoch;this.familyChains=new WeakMap();}
    const chain=n=>{
      if(!n)return 0;let id=this.familyChains.get(n);if(id!==undefined)return id;
      const key=chain(n.parentElement)+'|'+this.selectorIdentity(n).key;id=this.familyChainKeys.get(key);
      if(id===undefined){id=++this.familySequence;if(this.familyChainKeys.size>=16384)this.familyChainKeys.clear();this.familyChainKeys.set(key,id);}this.familyChains.set(n,id);return id;
    };
    const key=chain(node.parentElement);let family=this.familyMatches.get(key);if(!family){family=new WeakMap();if(this.familyMatches.size>=2048)this.familyMatches.clear();this.familyMatches.set(key,family);}
    let cached=family.get(candidates);
    if(!cached){const rules=candidates.filter(r=>r.predicate.simple&&this.active(r.media)&&r.predicate(node)),normal={},important={};for(const r of rules){Object.assign(normal,r.normal);Object.assign(important,r.important);}cached={rules,set:new Set(rules),normal,important};family.set(candidates,cached);}
    return cached;
  }
  of(node, pseudo = "", layoutOnly = false) {
    if (node._pseudoOwner) return this.of(node._pseudoOwner, node._pseudoName);
    if (this.revision !== this.tree.styleRevision) {
      this.viewport=this.size();
      this.memo = new WeakMap();
      this.revision = this.tree.styleRevision;
    }
    const cached = this.memo.get(node);
    if (cached?.[pseudo]) return cached[pseudo];
    if(layoutOnly&&!pseudo&&cached?.layoutHidden)return cached.layoutHidden;
    const parent = pseudo
      ? this.of(node)
      : node.parentElement
        ? this.of(node.parentElement)
        : null;
    const base = {
      display: node._anonymousOwner
        ? "block"
        : pseudo
          ? "inline"
          : blocks.has(node.name)
            ? "block"
            : "inline",
      position: "static",
      boxSizing: "content-box",
      fontFamily: "sans-serif",
      fontSize: "16px",
      fontWeight: "400",
      fontStyle: "normal",
      lineHeight: "normal",
      color: "#000",
      textAlign: "left",
      whiteSpace: "normal",
      textSpacingTrim: "normal",
      visibility: "visible",
      opacity: "1",
      backgroundColor: "transparent",
      backgroundImage: "none",
      borderRadius: "0",
      flexDirection: "row",
      alignItems: "stretch",
      justifyContent: "normal",
      flexWrap: "nowrap",
      flexBasis: "auto",
      flexGrow: "0",
      flexShrink: "1",
    };
    if (parent) {
      for (const key of inherited) if (parent[key]) base[key] = key==='fontFamily'?(this.sourceFontFamilies.get(parent)??parent[key]):parent[key];
      let scope=this.variableScopes.get(parent);
      if(!scope){scope=Object.create(null);for(const[k,v]of Object.entries(parent))if(k.startsWith('--'))scope[k]=v;this.variableScopes.set(parent,scope);}
      Object.setPrototypeOf(base,scope);
    }
    if (
      !pseudo &&
      ["input", "select", "textarea", "button"].includes(node.name)
    )
      Object.assign(base, {
        fontFamily: node.name === "textarea" ? "monospace" : "Arial,sans-serif",
        fontSize: "13.3333px",
        fontWeight: "400",
        fontStyle: "normal",
        lineHeight: "normal",
        letterSpacing:"normal",wordSpacing:"normal",textTransform:"none",textIndent:"0px",
      });
    if (!pseudo && /^h[1-6]$/.test(node.name)) { base.fontWeight = "700"; base.fontSize = [2,1.5,1.17,1,.83,.67][Number(node.name[1])-1]+"em"; }
    if(!pseudo&&(node.name==='button'||node.name==='select'||node.name==='input'&&['button','submit','reset','checkbox','radio'].includes(node.type)))base.boxSizing='border-box';
    if (!pseudo && node.name === "svg") {base.overflowX="hidden";base.overflowY="hidden";}
    if (!pseudo && (node.name === "b" || node.name === "strong")) {
      const weight = Number(parent?.fontWeight) || (parent?.fontWeight === "bold" ? 700 : 400);
      base.fontWeight = String(weight < 350 ? 400 : weight < 550 ? 700 : 900);
    }
    if (!pseudo && (node.name === "i" || node.name === "em")) base.fontStyle = "italic";
    if (!pseudo && node.name === "small")
      base.fontSize = +((this.px(parent?.fontSize ?? "16px", 16) * (5/6)).toFixed(4)) + "px";
    if (!pseudo && node.name === "dialog") {
      Object.assign(base, {
        position: "fixed",
        left: "0",
        top: "0",
        maxWidth: "calc(100% - 2em - 6px)",
        marginTop:"auto",marginRight:"auto",marginBottom:"auto",marginLeft:"auto",
        maxHeight: "90vh",
        width: "600px",
        padding: "16px",
        backgroundColor: "white",
        borderWidth: "2px",
        display: node.open ? "block" : "none",
      });
    }
    if(!pseudo&&node.name==='dl')Object.assign(base,{marginTop:'1em',marginBottom:'1em'});
    if(!pseudo&&node.name==='dd')base.marginLeft='40px';
    if (pseudo === "placeholder") base.color = "#757575";
    if (!pseudo && node.name === "button") {
      base.textAlign = "center";
      base.display = "inline-block";
    }
    if(!pseudo&&node.name==='input'&&['checkbox','radio'].includes(node.type))base.display='inline-block';
    if(!pseudo&&node.name==='select')base.whiteSpace=node.hasAttribute('multiple')||Number(node.attribs.size)>1?'nowrap':'pre';
    if (
      ["script", "style", "link", "meta", "title", "head", "noscript"].includes(
        node.name,
      )
    )
      base.display = "none";
    if (
      (node.name === "dialog" && !node.open) ||
      node.hidden ||
      (node.name === "input" && node.attribs.type === "hidden")
    )
      base.display = "none";
    const identity=this.selectorIdentity(node),signature=this.rules.length+'|'+pseudo+'|'+identity.key;
    let candidates=this.candidateLists.get(signature);
    if(!candidates){
      candidates=[...new Set([...(this.index.get('*')??[]),...(this.index.get(node.name)??[]),...(this.index.get('#'+identity.knownId)??[]),...identity.keys.flatMap(c=>this.index.get('.'+c)??[])])].filter(r=>r.pseudo===pseudo).sort((a,b)=>a.specificity-b.specificity||a.order-b.order);
      if(this.candidateLists.size>=2048)this.candidateLists.clear();this.candidateLists.set(signature,candidates);
    }
    // Exact simple selectors depend only on this identity and its ancestor
    // tag/id/class chain. Attribute/state/sibling/:has rules remain per-node.
    const shared=node._anonymousOwner?null:this.simpleFamily(node,candidates);
    const complex=shared?candidates.filter(r=>!r.predicate.simple&&this.active(r.media)&&r.predicate(node)):[];
    const rules=shared?(complex.length?candidates.filter(r=>shared.set.has(r)||complex.includes(r)):shared.rules):[];
    if(shared&&!complex.length)Object.assign(base,shared.normal);else for(const r of rules)Object.assign(base,r.normal);
    if (!pseudo) Object.assign(base, fields(node.inline));
    if(shared&&!complex.length)Object.assign(base,shared.important);else for(const r of rules)Object.assign(base,r.important);
    // Layout needs no font, border or variable resolution for an authored
    // constant display:none box. Keep this separate from the public computed
    // style: querying it still resolves the complete real cascade on demand.
    if(layoutOnly&&!pseudo&&base.display==='none'){
      const hidden={display:'none'};this.memo.set(node,{...cached,layoutHidden:hidden});return hidden;
    }
    for (const k of Object.keys(base))if(!k.startsWith('--')){
      const v=base[k];if(typeof v==='string')base[k]=this.vars(v,base);
      else if(v&&typeof v.outlineShorthand==='string')base[k]=outlineParts(this.vars(v.outlineShorthand,base))[v.outlinePart];
    }
    if (String(base.opacity).startsWith("calc("))
      base.opacity = String(this.px(base.opacity, 1));
    base.opacity=boundedOpacity(base.opacity==='inherit'?parent?.opacity:base.opacity);
    if (/url\(|gradient\(/.test(base.backgroundColor)) {
      Object.assign(base, fields({ background: base.backgroundColor }));
    }
    for (const key of inherited)
      if (base[key] === "inherit") base[key] = key==='fontFamily'?(this.sourceFontFamilies.get(parent)??parent?.[key]):parent?.[key];
    const font = this.px(
      base.fontSize,
      this.px(parent?.fontSize ?? 16, 16),
      this.px(parent?.fontSize ?? 16, 16),
    );
    base.fontSize = font + "px";
    if(base.outlineStyle!==undefined||base.outlineWidth!==undefined||base.outlineColor!==undefined||base.outlineOffset!==undefined){
      for(const part of ['Width','Style','Color','Offset']){
        const key='outline'+part,value=base[key],fallback={Width:'medium',Style:'none',Color:'currentColor',Offset:'0px'}[part];
        if(value==='inherit')base[key]=parent?.[key]??fallback;
        else if(value===undefined||['initial','unset','revert','revert-layer'].includes(value))base[key]=fallback;
      }
      const outlineWidth={thin:1,medium:3,thick:5}[base.outlineWidth]??this.px(base.outlineWidth,0,font);
      base.outlineWidth=(!['none','hidden'].includes(base.outlineStyle)&&Number.isFinite(outlineWidth)&&outlineWidth>0?Math.max(1,Math.floor(outlineWidth+1e-7)):0)+'px';
    }
    if(!pseudo&&node.name==='select'&&!node.hasAttribute('multiple')&&!(Number(node.attribs.size)>1)&&base.appearance!=='none')base.lineHeight='normal';
    for(const side of ['Top','Right','Bottom','Left']){
      const key='border'+side+'Width',declared=base[key];if(declared===undefined)continue;
      const value=this.px(declared,0,font);
      // Device pixel ratio changes raster density, not CSS layout zoom. The
      // reference engine snaps these used border widths on the CSS pixel grid.
      if(Number.isFinite(value)&&value>=0)base[key]=(value?Math.max(1,Math.floor(value+1e-7)):0)+'px';
    }
    if(!pseudo&&['left','right'].includes(base.float)&&!['absolute','fixed'].includes(base.position)){if(['inline','inline-block'].includes(base.display))base.display='block';else if(base.display==='inline-flex')base.display='flex';else if(base.display==='inline-grid')base.display='grid';}
    if(!pseudo&&parent&&['flex','inline-flex','grid','inline-grid'].includes(parent.display)&&!['absolute','fixed'].includes(base.position)){
      if(['inline','inline-block'].includes(base.display))base.display='block';
      else if(base.display==='inline-flex')base.display='flex';
      else if(base.display==='inline-grid')base.display='grid';
    }
    const sourceFamily=base.fontFamily,referenceFont=`${base.fontStyle ?? 'normal'} ${base.fontWeight ?? 400} ${font}px ${sourceFamily}`;
    if(Object.keys(this.fontAliases??{}).length)base.fontFamily=aliasFontFamilies(base.fontFamily,this.fontAliases);
    base.font = `${base.fontStyle ?? "normal"} ${base.fontWeight ?? 400} ${font}px ${base.fontFamily}`;
    const result=this.wrapStyle(base);
    this.referenceFonts.set(result,referenceFont);this.sourceFontFamilies.set(result,sourceFamily);
    const store = cached ?? {};
    store[pseudo] = result;
    this.memo.set(node, store);
    this.owners.set(result, node);
    this.importantProperties.set(result,new Set(rules.flatMap(r=>Object.keys(r.important))));
    return result;
  }
  customKeys(scope){
    if(!scope)return [];let keys=this.scopeKeys.get(scope);if(!keys){keys=[];for(const k in scope)keys.push(k);this.scopeKeys.set(scope,keys);}return keys;
  }
  computedKeys(style){return Object.keys(this.styleRecords.get(style)??style).filter(k=>!k.startsWith('--'));}
  changedKeys(a,b,custom=false){
    const keys=new Set([...this.computedKeys(a),...this.computedKeys(b)]);
    if(custom){const x=this.variableScopes.get(a),y=this.variableScopes.get(b);if(x!==y)for(const k of [...this.customKeys(x),...this.customKeys(y)])keys.add(k);}
    return [...keys].filter(k=>a[k]!==b[k]);
  }
  wrapStyle(base){
    const prototype=Object.getPrototypeOf(base),parent=!prototype||prototype===Object.prototype?this.emptyScope:prototype;
    const own=Object.keys(base).filter(k=>k.startsWith('--')).sort().map(k=>[k,base[k]]);
    let scope=parent;
    if(own.length){
      let cache=this.scopeCache.get(parent);if(!cache){cache=new Map();this.scopeCache.set(parent,cache);}
      const key=JSON.stringify(own);scope=cache.get(key);
      if(!scope){scope=Object.create(parent);for(const[k,v]of own)scope[k]=v;if(cache.size>=128)cache.clear();cache.set(key,scope);}
    }
    const result=new Proxy(base,{
      get:(obj,key)=>key==='getPropertyValue'?k=>obj[camel(k)]??'':obj[key]??'',
      ownKeys:obj=>{const keys=Reflect.ownKeys(obj),seen=new Set(keys);for(const k of this.customKeys(scope))if(!seen.has(k))keys.push(k);return keys;},
      getOwnPropertyDescriptor:(obj,key)=>Reflect.getOwnPropertyDescriptor(obj,key)??(typeof key==='string'&&key.startsWith('--')&&key in scope?{value:scope[key],writable:true,enumerable:true,configurable:true}:undefined),
    });
    this.variableScopes.set(result,scope);this.styleRecords.set(result,base);return result;
  }
  cloneStyle(style,patch={}){
    const raw=this.styleRecords.get(style)??style;
    const clone=Object.assign(Object.create(Object.getPrototypeOf(raw)),raw,patch);
    const result=this.wrapStyle(clone);this.referenceFonts.set(result,this.referenceFonts.get(style));this.sourceFontFamilies.set(result,this.sourceFontFamilies.get(style));return result;
  }
  vars(value, style) {
    if(!value.includes('var(')&&!value.includes('env('))return value;
    value = value.replace(/env\([^)]*\)/g, "0px");
    for (let n = 0; n < 12 && value.includes("var("); n++)
      value = value.replace(
        /var\((--[\w-]+)(?:,\s*([^()]*))?\)/g,
        (_, name, fallback) => style[name] ?? fallback ?? "0",
      );
    return value;
  }
  px(value, available = 0, font = 16) {
    if (typeof value === "number") return value;
    if (
      !value ||
      ["auto", "none", "normal", "initial", "inherit", "unset"].includes(value)
    )
      return NaN;
    const text = String(value).trim();
    const {width,height}=this.viewport;
    if(this.lengthWidth!==width||this.lengthHeight!==height){this.lengthWidth=width;this.lengthHeight=height;this.lengthCache.clear();}
    if(typeof available!=='number'||typeof font!=='number'||Object.is(available,-0)||Object.is(font,-0))return this.resolveLength(text,available,font);
    const key=text+'|'+available+'|'+font;
    if(this.lengthCache.has(key))return this.lengthCache.get(key);
    const result=this.resolveLength(text,available,font);
    if(this.lengthCache.size>=8192)this.lengthCache.clear();
    this.lengthCache.set(key,result);return result;
  }
  resolveLength(text,available,font) {
    const unit = (n, u) =>
      u === "%"
        ? (n * available) / 100
        : u === "em"
          ? n * font
          : u === "rem"
            ? n * 16
            : u === "vw"
              ? (n * this.viewport.width) / 100
              : u === "vh" || u === "dvh"
                ? (n * this.viewport.height) / 100
                : u==='vmin' ? n*Math.min(this.viewport.width,this.viewport.height)/100
                  : u==='vmax' ? n*Math.max(this.viewport.width,this.viewport.height)/100 : n;
    const simple = text.match(/^(-?[\d.]+)(px|%|em|rem|vmin|vmax|vw|vh|dvh)?$/);
    if (simple) return unit(+simple[1], simple[2]);
    const safe = text.replace(
      /([\d.]+)(px|%|rem|em|vmin|vmax|dvh|vw|vh)(?![a-z])/g,
      (_, n, u) => String(unit(+n, u)),
    );
    const tokens = safe.match(/\d*\.?\d+|[a-z]+|[()+*/,-]/g) ?? [];
    let at = 0;
    const atom = () => {
      const token = tokens[at++];
      if (token === "-") return -atom();
      if (token === "+") return atom();
      if (token === "(") {
        const v = expr();
        if (tokens[at++] !== ")") throw Error(")");
        return v;
      }
      if (/^[\d.]/.test(token ?? "")) return +token;
      if (
        !["calc", "min", "max", "clamp"].includes(token) ||
        tokens[at++] !== "("
      )
        throw Error("CSS number");
      const values = [expr()];
      while (tokens[at] === ",") {
        at++;
        values.push(expr());
      }
      if (tokens[at++] !== ")") throw Error(")");
      return token === "min"
        ? Math.min(...values)
        : token === "max"
          ? Math.max(...values)
          : token === "clamp"
            ? Math.max(values[0], Math.min(values[1], values[2]))
            : values[0];
    };
    const term = () => {
      let v = atom();
      while (tokens[at] === "*" || tokens[at] === "/") {
        const op = tokens[at++],
          rhs = atom();
        v = op === "*" ? v * rhs : v / rhs;
      }
      return v;
    };
    const expr = () => {
      let v = term();
      while (tokens[at] === "+" || tokens[at] === "-") {
        const op = tokens[at++],
          rhs = term();
        v = op === "+" ? v + rhs : v - rhs;
      }
      return v;
    };
    try {
      const result = expr();
      return at === tokens.length ? result : NaN;
    } catch {
      return NaN;
    }
  }
}
