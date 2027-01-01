#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {build} from 'esbuild';
import {extractSymbols} from './native-symbols.mjs';
import {isEntry} from './cli-entry.mjs';
import {read,sha,json,localFile,renderer,verifySources,selectLogic,assertManifest,validatePlan,verifyNativeBuild} from './native-contract.mjs';

const skill=fileURLToPath(new URL('../',import.meta.url));
const asset=name=>path.join(skill,'assets',name);
const shared=new Set(['frame-loop.js','packed-data.js','stdlib.js'].map(f=>asset('runtime/'+f)));

export async function buildNative(workspace){
  if(!workspace)throw Error('Usage: node scripts/build-native.mjs --project /new/workspace');
  const root=await fs.realpath(workspace);
  const [config,plan,files,game]=await Promise.all([
    read(path.join(root,'manifest.json')),read(path.join(root,'native-plan.json')),
    verifySources(root),localFile(root,'native/game.js')
  ]);
  assertManifest(config);
  validatePlan(plan);
  const models=new Map(plan.logic.map(item=>[item.id,item]));
  const inputs={},logic=[],extracted=new Map();
  const remember=async name=>{
    const content=await fs.readFile(await localFile(root,name));
    inputs[name]=sha(content);
    return content.toString();
  };
  await Promise.all(['reports/source-inputs.json','reports/native-assets.json','native-plan.json','manifest.json'].map(remember));
  const plugin={name:'native-entry',setup(builder){
    builder.onResolve({filter:/^native:game$/},()=>({path:game}));
    builder.onResolve({filter:/^native:scroll$/},()=>({path:asset('native-ui/scroll.js')}));
    builder.onResolve({filter:/^original:/},args=>{
      const id=args.path.slice(9);
      if(!models.has(id))throw Error('Unknown original module: '+id);
      return {path:id,namespace:'original'};
    });
    builder.onLoad({filter:/.*/,namespace:'original'},async args=>{
      const spec=models.get(args.path);
      if(!files.has(spec.file))throw Error('Original module not in snapshot: '+spec.file);
      const raw=await remember('source/original/'+spec.file);
      let contents;
      if(spec.symbols!==undefined){
        const selection=extractSymbols(raw,spec);
        contents=selection.code;
        extracted.set(spec.id,{declarations:selection.names,externalNames:selection.globals});
      }else contents=selectLogic(spec,raw);
      return {contents,loader:'js',resolveDir:path.dirname(files.get(spec.file))};
    });
    builder.onLoad({filter:/.*/,namespace:'file'},async args=>{
      const p=args.path;
      if(shared.has(p)||p===asset('native-ui/engine.js')||p===asset('native-ui/scroll.js')||
         p.startsWith(path.join(skill,'node_modules/fflate')+path.sep))return;
      const name=path.relative(root,p).split(path.sep).join('/');
      if(!name.startsWith('native/')&&!(name.startsWith('source/original/')&&files.has(name.slice(16))))
        throw Error('Import code only from native/ and original modules. Forbidden dependency: '+name);
      if(!/\.(?:[cm]?js|json)$/.test(name))throw Error('Unsupported source in native bundle: '+name);
      return {contents:await remember(name),loader:name.endsWith('.json')?'json':'js'};
    });
  }};
  const result=await build({absWorkingDir:root,entryPoints:[asset('native-ui/engine.js')],bundle:true,write:false,
    outfile:'build/engine.js',format:'iife',globalName:'CanvasPortEngine',platform:'browser',target:'es2020',
    legalComments:'external',metafile:true,treeShaking:true,minifyIdentifiers:true,minifyWhitespace:true,
    footer:{js:'globalThis.CanvasPortEngine=CanvasPortEngine;'},plugins:[plugin]});
  const js=result.outputFiles.find(o=>o.path.endsWith('/engine.js'));
  const output=result.metafile.outputs['build/engine.js'];
  for(const spec of plan.logic){
    const bytesInOutput=output.inputs['original:'+spec.id]?.bytesInOutput;
    if(!bytesInOutput)throw Error('Original code was unused or removed by tree shaking: '+spec.id);
    logic.push({...spec,...extracted.get(spec.id),bytesInOutput,sourceSha256:inputs['source/original/'+spec.file]});
  }
  const dir=path.join(root,'build');
  await fs.mkdir(dir,{recursive:true});
  if(await fs.realpath(dir)!==dir)throw Error('Expected a local build folder');
  const legal=js.path+'.LEGAL.txt';
  const notices=result.outputFiles.find(o=>o.path===legal);
  if(notices)await fs.writeFile(legal,notices.contents);else await fs.rm(legal,{force:true});
  await fs.writeFile(js.path,js.contents);
  const report={version:1,renderer,inputs,logic,adaptations:plan.adaptations,assetChanges:plan.assetChanges,
    engineSha256:sha(js.contents),engineBytes:js.contents.length,
    shared:Object.keys(output.inputs).filter(n=>n.includes('assets/runtime/')).map(n=>path.basename(n)),
    scope:'Bundle provenance only. State replay, visual comparisons, interaction and performance require separate checks.'};
  await json(path.join(root,'reports/native-build.json'),report);
  return verifyNativeBuild(root,config);
}
if(isEntry(import.meta)){
  const {values:v}=parseArgs({options:{project:{type:'string'}}});
  console.log(JSON.stringify(await buildNative(v.project),null,2));
}
