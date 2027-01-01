// Static analysis only. The source page and its top-level boot code never run.
import {parse as parseHTML} from 'parse5';
import {parse} from 'acorn';
import {analyze} from 'eslint-scope';

function programText(source,script){
  if(script===undefined)return source;
  if(!Number.isInteger(script)||script<1)throw Error('script must select an inline script starting at 1');
  const blocks=[];
  function visit(n) {
    if(n.tagName==='script'&&!n.attrs.some(a=>a.name==='src')) {
      const type=n.attrs.find(a=>a.name==='type')?.value?.trim().toLowerCase();
      if(!type||/^(module|(application|text)\/(java|ecma)script)$/.test(type))blocks.push(n);
    }
    for(const child of n.childNodes??[])visit(child);
  }
  visit(parseHTML(source,{sourceCodeLocationInfo:true}));
  const loc=blocks[script-1]?.sourceCodeLocation;
  if(!loc?.startTag||!loc.endTag)throw Error('Missing inline JS block '+script+' of '+blocks.length);
  return source.slice(loc.startTag.endOffset,loc.endTag.startOffset);
}

export function extractSymbols(source,{script,symbols}){
  if(!Array.isArray(symbols)||!symbols.length||symbols.some(n=>typeof n!=='string'||!n)||new Set(symbols).size!==symbols.length)
    throw Error('Expected distinct top-level symbols');
  const code=programText(source,script);
  const ast=parse(code,{ecmaVersion:'latest',sourceType:'module',ranges:true});
  const scope=analyze(ast,{ecmaVersion:2022,sourceType:'module',optimistic:true,ignoreEval:true}).scopes.find(s=>s.type==='module');
  const body=ast.body;
  function owner(node){
    let lo=0,hi=body.length;
    while(lo<hi){const i=(lo+hi)>>1;if(body[i].end<=node.start)lo=i+1;else hi=i;}
    const item=body[lo];
    if(!item||item.start>node.start||item.end<node.end)throw Error('Invalid top-level span');
    return item;
  }
  const dependencies=new Map(),declared=new Map(),externalWrites=new Map();
  for(const variable of scope.variables){
    const targets=new Set(variable.defs.map(d=>owner(d.name)));
    if(!targets.size)continue;
    declared.set(variable.name,targets);
    for(const ref of variable.references) {
      const stmt=owner(ref.identifier);
      if(!dependencies.has(stmt))dependencies.set(stmt,new Set());
      for(const target of targets)dependencies.get(stmt).add(target);
      if(ref.isWrite()&&!ref.init&&ref.from===scope&&!targets.has(stmt))externalWrites.set(variable.name,stmt);
    }
  }
  const selected=new Set();
  for(const name of symbols) {
    const statements=declared.get(name);
    if(!statements)throw Error('No top-level declaration for '+name);
    for(const stmt of statements)selected.add(stmt);
  }
  for(const stmt of selected)for(const other of dependencies.get(stmt)??[])selected.add(other);
  for(const [name,stmt] of externalWrites)
    if(!selected.has(stmt)&&[...declared.get(name)].some(d=>selected.has(d)))throw Error('Top-level write needs explicit extraction: '+name);
  const globals=[...new Set(scope.through.filter(ref=>selected.has(owner(ref.identifier))).map(ref=>ref.identifier.name))].sort();
  const browser=globals.filter(n=>['window','document','getComputedStyle','navigator','Image','Audio','indexedDB','localStorage','sessionStorage','location','fetch','requestAnimationFrame','XMLHttpRequest'].includes(n));
  if(browser.length)throw Error('Separate browser dependencies from original logic: '+browser.join(', '));
  const ordered=body.filter(node=>selected.has(node));
  const parts=ordered.map(node=>{
    const stmt=node.type==='ExportNamedDeclaration'||node.type==='ExportDefaultDeclaration'?node.declaration:node;
    if(!stmt||!['ImportDeclaration','VariableDeclaration','FunctionDeclaration','ClassDeclaration'].includes(stmt.type))
      throw Error('Unsupported initializer. Use explicit source ranges.');
    return code.slice(stmt.start,stmt.end);
  });
  const names=[...declared.keys()].filter(n=>[...declared.get(n)].some(d=>selected.has(d)));
  return {code:parts.join('\n;\n')+'\nexport {'+symbols.join(',')+'};',names,globals};
}
