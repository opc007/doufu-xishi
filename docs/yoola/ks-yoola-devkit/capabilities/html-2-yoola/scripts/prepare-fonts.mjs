#!/usr/bin/env node
import fs from 'node:fs/promises';import path from 'node:path';import {fileURLToPath} from 'node:url';import {execFile} from 'node:child_process';import {promisify} from 'node:util';
import {ensureFontTools} from './font-tools.mjs';
const run=promisify(execFile),root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const args=process.argv.slice(2),get=k=>args[args.indexOf('--'+k)+1];
for(const key of ['source','out'])if(!args.includes('--'+key))throw Error('Usage: prepare-fonts.mjs --source /localized-source --out /font-output [--report report.json]');
const source=path.resolve(get('source')),out=path.resolve(get('out'));
if(out===source||out.startsWith(source+path.sep))throw Error('Font output must be outside the input snapshot');
const env=await ensureFontTools();const report=JSON.parse((await run(env.python,[path.join(root,'scripts/subset-fonts.py'),'--source',source,'--out',out],{maxBuffer:4*1024*1024})).stdout);
report.toolchain=env.versions;report.resourceOverrides=Object.fromEntries(report.fonts.map(f=>[f.original,{source:path.join(out,f.file),destination:'res/fonts/'+f.file}]));
if(args.includes('--report'))await fs.writeFile(path.resolve(get('report')),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
