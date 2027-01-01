#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { initializeReport, writeReport, skillVersion } from './creator-report.mjs';
import { failure } from './cli-result.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
try {
  const {values} = parseArgs({options:{drama:{type:'string'},name:{type:'string'},dir:{type:'string'},'creation-mode':{type:'string'}}});
  const {drama} = values;
  if (drama !== undefined && !['scratch','video'].includes(drama)) throw failure('ARGS','--drama 仅支持 scratch 或 video');
  const modes = {'1':'新做 - 有创意','2':'新做 - 无创意','3':'已有包体 - 做快手互动玩法适配','4':'引擎包 - 接快手 Yoola','5':'已有项目改造'};
  if (!values.name || !values.dir) throw failure('ARGS','用法：scaffold-init.mjs --name 作品名 --dir 独立目录 [--creation-mode 1|2|3|4|5]');
  if (values['creation-mode'] !== undefined && !Object.hasOwn(modes,values['creation-mode'])) throw failure('ARGS','--creation-mode 必须为 1、2、3、4 或 5');
  const dir = path.resolve(values.dir), packageDir = path.join(dir,'package'), contextFile = path.join(dir,'aigc-context.json');
  if (fs.existsSync(packageDir) || fs.existsSync(contextFile)) throw failure('OUTPUT_EXISTS','目标已有 package/ 或 aigc-context.json，拒绝覆盖；请选择独立新目录');
  const context = JSON.parse(fs.readFileSync(path.join(root,'config/aigc-context.template.json'),'utf8'));
  context.gameName = values.name;
  context.creationMode = modes[values['creation-mode']] || '';
  if (drama) Object.assign(context, {
    game_type:'video-adaptation', game_type_label:'互动剧游', dramaInput:drama,
    production_pipeline:drama === 'scratch' ? 'agw-video-adaptation-flash' : 'interactive-drama-production'
  });
  if (drama === 'scratch') {
    const docs = path.join(dir,'docs');
    fs.mkdirSync(docs,{recursive:true});
    for (const name of ['game-privacy.md','scaffold.md']) {
      const target = path.join(docs,name);
      if (!fs.existsSync(target)) fs.copyFileSync(path.join(root,'references/flash/references',name),target,fs.constants.COPYFILE_EXCL);
    }
  }
  fs.cpSync(path.join(root,'Template'),packageDir,{recursive:true});
  const projectConfigFile=path.join(packageDir,'project.config.json');
  const projectConfig=JSON.parse(fs.readFileSync(projectConfigFile,'utf8'));
  projectConfig.projectname=values.name;
  projectConfig.aigc_skill_version=skillVersion();
  projectConfig.appid='<APPID>';
  fs.writeFileSync(projectConfigFile,JSON.stringify(projectConfig,null,2)+'\n');
  fs.writeFileSync(contextFile,JSON.stringify(context,null,2)+'\n',{flag:'wx'});
  const projectFile = path.join(dir,'PROJECT.md');
  if (!fs.existsSync(projectFile)) fs.writeFileSync(projectFile,'# '+values.name+' — 项目上下文\n\n本项目的实际需求、进度与制作信息保存在 aigc-context.json。\n不覆盖已确认的作品名称、制作方式、素材、验收记录与自定义字段。\n',{flag:'wx'});
  initializeReport(dir);
  const report = writeReport(dir,{stage:'draft'});
  const data = {success:true,packageDir,contextFile,projectFile,checklistFile:path.join(packageDir,'creator-checklist.txt'),metadataFile:path.join(packageDir,'creator-metadata.json'),pendingInformation:report.warnings};
  console.log(JSON.stringify({...data,ok:true,data}));
} catch (error) {
  console.log(JSON.stringify({ok:false,success:false,error:error.code || 'INIT_FAILED',msg:error.message}));
  process.exitCode=1;
}
