#!/usr/bin/env node
import {isEntry} from './cli-entry.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {resolveDevkit} from './resolve-devkit.mjs';
import {ensureFontTools} from './font-tools.mjs';
const run=promisify(execFile),root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export const supportedNode=version=>{const [major,minor]=version.replace(/^v/,'').split('.').map(Number);return major===20&&minor>=19||major===22&&minor>=13||major>=24;};
const require=createRequire(import.meta.url);
async function dependenciesReady(){
 try{
  // Do not resolve a parent's packages before npm ci. Node can otherwise
  // remember that path until the process exits and fail a valid first setup.
  const names=Object.keys(JSON.parse(await fs.readFile(path.join(root,'package.json'),'utf8')).dependencies);
  for(const name of names)await fs.access(path.join(root,'node_modules',name,'package.json'));
  for(const name of names){
   const entry=require.resolve(name);if(!path.relative(path.join(root,'node_modules'),entry).startsWith('..'))await import(pathToFileURL(entry).href);else return false;
  }
  return true;
 }catch{return false;}
}
async function browserReady(){
 const errors=[];try{const {chromium}=await import('playwright');for(const opts of [{headless:true},{headless:true,channel:'chrome'}])try{const b=await chromium.launch(opts);await b.close();return {ready:true,errors:[]};}catch(e){errors.push(e.message);}return {ready:false,errors};}catch(e){return {ready:false,errors:[e.message]};}
}
export async function setup({check=false,skipBrowser=false,skipFonts=false}={}){
 if(!supportedNode(process.versions.node))throw Error('Node.js must satisfy '+JSON.parse(await fs.readFile(path.join(root,'package.json'),'utf8')).engines.node+'; found '+process.versions.node);
 const devkit=await resolveDevkit({project:root});let dependencies=await dependenciesReady(),installedDependencies=false,installedBrowser=false;
 if(!dependencies&&!check){
  // Use npm's JS entry on Windows as well, avoiding shell interpolation.
  const npmCli=path.join(path.dirname(process.execPath),'node_modules/npm/bin/npm-cli.js');
  const siblingNpm=path.resolve(path.dirname(process.execPath),'../lib/node_modules/npm/bin/npm-cli.js');
  let cli;for(const p of [process.env.npm_execpath,npmCli,siblingNpm].filter(Boolean))if(await fs.stat(p).catch(()=>null)){cli=p;break;}
  if(cli)await run(process.execPath,[cli,'ci','--no-audit','--no-fund','--registry',process.env.HTML_TO_YOOLA_NPM_REGISTRY??'https://registry.npmjs.org'],{cwd:root,maxBuffer:2*1024*1024});
  else if(process.platform!=='win32')await run('npm',['ci','--no-audit','--no-fund','--registry',process.env.HTML_TO_YOOLA_NPM_REGISTRY??'https://registry.npmjs.org'],{cwd:root,maxBuffer:2*1024*1024});
  else throw Error('npm CLI not found beside Node.js; install Node.js with npm or run npm ci in the Skill directory.');
  dependencies=await dependenciesReady();installedDependencies=true;
 }
 let browserState=skipBrowser?{ready:true,errors:[]}:dependencies?await browserReady():{ready:false,errors:[]};
 if(!skipBrowser&&dependencies&&!browserState.ready&&!check){
  const cli=path.join(root,'node_modules/playwright/cli.js');await run(process.execPath,[cli,'install','chromium'],{cwd:root,maxBuffer:2*1024*1024});browserState=await browserReady();installedBrowser=true;
 }
 const fonts=skipFonts?{ready:true,skipped:true}:await ensureFontTools({check});
 const result={ready:dependencies&&browserState.ready&&fonts.ready,node:process.versions.node,dependencies,fonts,browser:skipBrowser?null:browserState.ready,browserErrors:browserState.errors,browserSkipped:skipBrowser,installedDependencies,installedBrowser,devkit:{kind:devkit.kind,version:devkit.version,root:devkit.root},note:'First setup needs registry access and Python 3.9+. Font dependencies are isolated in .venv-fonts; browser download is needed only when neither Playwright Chromium nor local Chrome can launch.'};
 return result;
}
if(isEntry(import.meta)){
 const args=process.argv.slice(2);if(args.some(a=>!['--check','--skip-browser','--skip-fonts'].includes(a)))throw Error('Usage: node setup.mjs [--check] [--skip-browser] [--skip-fonts]');
 const result=await setup({check:args.includes('--check'),skipBrowser:args.includes('--skip-browser'),skipFonts:args.includes('--skip-fonts')});console.log(JSON.stringify(result,null,2));if(!result.ready)process.exitCode=1;
}
