// Normalize upstream CLIs and add metadata gates without weakening acceptance.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { cli, failure } from './cli-result.mjs';
import { initializeReport, writeReport, checkReportFiles, MIGRATION_NOTICE } from './creator-report.mjs';
import { inspectInput } from './project-intake.mjs';
import { readArchive } from './safe-archive.mjs';
import {browserCommands,browserEnvironment,requireBrowser} from './html/browser.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const htmlRoot = path.join(root, 'capabilities/html-2-yoola');
const [action, ...args] = process.argv.slice(2);
const opt = (argv,key) => argv.includes('--'+key) ? argv[argv.indexOf('--'+key)+1] : undefined;
function parseOutput(stdout) {
  try { return JSON.parse(stdout); } catch {}
  for (const line of stdout.trim().split('\n').reverse()) { try { return JSON.parse(line); } catch {} }
  const last = stdout.lastIndexOf('\n{');
  if (last >= 0) { try { return JSON.parse(stdout.slice(last+1)); } catch {} }
  throw failure('INVALID_TOOL_OUTPUT','工具未返回可解析结果，保留原始日志排查；不可宣称执行成功');
}
function run(script, argv, cwd = process.cwd(), env = process.env) {
  const result = spawnSync(process.execPath, [script,...argv], { cwd, env, encoding:'utf8', maxBuffer:16*1024**2, timeout:600000 });
  if (result.error) throw failure('DEPENDENCY_OR_RUNTIME', result.error.message);
  let data;
  try { data = parseOutput(result.stdout); }
  catch (e) { if (result.status === 0) throw e; }
  if (result.status !== 0 || data?.ok === false || data?.passed === false || data?.success === false || data?.ready === false) {
    throw failure(data?.error && /^[A-Z_]+$/.test(data.error) ? data.error : 'TOOL_FAILED', data?.msg || '子工具未通过，请先查错误处理说明', { result:data, stderr:result.stderr.slice(-6000), stdout: data ? undefined : result.stdout.slice(-6000) });
  }
  return data?.ok === true && data.data !== undefined ? data.data : data;
}
function assertReport(project) {
  const report = checkReportFiles(project,{stage:'upload'});
  if (!report.passed) throw failure('CREATOR_INFORMATION_REQUIRED','上传清单不完整或已过期，先更新项目信息并重新生成',report);
}
await cli(() => {
  const commands = {
    init:'scaffold-init.mjs', inspect:'project-intake.mjs', report:'creator-report.mjs',
    validate:'validate-package.mjs', pack:'build-zip.mjs', 'engine-detect':'engine-detect.mjs',
    'prepare-engine':'prepare-engine-package.mjs', 'check-update':'check-update.mjs'
  };
  if (Object.hasOwn(commands,action)) return run(path.join(root,'scripts',commands[action]),args);
  if (action !== 'html') throw failure('ARGS','用法：yoola.mjs init|inspect|report|validate|pack|engine-detect|prepare-engine|check-update|html');
  const [command,...argv] = args;
  const allowed = new Set([
    'setup','resolve-devkit','check-platform-update','start-conversion','build-native','export-engine',
    'compile-html','cdn-budget','audit-package','complete-conversion','build-upload','prepare-upload',
    'verify-acceptance','verify-performance','verify-native-ui','verify-generalization','verify-scroll-reuse',
    'compare-candidates','compare-render-work','prepare-fonts','bake-components','optimize-skins',
    'trace-startup-images','trace-text-widths','normalize-css-variables','render-audio-bank','fidelity'
  ]);
  if (!allowed.has(command)) throw failure('ARGS','未支持的内置 HTML 转换命令');
  if (command === 'setup') return run(path.join(root,'scripts/html/setup.mjs'),argv);
  const project = opt(argv,'project');
  let intake, manifest;
  if (command === 'start-conversion') {
    intake = inspectInput(argv[0]);
    if (!intake.htmlConversionAllowed || !intake.readyForConversion) throw failure('SOURCE_NOT_READY','先提供完整且入口明确的 HTML 项目；不要把原生/引擎预览壳当作 HTML 转换',intake);
    argv[0] = intake.inputPath;
  }
  if (command === 'export-engine') {
    const file = opt(argv,'config');
    if (!file) throw failure('ARGS','导出需提供 --config');
    manifest = JSON.parse(fs.readFileSync(file,'utf8'));
  }
  if (command === 'complete-conversion') {
    if (!project) throw failure('ARGS','最终迁移交付需提供 --project');
    assertReport(project);
  }
  if (command === 'build-upload' && argv.includes('--frozen')) throw failure('MIGRATION_GATE_REQUIRED','最终冻结包请运行 html complete-conversion，必须核对逐点验收与完整清单');
  const script = command === 'fidelity' ? 'lib/fidelity/cli.mjs' : 'scripts/'+command+'.mjs';
  let env=process.env;
  if(browserCommands.has(command)){
    env=browserEnvironment();
    requireBrowser(env);
  }
  const data = run(path.join(htmlRoot,script),argv,process.cwd(),env);
  if (command === 'start-conversion') return { ...data, intake, notice:MIGRATION_NOTICE, conversionComplete:false };
  if (command === 'export-engine') {
    const out = data.output;
    initializeReport(out,{method:'port',name:manifest.name,source:{format:'HTML',name:manifest.name,changes:'HTML 运行环境迁移至 Yoola；具体改造范围待按本次实际补齐'}});
    const report = writeReport(out,{stage:'draft'});
    return { ...data, creatorReport:{files:report.files,pending:report.warnings},notice:MIGRATION_NOTICE };
  }
  if (command === 'complete-conversion') {
    const files = new Map(readArchive(fs.readFileSync(data.archive)).map(r=>[r.name,r.data]));
    for (const name of ['creator-checklist.txt','creator-metadata.json']) {
      if (!files.get(name)?.equals(fs.readFileSync(path.join(project,'package',name)))) throw failure('ARCHIVE_REPORT_MISMATCH','终包根目录清单与当前工程不一致：'+name);
    }
    return { ...data,creatorReportVerified:true,notice:MIGRATION_NOTICE };
  }
  if (command === 'build-upload') return { ...data,developmentOnly:true,localAcceptancePassed:false };
  if (['verify-native-ui','verify-generalization','verify-scroll-reuse'].includes(command)) return { ...data,diagnosticOnly:true };
  return data;
});
