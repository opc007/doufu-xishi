import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {cli,failure} from '../cli-result.mjs';
import {browserEnvironment,headlessExecutable,htmlRoot,skillRoot} from './browser.mjs';

function run(script,args,env,{json=true}={}){
  const r=spawnSync(process.execPath,[script,...args],{cwd:htmlRoot,env,encoding:'utf8',timeout:300000,maxBuffer:16*1024**2});
  if(r.error||r.status!==0)throw failure('DEPENDENCY_OR_RUNTIME',r.error?.message||'HTML 环境准备失败，未启用本机浏览器',{stderr:r.stderr.slice(-5000),stdout:r.stdout.slice(-5000)});
  if(!json)return;
  const result=JSON.parse(r.stdout);
  if(result.ok===false||result.ready===false)throw failure('DEPENDENCY_OR_RUNTIME',result.msg||'HTML 环境仍缺依赖',result);
  return result.ok===true?result.data:result;
}
await cli(()=>{
  const args=process.argv.slice(2);
  if(args.some(arg=>!['--check','--skip-browser','--skip-fonts'].includes(arg)))throw failure('ARGS','html setup 支持 --check、--skip-browser、--skip-fonts');
  const env=browserEnvironment();
  // Dependency and font setup must never probe the user's Chrome first.
  const dependencyEnv={...process.env,PLAYWRIGHT_BROWSERS_PATH:env.PLAYWRIGHT_BROWSERS_PATH,HTML_TO_YOOLA_NPM_REGISTRY:process.env.HTML_TO_YOOLA_NPM_REGISTRY||'https://npm.corp.kuaishou.com/'};
  const base=run(path.join(htmlRoot,'scripts/setup.mjs'),[...new Set([...args,'--skip-browser'])],dependencyEnv);
  if(args.includes('--skip-browser'))return {...base,browserPolicy:'headless-shell-only',systemBrowserFallback:false,note:'按参数跳过浏览器检查；此结果不表示画面回放已就绪。'};
  const executable=headlessExecutable(htmlRoot,env.PLAYWRIGHT_BROWSERS_PATH);
  let installedBrowser=false;
  if(!fs.existsSync(executable)){
    if(args.includes('--check'))throw failure('BROWSER_SETUP_REQUIRED','专用无界面浏览器未安装，请运行 html setup；不会调用本机 Chrome');
    run(path.join(htmlRoot,'node_modules/playwright/cli.js'),['install','chromium','--only-shell'],dependencyEnv,{json:false});
    installedBrowser=true;
  }
  const browser=run(path.join(skillRoot,'scripts/html/browser-probe.mjs'),[],env);
  return {...base,ready:true,browser:true,browserSkipped:false,browserErrors:[],browserVersion:browser.version,installedBrowser,browserPolicy:'headless-shell-only',systemBrowserFallback:false,note:'已按指定范围检查 HTML 环境与独立无界面浏览器；fonts.skipped 明示跳过的字体检查。缺失或启动失败时停止，不调用本机 Chrome。'};
});
