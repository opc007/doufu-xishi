#!/usr/bin/env node
import {defaultComparison} from '../lib/fidelity/lib/visual-policy.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {startServer} from '../lib/fidelity/server.mjs';
import {loadConfig} from '../lib/fidelity/lib/config.mjs';
import {resolveDevkit} from './resolve-devkit.mjs';
import {unzipSync} from 'fflate';
const a=process.argv.slice(2),get=k=>a[a.indexOf('--'+k)+1];
if(!a.includes('--out'))throw Error('Usage: verify-generalization.mjs --out /new/results [--devkit /ks-yoola-devkit]');
const self=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),out=path.resolve(get('out'));
await fs.mkdir(out,{recursive:true});
const explicit=a.includes('--devkit')?path.resolve(get('devkit')):undefined,devkit=await resolveDevkit({project:out,explicit});
const results=[];
for(const kind of ['dom','canvas']){
 const input=path.join(self,'tests/fixtures',(kind==='dom'?'scene':kind)+'-counter.html'),build=path.join(out,kind,'build'),project=path.join(out,kind,'project');
 const run=(file,...args)=>execFileSync(process.execPath,[path.join(self,'scripts',file),...args],{encoding:'utf8'});
 run('compile-html.mjs','--input',input,'--out',build);
 const manifest={platformActions:kind==='dom',name:kind+' counter',...(explicit?{devkit:explicit}:{}),devkitVersion:devkit.version,output:project,engineGlobal:'CanvasPortEngine',engineSettings:{immediateReady:true},assetRoots:[],modules:[{source:path.join(build,'engine.js'),destination:'gameplay/engine.js'}]};
 const file=path.join(out,kind,'manifest.json');await fs.writeFile(file,JSON.stringify(manifest));
 run('export-engine.mjs','--config',file);
 const sdkLock=JSON.parse(await fs.readFile(path.join(project,'devkit-lock.json'),'utf8'));
 if(sdkLock.root!==devkit.root||sdkLock.version!==devkit.version)throw Error('Exporter did not use the resolved SDK');
 const checklist=`### 创作者验收清单

| 验收项 | 内容 |
|---|---|
| Skill 版本 | html-to-yoola ${JSON.parse(await fs.readFile(path.join(self,'package.json'),'utf8')).version}；ks-yoola-devkit ${devkit.version} |
| 制作工具 | html-to-yoola、Canvas2D |
| 制作方式 | 已有包体 - 做快手互动玩法适配 |
| 作品名 | ${kind} counter |
| 玩法一句话总结 | 点击计数，验证相同操作与状态 |
| 关卡数 | 1 个测试场景 |
| 广告点数量 | 0 |
| 广告点位置 | 独立转换测试无激励点 |

仅用于转换、回放及打包结构验证；不表示完成平台上传或真机验收。
`;
 await fs.writeFile(path.join(project,'package/creator-checklist.txt'),checklist);
 await fs.writeFile(path.join(project,'aigc-context.json'),JSON.stringify({skillVersion:devkit.version,creationMode:'已有包体 - 做快手互动玩法适配',engineType:'other',renderer:'Canvas2D',gameName:kind+' counter',platformVerified:false}));
 run('audit-package.mjs','--project',project,'--out',path.join(out,kind,'audit.json'));
 const archive=path.join(out,kind,'upload.zip');run('build-upload.mjs','--project',project,'--out',archive);
 const entries=unzipSync(new Uint8Array(await fs.readFile(archive))),decode=file=>Buffer.from(entries[file]??[]).toString('utf8');
 if(kind==='dom'&&!entries['gameplay/platform-actions.js'])throw Error('Missing platform integration');
 if(!entries['game.js']||!entries['index.html']||entries['preview-host.js']||decode('creator-checklist.txt')!==checklist||/src="preview-host\.js/.test(decode('index.html')))throw Error('Final upload archive entry or checklist mismatch');
 const packageVerification={archive,fileCount:Object.keys(entries).length,devkit:sdkLock,audit:JSON.parse(await fs.readFile(path.join(out,kind,'audit.json'),'utf8')),entryAndChecklistVerified:true};
 const config={name:'Generic '+kind+' conversion',reference:{root:path.dirname(input),entry:path.basename(input),ready:kind==='dom'?'#increment':'#scene'},candidate:{root:path.join(project,'package'),entry:'index.html?baseline=1',ready:'canvas[data-ready="true"]'},viewport:{width:390,height:844,deviceScaleFactor:3,isMobile:true},seed:4553,epoch:'2026-12-10T04:00:00.000Z',clock:'controlled',readyBeforeBoot:true,bootMs:600,afterActionMs:160,settleAssets:true,network:{allowedHosts:[]},visualProfile:'balanced',comparison:{...defaultComparison}};
 const configPath=path.join(out,kind,'compare.json');await fs.writeFile(configPath,JSON.stringify(config,null,2));
 const app=await startServer({port:0,artifactsDir:path.join(out,kind,'reports')});
 try{
  await app.session.start(await loadConfig(configPath));
  await app.session.perform({type:'checkpoint',name:'initial'});
  for(let i=1;i<=2;i++){await app.session.perform({type:'tap',input:'touch',x:150,y:200});await app.session.perform({type:'checkpoint',name:'same-tap-'+i});}
  const checkpoints=app.session.checkpoints;
  const result={kind,packageVerification,visualProfile:config.visualProfile,maxDiffRatio:config.comparison.maxDiffRatio,passed:checkpoints.length===3&&checkpoints.every(c=>c.passed&&c.stateEqual===true&&c.runtimeErrors===0&&c.metrics.diffRatio<=config.comparison.maxDiffRatio),report:app.session.outputDir,checkpoints:checkpoints.map(c=>({name:c.name,diff:c.metrics.diffRatio,stateEqual:c.stateEqual,errors:c.runtimeErrors,passed:c.passed}))};
  results.push(result);console.log(JSON.stringify(result));
 }finally{await app.close();}
}
await fs.writeFile(path.join(out,'summary.json'),JSON.stringify(results,null,2));
process.exitCode=results.every(r=>r.passed)?0:1;
