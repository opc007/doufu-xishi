// Raw rules match the embedded SDK's template checks, even for engine projects.
// Extra checks cover alternate syntax and actual free browser globals.
import {parse} from 'acorn';
import {analyze} from 'eslint-scope';

const checks=[
 ['NETWORK',/\bfetch\s*\(|\b(?:XMLHttpRequest|WebSocket|EventSource|axios)\b|\bsendBeacon\s*\(/],
 ['EXTERNAL_ADDRESS',/https?:\/\/|wss?:\/\/|ftp:\/\//i],
 ['DOM_CSS_HTML',/\bdocument\s*(?:\?\.|\.)\s*(?:createElement|querySelectorAll|querySelector)\s*(?:\?\.)?\s*\(/],
 ...['innerHTML','outerHTML','insertAdjacentHTML','appendChild','removeChild','classList'].map(k=>['DOM_CSS_HTML',new RegExp('\\b'+k+'\\b')]),
 ...['display','width','height','background'].map(k=>['DOM_CSS_HTML',new RegExp('\\bstyle\\s*(?:\\?\\.|\\.)\\s*'+k+'\\b')]),
 ['BROWSER_MARKUP',/<(?:div|button|span|style)\b/i],
];
function issue(source,rule,offset,token){
 const lines=source.slice(0,offset).split(/\r\n?|\n|\u2028|\u2029/);
 return {rule,line:lines.length,column:lines.at(-1).length+1,token:token.slice(0,64),
   sample:source.slice(Math.max(0,offset-32),offset+Math.min(64,token.length)+44).replace(/\s+/g,' ').trim()};
}
export function checkUploadSource(source){
 const issues=[];
 for(const [rule,re] of checks){
  const m=re.exec(source);
  if(m)issues.push(issue(source,rule,m.index,m[0]));
 }
 return issues;
}
const web=new Set(['document','getComputedStyle','DOMParser','HTMLElement','CSSStyleSheet','HTMLCanvasElement','XMLSerializer','DOMImplementation','customElements']);
const roots=new Set(['window','globalThis','GameGlobal','self']);
const blockedKeys=new Set(['innerHTML','outerHTML','insertAdjacentHTML','appendChild','removeChild','classList']);
function staticString(n,depth=0){
 if(!n||depth>24)return;
 if(n.type==='Literal'&&typeof n.value==='string')return n.value;
 if(n.type==='TemplateLiteral'&&!n.expressions.length)return n.quasis[0].value.cooked;
 if(n.type==='BinaryExpression'&&n.operator==='+'){
  const a=staticString(n.left,depth+1),b=staticString(n.right,depth+1);
  if(typeof a==='string'&&typeof b==='string')return a+b;
 }
}
function key(n){
 if(!n?.computed)return n?.property?.name;
 return staticString(n.property);
}
export function checkNativeScript(source,file){
 const issues=checkUploadSource(source),seen=new Set(issues.map(e=>e.token));
 const flag=(node,name,rule='DOM_CSS_HTML')=>{
  if(seen.has(name))return;
  seen.add(name);issues.push(issue(source,rule,node.start,name));
 };
 // Parse as code, never execute scripts contained in an archive.
 try{
  const sourceType=/\.mjs$/i.test(file)?'module':'script';
  const ast=parse(source,{ecmaVersion:'latest',ranges:true,sourceType});
  const scope=analyze(ast,{ecmaVersion:2022,sourceType,optimistic:true,ignoreEval:true});
  const free=new Set(scope.globalScope.through.map(r=>r.identifier));
  for(const id of free)if(web.has(id.name))flag(id,id.name,'BROWSER_GLOBAL');
  function visit(n){
   if(!n||typeof n!=='object')return;
   const pattern=n.type==='VariableDeclarator'?n.id:n.type==='AssignmentExpression'?n.left:null;
   if(pattern?.type==='ObjectPattern'){
    const src=n.init??n.right;
    for(const p of pattern.properties)if(p.type==='Property'){
     const k=p.computed?staticString(p.key):p.key.name??p.key.value;
     if(free.has(src)&&roots.has(src.name)&&web.has(k))flag(p.key,k,'BROWSER_GLOBAL');
     if(blockedKeys.has(k))flag(p.key,k);
    }
   }
   if(n.type==='MemberExpression'){
    const k=key(n),o=n.object;
    if(blockedKeys.has(k))flag(n.property,k);
    if(free.has(o)&&roots.has(o.name)&&web.has(k))flag(n.property,k,'BROWSER_GLOBAL');
    if((o.type==='MemberExpression'&&key(o)==='style'||o.type==='Identifier'&&o.name==='style')&&
       ['width','height','display','background'].includes(k))flag(n,'style.'+k);
    if((o.type==='MemberExpression'&&key(o)==='document'||o.type==='Identifier'&&o.name==='document')&&
       ['createElement','querySelector','querySelectorAll'].includes(k))flag(n,'document.'+k);
   }
   for(const k in n){if(k==='range')continue;const child=n[k];if(Array.isArray(child))child.forEach(visit);else if(child?.type)visit(child)}
  }
  visit(ast);
 }catch(e){issues.push(issue(source,'SCRIPT_PARSE',e.pos??0,'invalid script'))}
 return issues.map(i=>({file,...i}));
}

