#!/usr/bin/env node
// Package an already DOM-free IIFE engine. DOM HTML compilation is a separate
// stage: this exporter never claims that copying arbitrary HTML converts it.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {exists,verifyNativeBuild,verifyNativeExport,json} from './native-contract.mjs';
import {lowerScenes} from './lower-scenes.mjs';
import {splitImages} from './split-images.mjs';
import {optimizeProject} from './auto-atlas.mjs';
import {policy} from './cdn-budget.mjs';
import {packTextures} from './pack-textures.mjs';
import {deflateSync} from 'node:zlib';
import {resolveDevkit} from './resolve-devkit.mjs';
import {meterMode,priorMeter,writeMode,defaultTrial,verifyMeter} from './frame-meter.mjs';
const args = process.argv.slice(2);
const arg = name => args[args.indexOf('--' + name) + 1];
if (!args.includes('--config')) throw Error('Usage: node export-engine.mjs --config manifest.json');
const configFile = path.resolve(arg('config'));
const c = JSON.parse(await fs.readFile(configFile, 'utf8'));
const base = path.dirname(configFile), abs = p => path.resolve(base, p);
const workspace=await fs.readFile(path.join(base,'conversion.json'),'utf8').then(JSON.parse).catch(e=>{if(e.code!=='ENOENT')throw e});
const native=(workspace?.defaults?.renderer==='native-canvas2d'||c.engineSettings?.renderer==='native-canvas2d'||c.nativeUI!==undefined||await exists(path.join(base,'native-plan.json')))
  ?await verifyNativeBuild(await fs.realpath(base),c):null;
const cdnPolicy=policy(c.cdnPolicy);
const previewViewport = c.engineSettings?.previewViewport;
if (previewViewport !== undefined && (!previewViewport || typeof previewViewport !== 'object' ||
    !['width', 'height'].every(k => typeof previewViewport[k] === 'number' && Number.isFinite(previewViewport[k]) && previewViewport[k] > 0))) {
  throw Error('previewViewport requires positive finite numeric width and height');
}
const out = abs(c.output), pkg = path.join(out, 'package');
const previousLock=await fs.readFile(path.join(out,'devkit-lock.json'),'utf8').then(JSON.parse).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
const devkitInfo=await resolveDevkit({project:base,explicit:c.devkit?abs(c.devkit):undefined,locked:c.devkit?undefined:previousLock,expectedVersion:c.devkitVersion??previousLock?.version,expectedSkillSha256:c.devkit?undefined:previousLock?.skillSha256});
if(!devkitInfo.version)throw Error('Resolved devkit has no recorded version: '+devkitInfo.root);
const devkit=devkitInfo.root;c.devkitVersion=devkitInfo.version;
const self = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const marker = path.join(out, '.canvas-port-generated');
const inheritedMeter=await priorMeter(out);
const wantsMeter=args.includes('--frame-meter');
const releaseMeter=args.includes('--remove-frame-meter');
if(wantsMeter&&releaseMeter)throw Error('Choose one frame meter mode');
const configured=c.frameMeter??(c.engineGlobal==='CanvasPortEngine'?await defaultTrial(base):undefined);
const meter=meterMode(configured,inheritedMeter,wantsMeter?'trial':releaseMeter?'confirmed':undefined,args.includes('--user-confirmed'));
if(meter==='trial'&&c.engineGlobal!=='CanvasPortEngine')throw Error('Frame meter requires CanvasPortEngine frame and input hooks');
if(c.modules.some(m=>m.destination==='gameplay/frame-meter.js'))throw Error('The frame meter is supplied by the host template');

if (await fs.stat(pkg).catch(() => null)) {
  if (!args.includes('--rebuild') || !await fs.stat(marker).catch(() => null)) throw Error('Output exists; rebuild requires an exporter-owned directory');
  await fs.rm(pkg, {recursive: true});
}
await fs.mkdir(path.join(pkg, 'gameplay'), {recursive: true});
await fs.writeFile(marker, 'Generated output; source is outside this directory.\n');
await fs.writeFile(path.join(out,'devkit-lock.json'),JSON.stringify(devkitInfo,null,2)+'\n');
const copy = async (source, dest) => {await fs.mkdir(path.dirname(dest), {recursive: true}); await fs.copyFile(source, dest);};
const modules = ['kwaiStandard/core/aigc-init.js', 'kwaiStandard/core/kshelper.js',
  'kwaiStandard/core/kwai-ad-config.js', 'kwaiStandard/core/kwai-event-bus.js',
  'kwaiStandard/loaders/resource-manifest.js', 'kwaiStandard/loaders/resource-loader.js',
  'kwaiOpenApi/kwai-network.js', 'kwaiOpenApi/kwai-base.js', 'kwaiOpenApi/kwai-render.js',
  'kwaiOpenApi/kwai-media.js', 'kwaiOpenApi/kwai-storage.js', 'kwaiOpenApi/kwai-file.js', 'kwaiOpenApi/kwai-device.js',
  'kwaiOpenApi/kwai-ad.js', 'kwaiOpenApi/kwai-repost.js', 'kwaiOpenApi/kwai-shortcut.js'];
const locked = {};
for (const rel of ['kwaiadapter.js', ...modules]) {
  const src = path.join(devkit, 'Template', rel);
  await copy(src, path.join(pkg, rel));
  locked[rel] = createHash('sha256').update(await fs.readFile(src)).digest('hex');
}
// Touch is a small separate extension: this devkit's KwaiBase does not bind
// native touch callbacks and a mini-game canvas has no DOM event methods.
await copy(path.join(self,'assets/kwai-touch.js'),path.join(pkg,'kwaiOpenApi/kwai-touch.js'));
modules.push('kwaiOpenApi/kwai-touch.js');
await copy(path.join(self,'assets/kwai-audio-voices.js'),path.join(pkg,'kwaiOpenApi/kwai-audio-voices.js'));
modules.push('kwaiOpenApi/kwai-audio-voices.js');
await copy(path.join(self,'assets/kwai-raster-images.js'),path.join(pkg,'kwaiOpenApi/kwai-raster-images.js'));
modules.push('kwaiOpenApi/kwai-raster-images.js');
const mapping = {}, resourceFiles = [];
async function walk(dir) {let files=[]; for (const e of await fs.readdir(dir,{withFileTypes:true})) {const p=path.join(dir,e.name); if(e.isDirectory()) files.push(...await walk(p)); else if(e.isFile() && !e.name.startsWith('.')) files.push(p);} return files;}
for (const set of c.assetRoots) {
  const source = abs(set.source);
  for (const file of await walk(source)) {
    const relative = path.relative(source, file).split(path.sep).join('/');
    if (c.resourceOverrides?.[set.prefix + relative]) continue;
    const ext = path.extname(file).toLowerCase();
    if (!/\.(?:png|jpe?g|webp|gif|bmp|svg|woff2?|ttf|otf|mp3|wav|ogg|m4a|aac|mp4)$/.test(ext)) continue;
    const folder = /\.(?:woff2?|ttf|otf)$/.test(ext) ? 'res/fonts' : /\.(?:mp3|wav|ogg|m4a)$/.test(ext) ? (set.destination.startsWith('res/Audio') ? set.destination : 'res/Audio') : set.destination;
    const destination = folder + '/' + relative;
    await copy(file, path.join(pkg, destination));
    mapping[set.prefix + relative] = destination;
    resourceFiles.push(destination);
  }
}
for (const [key, replacement] of Object.entries(c.resourceOverrides || {})) {
  await copy(abs(replacement.source), path.join(pkg, replacement.destination));
  mapping[key] = replacement.destination;
  resourceFiles.push(replacement.destination);
}
const overrides = Object.fromEntries(Object.keys(c.resourceOverrides || {}).map(key => [key, mapping[key]]));
for (const [key, target] of Object.entries(mapping)) {
  const set = c.assetRoots.find(set => key.startsWith(set.prefix));
  if (set && target !== set.destination + '/' + key.slice(set.prefix.length)) overrides[key] = target;
}
for (const key of c.homeAssets || []) {
  if (!mapping[key]) throw Error('Unknown first-frame resource: ' + key);
  const previous = mapping[key], target = 'res/home-asset/' + previous.slice(4);
  await copy(path.join(pkg, previous), path.join(pkg, target));
  await fs.unlink(path.join(pkg, previous));
  mapping[key] = target; overrides[key] = target;
  resourceFiles.splice(resourceFiles.indexOf(previous), 1, target);
}
const prefixes = c.assetRoots.map(set => [set.prefix, set.destination + '/']);
const startupImages=c.engineSettings?.startupImages;
if(startupImages!==undefined){
 const lists=Array.isArray(startupImages)?[startupImages]:startupImages&&typeof startupImages==='object'&&!Object.keys(startupImages).some(k=>!['1','2','3'].includes(k)&&!/^[1-9]\d*x[1-9]\d*@[123]$/.test(k))?Object.values(startupImages):null;
 if(!lists||lists.some(list=>!Array.isArray(list)))throw Error('startupImages must be an image-key array or DPR / widthxheight@DPR arrays');
 for(const key of lists.flat())if(typeof key!=='string'||/[?#]|\.\.|^[a-z]+:/i.test(key)||!mapping[key]||! /\.(?:png|jpe?g|webp|gif|bmp|svg)$/i.test(key))throw Error('Unknown/non-local startup image: '+key);
}
await fs.writeFile(path.join(pkg, 'gameplay/assets.js'), `(function(U){const overrides=${JSON.stringify(overrides)},prefixes=${JSON.stringify(prefixes)};U.CanvasPort=${JSON.stringify({engineGlobal:c.engineGlobal,devkitVersion:c.devkitVersion,settings:c.engineSettings || {}})};U.resolveAsset=function(src){src=String(src).replace(/^\\.\\//,'');if(/[?#]|\\.\\.|^[a-z]+:/i.test(src))throw Error('Non-local resource: '+src);if(overrides[src])return overrides[src];if(src.startsWith('res/'))return src;for(const [from,to]of prefixes)if(src.startsWith(from))return to+src.slice(from.length);throw Error('Unregistered local asset: '+src);};})(window.AIGCUtils);\n`);
const business = ['gameplay/assets.js'];
const notices=[];
for (const f of c.modules) {
 await copy(abs(f.source),path.join(pkg,f.destination));business.push(f.destination);
 const legal=abs(f.source)+'.LEGAL.txt';if(await fs.stat(legal).catch(()=>null))notices.push(await fs.readFile(legal,'utf8'));
}
if(notices.length)await fs.writeFile(path.join(pkg,'third-party-notices.txt'),[...new Set(notices)].join('\n\n'));
const hostModules = ['chunk-storage.js','yoola-host.js'];
if (c.platformActions === true) hostModules.push('platform-actions.js');
hostModules.push('start-canvas2d.js');
if(meter==='trial')hostModules.push('frame-meter.js');
for (const file of hostModules) {
 const relative = 'gameplay/' + file;
 await copy(path.join(self,'assets',file),path.join(pkg,relative));
 business.push(relative);
}
for(const file of business){const absolute=path.join(pkg,file);await fs.writeFile(absolute,lowerScenes(await fs.readFile(absolute,'utf8'),{templates:file!=='gameplay/engine.js'}));}
const tiles=await splitImages(pkg);
for(const [original,item]of Object.entries(tiles)){const at=resourceFiles.indexOf(original);if(at>=0)resourceFiles.splice(at,1,...item.parts.map(part=>part.src));}
await fs.appendFile(path.join(pkg,'gameplay/assets.js'),'\nwindow.AIGCUtils.CanvasPort.imageTiles='+JSON.stringify(tiles)+';\n');
const protectedImages=new Set(Object.values(startupImages??{}).flat().map(key=>mapping[key]));
for(const tile of Object.values(tiles))for(const part of tile.parts)protectedImages.add(part.src);
const regions=await packTextures(pkg,c.textureAtlases||[],protectedImages);
for(const name of ['atlas-map.json','atlas-proof.json','atlas-integrity.json','cdn-preflight.json'])await fs.rm(path.join(out,name),{force:true});
if(Object.keys(regions).length){
 await fs.appendFile(path.join(pkg,'gameplay/assets.js'),'\nwindow.AIGCUtils.CanvasPort.imageRegionsPacked='+JSON.stringify(deflateSync(Buffer.from(JSON.stringify(regions)),{level:9}).toString('base64'))+';\n');
 for(const original of Object.keys(regions)){const at=resourceFiles.indexOf(original);if(at>=0)resourceFiles.splice(at,1);}
 resourceFiles.push(...new Set(Object.values(regions).map(r=>r.src)));
 await fs.writeFile(path.join(out,'atlas-map.json'),JSON.stringify(regions,null,2));
}
const requires = ['kwaiadapter.js',...modules];
let entry = requires.map(p => `require(${JSON.stringify('./'+p)});`).join('\n');
entry += '\nwindow.canvas = kshelper.GetMainCanvas("game");\n';
entry += business.map(p => `require(${JSON.stringify('./'+p)});`).join('\n') + '\n';
await fs.writeFile(path.join(pkg,'game.js'), entry);
await fs.writeFile(path.join(pkg,'game.json'), JSON.stringify({deviceOrientation:c.orientation || 'portrait',showStatusBar:false,subpackages:[],parallelPreloadSubpackages:[]},null,2)+'\n');
await fs.writeFile(path.join(pkg,'project.config.json'), JSON.stringify({description:c.name,projectname:c.name,appid:'<APPID>',engine_type:'other',aigc_skill_version:c.devkitVersion},null,2)+'\n');
await fs.writeFile(path.join(out,'locked-files.json'), JSON.stringify(locked,null,2)+'\n');
await fs.writeFile(path.join(out,'resource-files.json'), JSON.stringify(resourceFiles,null,2)+'\n');
await fs.writeFile(path.join(out,'asset-map.json'), JSON.stringify(mapping,null,2)+'\n');
await fs.writeFile(path.join(out,'entry-modules.json'), JSON.stringify({shared:[...modules,...business],nativeOnly:['kwaiadapter.js'],previewOnly:['preview-host.js']},null,2)+'\n');
await copy(path.join(self,'assets/browser-host.js'),path.join(pkg,'preview-host.js'));
const scripts=[...modules,'preview-host.js',...business];
const preview=`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><title>${c.name.replace(/[<>&]/g,'')} · Canvas2D</title><style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#edf7f3}#game{display:block;width:100%;height:100%;touch-action:none}#ime{position:fixed;left:-1000px;width:1px;height:1px;opacity:0}</style></head><body><canvas id="game"></canvas><input id="ime" aria-hidden="true">${scripts.map(p=>`<script src="${p}?v=1"></script>`).join('')}</body></html>`;
await fs.writeFile(path.join(pkg,'index.html'),preview);
await fs.writeFile(path.join(out,'cdn-policy.json'),JSON.stringify(cdnPolicy,null,2)+'\n');
await writeMode(out,meter);
await verifyMeter(out);
const preflight=await optimizeProject(out,cdnPolicy);
await fs.writeFile(path.join(out,'cdn-preflight.json'),JSON.stringify(preflight,null,2)+'\n');
if(native)await json(path.join(out,'native-evidence.json'),await verifyNativeExport(await fs.realpath(base),out,native));
const {after}=preflight;
console.log(JSON.stringify({output:out,engine:'other',renderer:'Canvas2D',modules:business.length,frameMeter:meter??'absent',
  resources:JSON.parse(await fs.readFile(path.join(out,'resource-files.json'),'utf8')).length,
  cdnCount:after.cdnCount,merged:preflight.packedTextures,estimatedRemainingBytes:after.estimate.remainingBytes,
  warnings:after.warnings,errors:after.errors}));
if(!after.passed)process.exitCode=1;
