import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const run=promisify(execFile),root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const directory=path.join(root,'.venv-fonts'),python=path.join(directory,process.platform==='win32'?'Scripts/python.exe':'bin/python');
const probe='import fontTools,brotli,zopfli,json;from importlib.metadata import version;print(json.dumps({"fonttools":fontTools.__version__,"brotli":brotli.__version__,"zopfli":version("zopfli")}))';
export async function ensureFontTools({check=false}={}){
 try{const p=JSON.parse((await run(python,['-c',probe])).stdout);if(p.fonttools==='4.60.2'&&p.brotli==='1.2.1'&&p.zopfli==='0.2.3.post1')return {ready:true,python,versions:p,installed:false};}catch{}
 if(check)return {ready:false,python,note:'Run setup.mjs to initialize the isolated, pinned font tools.'};
 let base;
 for(const [cmd,args]of [[process.env.HTML_TO_YOOLA_PYTHON,[]],['python3',[]],['python',[]],['py',['-3']]].filter(([cmd])=>cmd)){
  try{await run(cmd,[...args,'-c','import sys;assert sys.version_info>=(3,9)']);base={cmd,args};break;}catch{}
 }
 if(!base)throw Error('Python 3.9+ is required for native TTF conversion; install Python, then rerun setup.mjs. No global pip packages are modified.');
 if(!await fs.stat(python).catch(()=>null))await run(base.cmd,[...base.args,'-m','venv',directory]);
 await run(python,['-m','pip','install','--disable-pip-version-check','-r',path.join(root,'scripts/font-requirements.txt')],{maxBuffer:2*1024*1024});
 const versions=JSON.parse((await run(python,['-c',probe])).stdout);
 return {ready:true,python,versions,installed:true};
}
