import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {browserEnvironment,htmlRoot,requireBrowser,restrictedOptions} from './browser.mjs';
import {failure} from '../cli-result.mjs';

const env=browserEnvironment();
process.env.PLAYWRIGHT_BROWSERS_PATH=env.PLAYWRIGHT_BROWSERS_PATH;
process.env.LAB_BROWSER_CHANNEL='chromium-headless-shell';
const executable=requireBrowser(env);
const {chromium}=await import(pathToFileURL(path.join(htmlRoot,'node_modules/playwright/index.mjs')).href);
const launch=chromium.launch.bind(chromium);
chromium.launch=options=>launch(restrictedOptions(options,executable));
for(const name of ['launchPersistentContext','connect','connectOverCDP'])chromium[name]=async()=>{throw failure('BROWSER_POLICY','本地转换测试不连接已有浏览器，也不使用持久个人配置');};
