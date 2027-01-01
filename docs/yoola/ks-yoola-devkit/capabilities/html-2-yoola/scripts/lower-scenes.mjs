import fs from 'node:fs/promises';
import path from 'node:path';
import {parse} from 'acorn';

// Scene templates use native scene delimiters, not HTML delimiters. The bundled
// tokenizer consumes these records directly; no browser markup is reconstructed.
export const sceneText = value => String(value).replace(/</g,'⟨').replace(/>/g,'⟩');
export function lowerScenes(code,{templates=false,diagnostics=false}={}){
 const ast=parse(code,{ecmaVersion:'latest',sourceType:'module'}),edits=new Map();
 const put=(n,text)=>edits.set(n.start,{end:n.end,text});
 const children=n=>Object.entries(n).filter(([k])=>!['start','end','range'].includes(k)).flatMap(([,v])=>Array.isArray(v)?v.filter(x=>x?.type):v?.type?[v]:[]);
 const parts=n=>n.type==='BinaryExpression'&&n.operator==='+'?[...parts(n.left),...parts(n.right)]:[n];
 function walk(n,inTemplate=false){
  let marked=inTemplate;
  if(templates && n.type==='BinaryExpression' && n.operator==='+')marked ||= parts(n).some(p=>p.type==='Literal'&&typeof p.value==='string'&&/<\/?[a-z!]/i.test(p.value));
  if(templates && n.type==='TemplateLiteral')marked ||= n.quasis.some(p=>/<\/?[a-z!]/i.test(p.value.raw));
  if(n.type==='Literal'&&typeof n.value==='string'){
   let value=n.value;
   if(templates && (marked || /<\/?[a-z!]/i.test(value)))value=sceneText(value);
   // SVG namespace identifiers are metadata, never resource addresses.
   value=value.replace(/https?:\/\/www\.w3\.org\/2000\/svg/g,'svg');
   if(diagnostics)value=value.replace(/https?:\/\/[^\s"'<>`]+/g,'[see upstream documentation]');
   if(value!==n.value)put(n,JSON.stringify(value));
  }else if(n.type==='TemplateElement'){
   let raw=templates&&marked?sceneText(n.value.raw):n.value.raw;
   if(diagnostics)raw=raw.replace(/https?:\/\/[^\s"'<>`]+/g,'[see upstream documentation]');
   if(raw!==n.value.raw)put(n,raw);
  }
  for(const c of children(n))walk(c,marked && ((n.type==='BinaryExpression'&&n.operator==='+')||n.type==='TemplateLiteral'));
 }
 walk(ast);
 for(const [start,{end,text}]of [...edits].sort((a,b)=>b[0]-a[0]))code=code.slice(0,start)+text+code.slice(end);
 return code;
}
export async function lowerRuntime(dir){
 const entry=path.join(dir,'entry.js');await fs.appendFile(entry,"\nexport {unpack as decodeAssetMap} from './packed-data.js';\n");
 for(const name of ['source.generated.js']){
  const file=path.join(dir,name);await fs.writeFile(file,lowerScenes(await fs.readFile(file,'utf8'),{templates:true}));
 }
 const tree=path.join(dir,'tree.js');let code=await fs.readFile(tree,'utf8');
 code=code.replace(': "<" +',': "⟨" +').replace('        ">" +','        "⟩" +').replace('        "</" +','        "⟨/" +').replace('        ">";','        "⟩";');
 await fs.writeFile(tree,code);
 const file=path.join(dir,'data.generated.js');let data=await fs.readFile(file,'utf8');
 // Only the static scene export is lowered; selector/style syntax stays intact.
 data=data.replace(/(export const html\s*=\s*)("(?:\\.|[^"\\])*")/,(_,prefix,json)=>prefix+JSON.stringify(sceneText(JSON.parse(json))));
 await fs.writeFile(file,data);
}
export const sceneTokenizerPlugin={name:'scene-record-tokenizer',setup(build){
 // css-select normally pulls all of domutils into its default adapter.
 // The scene tree supplies its own adapter. Keep only read operations as fallback.
 build.onResolve({filter:/^domutils$/},args=>{
  if(/css-select[\\/]dist[\\/]index\.js$/.test(args.importer))
   return {path:'selector-reads',namespace:'scene-reads'};
 });
 build.onLoad({filter:/.*/,namespace:'scene-reads'},()=>({
  contents:'export {getName,getAttributeValue,getChildren,getParent,getSiblings,getText,hasAttrib,prevElementSibling,removeSubsets} from "domutils";',
  resolveDir:build.initialOptions.nodePaths[0],loader:'js'
 }));
 // Use the pinned PostCSS grammar with append-only rule records. No editor,
 // mutable container API, plugin processor or stringifier is needed at runtime.
 const record={'./at-rule':'atrule','./comment':'comment','./declaration':'decl','./root':'root','./rule':'rule'};
 build.onResolve({filter:/^\.\//},args=>{
  if(/postcss[\\/]lib[\\/]parser\.js$/.test(args.importer)&&Object.hasOwn(record,args.path))
   return {path:record[args.path],namespace:'scene-rule'};
 });
 build.onLoad({filter:/.*/,namespace:'scene-rule'},({path:type})=>({
  contents:'module.exports=class {constructor(){this.type='+JSON.stringify(type)+';this.raws={};'+
    (type==='root'||type==='rule'?'this.nodes=[];':'')+'}push(child){child.parent=this;this.nodes.push(child)}}',loader:'js'
 }));
 build.onLoad({filter:/htmlparser2[\\/]dist[\\/]Tokenizer\.js$/},async({path:file})=>({contents:(await fs.readFile(file,'utf8')).replace('["Lt"] = 60','["Lt"] = 10216').replace('["Gt"] = 62','["Gt"] = 10217').replace(/0x3c\b/g,'0x27e8').replace(/0x3e\b/g,'0x27e9').replace(/new Uint8Array/g,'new Uint16Array'),loader:'js'}));
}};
