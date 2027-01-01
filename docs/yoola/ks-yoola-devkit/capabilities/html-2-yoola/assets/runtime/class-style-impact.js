import {parse} from 'css-what';
import {compile} from 'css-select';
import {adapter} from './tree.js';

// Atomic class tests include [class*=...], case flags and nested :is/:has.
// A class token in an unrelated attribute value is not a dependency.
export function classStyleImpact(selector, pseudo, normal, important) {
  const ast=parse(selector), tests=[],classes=new Set();
  const visit=branches=>{for(const branch of branches)for(const token of branch){
    if(token.type==='attribute'&&token.name.toLowerCase()==='class'){
      if(token.action==='element'&&token.namespace==null&&token.ignoreCase!==true)classes.add(token.value);
      else tests.push(compile([[{...token}]],{adapter,cacheResults:false,relativeSelector:false}));
    }
    if(Array.isArray(token.data))visit(token.data);
  }};
  visit(ast);
  const declarations=Object.entries({...normal,...important});
  const ownZ=!pseudo&&ast.length===1&&ast[0].every(t=>['tag','universal','attribute'].includes(t.type))&&declarations.length>0&&declarations.every(([k,v])=>k==='zIndex'&&/^(?:auto|-?\d+)$/.test(v));
  return {tests,classes,ownZ};
}

export function classTestsChange(impact, oldValue, nextValue) {
  const node=value=>({nodeType:1,name:'div',attribs:value==null?{}:{class:String(value)}});
  const before=node(oldValue),after=node(nextValue);
  return impact.tests.some(test=>test(before)!==test(after));
}
