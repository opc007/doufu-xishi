// Convert source operations on proven scene references. Do not rewrite key names in
// arbitrary game data or literals. Unresolved uses are caught by the package gate.
const ops=new Map(Object.entries({
  innerHTML:'markup',outerHTML:'serialized',insertAdjacentHTML:'insertMarkup',
  classList:'tags',appendChild:'attachNode',removeChild:'detachNode',
  querySelector:'find',querySelectorAll:'findAll',getElementById:'byId',
  createElement:'createNode',createElementNS:'createNodeNS',createTextNode:'createText',
}));
const lookup=new Set(['getElementById','querySelector','createElement','createElementNS','createTextNode','cloneNode','closest','appendChild','removeChild','insertBefore']);
const related=new Set(['documentElement','body','head','firstChild','lastChild','firstElementChild','lastElementChild','nextElementSibling','previousElementSibling','parentNode','parentElement','ownerDocument','activeElement','currentScript']);
const hostGlobal=new Set(['window','globalThis','self']);
const key=n=>n?.computed ? n.property?.value ?? (n.property?.type==='TemplateLiteral'&&!n.property.expressions.length?n.property.quasis[0].value.cooked:null) : n?.property?.name;
export function sceneAccess(scopes, edits){
 const free=new Set(scopes.globalScope.through.map(r=>r.identifier)), refs=new Map(),initial=new Map(),params=new Map();
 for(const scope of scopes.scopes)for(const binding of scope.variables){
  for(const r of binding.references)refs.set(r.identifier,binding);
  for(const id of binding.identifiers)refs.set(id,binding);
  const writes=binding.references.filter(r=>r.isWrite()&&r.writeExpr);
  if(writes.length===1&&writes[0].writeExpr)initial.set(binding,writes[0].writeExpr);
 }
 const active=new Set(),eventFunctions=new Set();
 let parents=[];
 function callback(f,type){
  const id=f?.params?.[0];
  if(id?.type==='Identifier'&&refs.has(id))params.set(refs.get(id),type);
  if(type==='event'&&f?.type==='FunctionExpression')eventFunctions.add(f);
 }
 // A single-return lookup helper is safe to follow without executing user code.
 function returned(f){
  if(!f||f.async||f.generator)return;
  if(f.type==='ArrowFunctionExpression'&&f.expression)return f.body;
  const stmts=f.body?.body;
  if(stmts?.length===1&&stmts[0].type==='ReturnStatement')return stmts[0].argument;
 }
 function kind(n){
  if(!n||active.has(n))return;
  active.add(n);
  try{
   if(n.type==='ThisExpression'){
    const owner=parents.findLast(x=>x.type==='FunctionExpression'||x.type==='FunctionDeclaration');
    if(eventFunctions.has(owner))return 'node';
   }
   if(n.type==='Identifier'){
    if(free.has(n))return n.name==='document'?'tree':hostGlobal.has(n.name)?'host':undefined;
    const binding=refs.get(n);
    return params.get(binding)??kind(initial.get(binding));
   }
   if(n.type==='ChainExpression')return kind(n.expression);
   if(n.type==='ConditionalExpression'){
    const a=kind(n.consequent);return a&&a===kind(n.alternate)?a:undefined;
   }
   if(n.type==='MemberExpression'){
    const k=key(n),base=kind(n.object);
    if(base==='event'&&(k==='currentTarget'||k==='target'))return 'node';
    if(base==='host'&&k==='document')return 'tree';
    if(base==='list'&&n.computed&&(k==null||/^\d+$/.test(k)))return 'node';
    if(base==='node'||base==='tree'){
     if(related.has(k))return k==='ownerDocument'?'tree':'node';
     if(k==='children'||k==='childNodes'||k==='options')return 'list';
    }
   }
   if(n.type==='CallExpression'&&n.callee.type==='Identifier'){
    const b=refs.get(n.callee);
    const def=b?.defs?.length===1&&b.defs[0].type==='FunctionName'&&!b.references.some(r=>r.isWrite())?b.defs[0].node:initial.get(b);
    return kind(returned(def));
   }
   if(n.type==='CallExpression'&&n.callee.type==='MemberExpression'){
    const base=kind(n.callee.object),k=key(n.callee);
    if(base==='node'||base==='tree'){
     if(lookup.has(k))return 'node';
     if(k==='querySelectorAll')return 'list';
    }
    if(base==='list'&&k==='at')return 'node';
   }
  }finally{active.delete(n)}
 }
 return function visit(n,path){
  parents=path;
  const parent=path.at(-1);
  if(n.type==='CallExpression'&&n.callee.type==='MemberExpression'&&key(n.callee)==='addEventListener'&&
    ['tree','node'].includes(kind(n.callee.object)))callback(n.arguments[1],'event');
  if(n.type==='AssignmentExpression'&&n.left.type==='MemberExpression'&&/^on[a-z]/.test(key(n.left))&&
    ['tree','node'].includes(kind(n.left.object)))callback(n.right,'event');
  if(n.type==='ForOfStatement'&&kind(n.right)==='list'){
   const id=n.left.declarations?.[0]?.id;
   if(id&&refs.has(id))params.set(refs.get(id),'node');
  }
  if(n.type==='CallExpression'&&n.callee.type==='MemberExpression'&&kind(n.callee.object)==='list'&&['forEach','map','filter','find','some','every'].includes(key(n.callee))){
   callback(n.arguments[0],'node');
  }
  if(n.type!=='MemberExpression')return;
  const k=key(n);
  if(!ops.has(k)&&k!=='document'&&k!=='style')return;
  const base=kind(n.object);
  let replacement;
  if(base==='host'&&k==='document')replacement='ui';
  else if(base==='node'||base==='tree'){
   // Serialization is read-only in the scene tree. Reject unsupported writes
   // instead of producing a runtime TypeError after a seemingly successful build.
   if(k==='outerHTML'&&((parent?.type==='AssignmentExpression'&&parent.left===n)||parent?.type==='UpdateExpression'))return;
   replacement=ops.get(k);
   if(k==='style'&&parent?.type==='MemberExpression'&&parent.object===n)replacement='paint';
  }
  if(!replacement)return;
  edits.set(n.property.start,{end:n.property.end,text:n.computed?JSON.stringify(replacement):replacement});
 };
}
