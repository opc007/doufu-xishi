// The outer integration owns browser isolation; upstream files stay unchanged.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {failure} from '../cli-result.mjs';

export const skillRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
export const htmlRoot=path.join(skillRoot,'capabilities/html-2-yoola');
export const browserCommands=new Set(['fidelity','bake-components','prepare-fonts','trace-startup-images','trace-text-widths','render-audio-bank','verify-native-ui','verify-generalization','verify-scroll-reuse']);
export function browserEnvironment(base=process.env,root=skillRoot){
  if(base.LAB_BROWSER_CHANNEL&&!['chromium','chromium-headless-shell'].includes(base.LAB_BROWSER_CHANNEL))throw failure('BROWSER_POLICY','本入口只运行独立无界面浏览器；请移除本机浏览器 channel 设置');
  const cache=base.PLAYWRIGHT_BROWSERS_PATH&&base.PLAYWRIGHT_BROWSERS_PATH!=='0'?path.resolve(base.PLAYWRIGHT_BROWSERS_PATH):path.join(root,'.cache/playwright-browsers');
  const preload=pathToFileURL(path.join(root,'scripts/html/browser-guard.mjs')).href;
  return {...base,PLAYWRIGHT_BROWSERS_PATH:cache,LAB_BROWSER_CHANNEL:'chromium-headless-shell',NODE_OPTIONS:[base.NODE_OPTIONS,'--import='+JSON.stringify(preload)].filter(Boolean).join(' ')};
}
export function headlessExecutable(capability,cache,{platform=process.platform,arch=process.arch}={}){
  const file=path.join(capability,'node_modules/playwright-core/browsers.json');
  if(!fs.existsSync(file))throw failure('BROWSER_SETUP_REQUIRED','HTML 依赖未准备，请先运行 yoola.mjs html setup；不会调用本机 Chrome');
  const browser=JSON.parse(fs.readFileSync(file,'utf8')).browsers?.find(b=>b.name==='chromium-headless-shell');
  if(!browser||!/^\d+$/.test(browser.revision))throw failure('BROWSER_SETUP_REQUIRED','锁定的 Playwright 浏览器信息无效，请重新准备 HTML 依赖');
  const names={'darwin-arm64':'mac-arm64','darwin-x64':'mac-x64','linux-x64':'linux64','linux-arm64':'linux-arm64','win32-x64':'win64'};
  const host=names[platform+'-'+arch];
  if(!host)throw failure('BROWSER_SETUP_REQUIRED','当前系统未声明可用的无界面浏览器；不回退到桌面浏览器');
  return path.join(cache,'chromium_headless_shell-'+browser.revision,'chrome-headless-shell-'+host,'chrome-headless-shell'+(platform==='win32'?'.exe':''));
}
export function requireBrowser(env,capability=htmlRoot){
  const executable=headlessExecutable(capability,env.PLAYWRIGHT_BROWSERS_PATH);
  try{fs.accessSync(executable,fs.constants.X_OK);}catch{throw failure('BROWSER_SETUP_REQUIRED','专用无界面浏览器缺失，请先运行 yoola.mjs html setup；不会回退到本机 Chrome');}
  return fs.realpathSync(executable);
}
export function restrictedOptions(options={},executable){
  const reject=message=>{throw failure('BROWSER_POLICY',message);};
  if(options.headless===false)reject('不允许测试启动可见浏览器');
  if(options.channel&&!['chromium','chromium-headless-shell'].includes(options.channel))reject('不允许回退到本机浏览器');
  if(options.executablePath&&fs.realpathSync(options.executablePath)!==executable)reject('不允许使用独立缓存之外的浏览器程序');
  if(options.ignoreDefaultArgs===true||options.ignoreDefaultArgs?.some?.(arg=>/^--(?:headless|user-data-dir)/.test(arg)))reject('不允许移除无界面或隔离配置');
  if(options.args?.some(arg=>/^--(?:headless|user-data-dir|profile-directory|remote-debugging-port)(?:=|$)/.test(arg)))reject('不允许使用个人浏览器配置或外部调试端口');
  const result={...options,headless:true,executablePath:executable};
  delete result.channel;
  return result;
}
