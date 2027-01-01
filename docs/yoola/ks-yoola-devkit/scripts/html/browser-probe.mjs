import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {htmlRoot} from './browser.mjs';
import {cli} from '../cli-result.mjs';

await cli(async()=>{
  const {chromium}=await import(pathToFileURL(path.join(htmlRoot,'node_modules/playwright/index.mjs')).href);
  let browser;
  try{
    browser=await chromium.launch({headless:true});
    const page=await browser.newPage();
    await page.setContent('<canvas width="2" height="2"></canvas>');
    if(!(await page.screenshot()).length)throw Error('无界面截图为空');
    return {ready:true,version:browser.version(),headless:true,systemBrowserFallback:false};
  }finally{await browser?.close();}
});
