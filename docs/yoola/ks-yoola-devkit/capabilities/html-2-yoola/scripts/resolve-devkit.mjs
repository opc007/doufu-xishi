#!/usr/bin/env node
import {isEntry} from './cli-entry.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const ownSkillRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const bundleRelativeRoot='vendor/yoola-devkit';
const expand=value=>path.resolve(value==='~'?os.homedir():value.startsWith('~/')?path.join(os.homedir(),value.slice(2)):value);
const digest=data=>createHash('sha256').update(data).digest('hex');
async function readVersion(root){
 const text=await fs.readFile(path.join(root,'VERSION.txt'),'utf8').catch(()=> '');
 const version=text.match(/^\s*(?:version\s*=\s*)?(\d+\.\d+\.\d+(?:[-+][\w.-]+)?)\s*$/m)?.[1];
 if(version)return version;
 for(const file of ['skill-package.json','config/update-config.json']){
  const data=await fs.readFile(path.join(root,file),'utf8').then(JSON.parse).catch(()=>null);
  if(data?.version||data?.localVersion||data?.currentVersion)return String(data.version||data.localVersion||data.currentVersion);
 }
 return null;
}
export async function verifySnapshot(root){
 const meta=JSON.parse(await fs.readFile(path.join(root,'UPSTREAM.json'),'utf8'));
 if(meta.name!=='ks-yoola-devkit'||!Array.isArray(meta.files)||!meta.files.length)throw Error('Invalid bundled SDK manifest');
 const failures=await Promise.all(meta.files.map(async item=>{
  if(!item.path||path.isAbsolute(item.path)||item.path.split(/[\\/]/).includes('..'))throw Error('Invalid SDK manifest path');
  const data=await fs.readFile(path.join(root,item.path)).catch(()=>null);
  return !data||digest(data)!==item.sha256?item.path:null;
 }));
 if(failures.some(Boolean))throw Error('Bundled SDK integrity mismatch: '+failures.filter(Boolean).join(', '));
 return meta;
}

// The distribution owns its platform SDK. Default discovery never depends on
// another installed Skill, an author's home folder, or historical SDK copies.
export async function resolveDevkit(options={}){
 const skillRoot=options.skillRoot??ownSkillRoot,bundledRoot=path.join(skillRoot,bundleRelativeRoot);
 let project=expand(options.project??process.cwd());const stat=await fs.stat(project).catch(()=>null);
 if(!stat)throw Error('HTML/Yoola project path does not exist: '+project);
 if(stat.isFile())project=path.dirname(project);
 const lock=typeof options.locked==='object'&&options.locked?options.locked:null;
 let requested,origin;
 if(options.explicit){requested=options.explicit;origin='explicit';}
 else if(lock?.kind==='bundled'){
  if(lock.bundleRelativeRoot!==bundleRelativeRoot)throw Error('Invalid bundled SDK lock location');
  requested=bundledRoot;origin='project-lock';
 }else if(options.locked){requested=lock?.root??options.locked;origin='project-lock';}
 else{requested=bundledRoot;origin='bundled';}
 if(typeof requested!=='string')throw Error('Invalid SDK lock: missing root');
 let root=expand(requested);if(['SKILL.md','PLATFORM.md'].includes(path.basename(root)))root=path.dirname(root);
 root=await fs.realpath(root).catch(()=>null);
 if(!root)throw Error('Specified or bundled Yoola SDK is missing: '+requested);
 const bundledCanonical=await fs.realpath(bundledRoot).catch(()=>null),isBundled=root===bundledCanonical;
 const hasSnapshot=!!await fs.stat(path.join(root,'UPSTREAM.json')).catch(()=>null);
 const instructionsFile=path.join(root,hasSnapshot?'PLATFORM.md':'SKILL.md');
 const instructions=await fs.readFile(instructionsFile,'utf8').catch(()=> '');
 const header=instructions.match(/^---\r?\n([\s\S]*?)\r?\n---/);
 const named=header&&/^name:\s*["']?ks-yoola-devkit["']?\s*$/m.test(header[1]);
 const missing=[];
 for(const rel of ['scripts/validate-package.mjs','scripts/build-zip.mjs','Template/kwaiadapter.js'])if(!(await fs.stat(path.join(root,rel)).catch(()=>null))?.isFile())missing.push(rel);
 if(!named||missing.length)throw Error('Invalid Yoola SDK at '+root+': '+(!named?'platform instructions missing':missing.join(', ')));
 const version=await readVersion(root),skillSha256=digest(instructions),expectedVersion=options.expectedVersion??lock?.version,expectedHash=options.expectedSkillSha256??lock?.skillSha256;
 if(expectedVersion&&expectedVersion!==version)throw Error('Devkit version mismatch: expected '+expectedVersion+', found '+version+' at '+root);
 if(expectedHash&&expectedHash!==skillSha256)throw Error('Locked devkit instructions changed: '+root+'; review SDK changes before rebuilding the lock.');
 if(isBundled&&!hasSnapshot)throw Error('Bundled SDK provenance manifest is missing');
 if(hasSnapshot){const meta=await verifySnapshot(root);if(meta.version!==version)throw Error('SDK manifest version mismatch');}
 return {root,instructionsFile,skillFile:instructionsFile,version,skillSha256,kind:isBundled?'bundled':'external',...(isBundled?{bundleRelativeRoot}:{}),origin};
}
if(isEntry(import.meta)){
 const args=process.argv.slice(2),options={};
 if(args.includes('--help'))console.log('Usage: node resolve-devkit.mjs [--project /HTML/project-or-file] [--devkit /explicit-sdk]');
 else{for(let i=0;i<args.length;i++){const key={'--project':'project','--devkit':'explicit'}[args[i]];if(!key||!args[i+1])throw Error('Unknown or incomplete option: '+args[i]);options[key]=args[++i];}console.log(JSON.stringify(await resolveDevkit(options),null,2));}
}
