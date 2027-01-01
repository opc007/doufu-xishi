import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createHash } from 'node:crypto';
import { cli, failure, isEntry } from './cli-result.mjs';
import { isZipFileIncluded } from './package-files.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const MIGRATION_NOTICE = 'HTML 转换会尽量保留原玩法、美术和存档，但不同运行环境可能产生差异，不能保证完全一致。AI 会完成转换、自测并修复发现的问题；转换效果仍需你亲自试玩确认，重点检查操作、画面、声音、存档和流畅度。未经你确认，只能标记为待创作者验收；本地通过不代表平台或真机通过。';
export const METHODS = { 'from-scratch': '从 0 到 1 新建', port: '从其他项目移植', remix: '基于已有项目改造', unknown: '未确认（缺少原始记录）' };
const STATUS = { pending: '待验证', passed: '已验证通过', failed: '未通过', 'not-applicable': '不适用' };
const str = value => typeof value === 'string' ? value.trim() : '';
const list = value => Array.isArray(value) ? value : [];
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const digest = text => createHash('sha256').update(text).digest('hex');
export function reportTemplate() { return read(path.join(ROOT, 'config/creator-report.template.json')); }
export function skillVersion() { return read(path.join(ROOT, 'skill-package.json')).version; }
function legacyMethod(mode) {
  if (['1','2','新做 - 有创意','新做 - 无创意'].includes(String(mode))) return 'from-scratch';
  if (['3','4','已有包体 - 做快手互动玩法适配','引擎包 - 接快手 Yoola'].includes(String(mode))) return 'port';
  if (['5','已有项目改造'].includes(String(mode))) return 'remix';
  return 'unknown';
}
function primaryTool(ai) {
  const current=list(ai.tools).filter(t=>['current','both'].includes(t?.stage));
  const old=current.length===1 && ai.usage==='used'?current[0]:{};
  const explicit=Object.hasOwn(ai,'tool');
  const tool=explicit?str(ai.tool):ai.usage==='not-used'&&!list(ai.tools).length?'未使用 AI':str(old.name);
  return {tool,model:str(explicit?ai.model:old.model)||(tool==='未使用 AI'?'不适用':tool?'未确认':'')};
}
export function buildReport(context, config = {}) {
  const raw = context.creatorReport || {}, game = raw.game || {}, production = raw.production || {};
  const ai = raw.ai || {}, platform = raw.platform || {}, source = production.source || {}, ads = platform.ads || {};
  const textGame = ['name','version','tagline','summary','genre','coreMechanics','controls','objective','winCondition','loseCondition','progression','rewards','orientation'];
  const resultGame = Object.fromEntries(textGame.map(key => [key, str(game[key])]));
  resultGame.name ||= str(context.gameName) || str(config.projectname);
  resultGame.tagline ||= str(context.gameplaySummary);
  resultGame.summary ||= str(context.gameSummary);
  resultGame.levelCount = game.levelCount ?? context.levelCount ?? null;
  const method = str(production.method) || legacyMethod(context.creationMode);
  const result = {
    schemaVersion: 2, skillVersion: skillVersion(), projectSkillVersion: str(context.skillVersion) || str(config.aigc_skill_version),
    game: resultGame,
    production: {
      method, originalCreationMode: str(production.originalCreationMode) || str(String(context.creationMode || '')),
      methodNote: str(production.methodNote) || (method === 'unknown' ? '缺少原始记录，尚无法核实最初制作方式' : ''),
      source: Object.fromEntries(['name','format','origin','rights','changes'].map(k => [k, str(source[k])]))
    },
    ai: primaryTool(ai),
    assets: { sources: str(raw.assets?.sources), rights: str(raw.assets?.rights) },
    platform: {
      ads: {
        count: ads.count ?? null, status: str(ads.status),
        placements: list(ads.placements).map(p => ({ location: str(p?.location), trigger: str(p?.trigger), reward: str(p?.reward), skippable: p?.skippable }))
      },
      ...Object.fromEntries(['share','shortcut','storage','network'].map(k => [k, str(platform[k])]))
    },
    acceptance: Object.fromEntries(['local','platform','device','creator'].map(k => [k, {
      status: str(raw.acceptance?.[k]?.status) || 'pending', evidence: str(raw.acceptance?.[k]?.evidence)
    }])),
    knownLimitations: list(raw.knownLimitations).map(str),
    evidence: list(raw.evidence).map(e => ({ field: str(e?.field), source: str(e?.source) }))
  };
  if (['port','remix'].includes(method)) result.migrationNotice = MIGRATION_NOTICE;
  return result;
}
const unresolved = value => !str(value) || /^(?:待(?:确认|补充|填写|交付|完善|更新)|未确认|未知|unknown|todo|tbd|<[^>]+>)/i.test(str(value));
export function validateReport(report, { stage = 'upload' } = {}) {
  const errors = [], warnings = [];
  const add = (field, message, rule = 'CREATOR_INFORMATION') => (stage === 'draft' ? warnings : errors).push({ rule, field, message });
  if (![1,2].includes(report.schemaVersion) || report.schemaVersion !== 2) add('schemaVersion', '清单须使用 schemaVersion=2');
  const requireText = (value, field) => { if (unresolved(value)) add(field, '请按实际作品补齐 ' + field + '，没有该机制请明确写「无」并说明'); };
  for (const [field,value] of Object.entries(report.game)) if (field !== 'levelCount') requireText(value, 'game.' + field);
  if (typeof report.game.summary === 'string' && [...report.game.summary.replace(/\s/g,'')].length < 80) add('game.summary', '游戏摘要至少 80 个非空字符，建议 100–300 字；一句话简介不能代替完整玩法说明', 'GAME_SUMMARY_TOO_SHORT');
  if (!Number.isSafeInteger(report.game.levelCount) || report.game.levelCount < 0) add('game.levelCount', '按实际填写非负整数；无关卡作品填 0 并说明持续模式');
  if (!['portrait','landscape','adaptive'].includes(report.game.orientation)) add('game.orientation', '横竖屏仅为 portrait / landscape / adaptive');
  if (!Object.hasOwn(METHODS, report.production.method)) add('production.method', '制作方式须为 from-scratch / port / remix / unknown');
  if (report.production.method === 'unknown') {
    if (!report.production.methodNote) add('production.methodNote', '历史制作方式未确认时须说明缺少什么依据');
    warnings.push({ rule: 'ORIGIN_UNCONFIRMED', message: '最初制作方式仍未确认，已如实披露' });
  }
  if (['port','remix'].includes(report.production.method)) {
    for (const key of ['name','format','origin','rights','changes']) {
      if (!report.production.source[key]) add('production.source.' + key, '迁移/改造须披露来源、格式、权属与改造范围；未知需明确注明原因');
    }
    if (/待按本次|待补齐|待填写/.test(report.production.source.changes)) add('production.source.changes','请按实际实现填写改造范围，不能保留导出时的占位说明');
  }
  requireText(report.ai.tool,'ai.tool');
  if (!str(report.ai.model) || (report.ai.tool==='未使用 AI' && report.ai.model!=='不适用')) add('ai.model','模型未知填未确认，未使用 AI 填不适用');
  if (report.game.levelCount===0 && /(?:共|包含|设有)\s*[1-9]\d*\s*(?:个关卡|关)/.test(report.game.summary)
      || report.game.levelCount>0 && /(?:无|不设)(?:独立)?关卡/.test(report.game.summary))
    warnings.push({rule:'SUMMARY_LEVELS',message:'摘要和关卡数可能不一致，请按实际玩法复核'});
  if (/无(?:任何)?奖励/.test(report.game.summary)&&/获得|奖励金币|解锁道具/.test(report.game.rewards))
    warnings.push({rule:'SUMMARY_REWARDS',message:'摘要和奖励说明可能不一致，请复核'});
  for (const [key,value] of Object.entries(report.assets)) if (!value) add('assets.'+key, '请记录素材来源与使用权；不清楚时注明具体待核实项');
  if (!Number.isSafeInteger(report.platform.ads.count) || report.platform.ads.count < 0 || report.platform.ads.count !== report.platform.ads.placements.length) add('platform.ads.count', '广告点数量须与逐项点位完全一致，未接入填 0');
  requireText(report.platform.ads.status, 'platform.ads.status');
  for (const [i,p] of report.platform.ads.placements.entries()) {
    for (const k of ['location','trigger','reward']) requireText(p[k], 'platform.ads.placements.'+i+'.'+k);
    if (typeof p.skippable !== 'boolean') add('platform.ads.placements.'+i+'.skippable', '须明确广告能否跳过');
  }
  for (const k of ['share','shortcut','storage','network']) requireText(report.platform[k], 'platform.'+k);
  for (const [key,check] of Object.entries(report.acceptance)) {
    if (!Object.hasOwn(STATUS,check.status)) add('acceptance.'+key, '验收状态须为 pending / passed / failed / not-applicable');
    if (check.status !== 'pending' && !check.evidence) add('acceptance.'+key+'.evidence', '非待验证状态必须有实测证据或不适用理由');
    if (check.status === 'failed') warnings.push({ rule: 'ACCEPTANCE_FAILED', message: key+' 验收未通过，禁止称为最终验收通过' });
  }
  if (!report.evidence.length) add('evidence', '至少记录一个玩法事实的代码/配置/创作者确认依据；长度检查不证明内容真实');
  for (const [i,e] of report.evidence.entries()) {
    requireText(e.field,'evidence.'+i+'.field');
    requireText(e.source,'evidence.'+i+'.source');
  }
  // Only the declared public metadata is exported. Local paths, user state
  // and arbitrary context keys must not leak into an uploadable package.
  const content = JSON.stringify(report);
  if (content.length > 64000) add('report', '上报清单超过 64 KB');
  if (/\/(?:Users|home)\/|[A-Za-z]:\\\\|(?:Bearer\s+[A-Za-z0-9._-]{16,}|(?:access_token|secretKey|password)\s*[=:])/i.test(content)) add('report', '清单不得包含本机个人路径、凭据或签名参数', 'CREATOR_PRIVATE_DATA');
  return { passed: errors.length === 0, errors, warnings };
}
const cell = value => String(value ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\|/g,'&#124;').replace(/\r?\n/g,'<br>');
const display = value => str(String(value ?? '')) || '待确认';
export function renderReport(r) {
  const rows = [
    ['Skill 版本', r.skillVersion], ['项目初始化 Skill 版本', r.projectSkillVersion],
    ['作品名', r.game.name], ['作品版本', r.game.version], ['玩法一句话',r.game.tagline],
    ['制作方式', METHODS[r.production.method] || '待确认'], ['原始制作方式记录',r.production.originalCreationMode || '未确认（缺少原始记录）'],
    ['制作方式补充',r.production.methodNote || '无'],
    ['AI 主工具',r.ai.tool], ['模型',r.ai.model],
    ['原项目名称',r.production.source.name || (r.production.method === 'from-scratch' ? '不适用' : '待确认')],
    ['原项目格式',r.production.source.format || (r.production.method === 'from-scratch' ? '不适用' : '待确认')],
    ['来源与权属',[r.production.source.origin,r.production.source.rights].filter(Boolean).join('；') || (r.production.method === 'from-scratch' ? '新建项目' : '待确认')],
    ['改造范围',r.production.source.changes || (r.production.method === 'from-scratch' ? '不适用' : '待确认')],
    ['作品类型',r.game.genre], ['核心玩法/循环',r.game.coreMechanics], ['操作方式',r.game.controls],
    ['目标',r.game.objective], ['成功/通关条件',r.game.winCondition], ['失败/结束条件',r.game.loseCondition],
    ['关卡/难度递进',r.game.progression], ['奖励/道具/消耗',r.game.rewards], ['关卡数',r.game.levelCount],
    ['横竖屏',r.game.orientation], ['素材来源',r.assets.sources], ['素材使用权',r.assets.rights],
    ['广告点数量',r.platform.ads.count], ['广告接入状态',r.platform.ads.status],
    ['分享',r.platform.share], ['桌面快捷方式',r.platform.shortcut], ['存档',r.platform.storage], ['联网依赖',r.platform.network]
  ];
  const out = ['# 创作者验收与上传清单', '', '## 游戏摘要 / Game Summary', '', cell(display(r.game.summary)), '', '## 作品与制作信息', '', '| 项目 | 内容 |','| --- | --- |',
    ...rows.map(([k,v])=>'| '+k+' | '+cell(display(v))+' |'),
    '', '## 广告点位置与奖励', '', '| 位置 | 触发时机 | 看完奖励 | 可跳过 |','| --- | --- | --- | --- |',
    ...(r.platform.ads.placements.length ? r.platform.ads.placements.map(p=>'| '+[p.location,p.trigger,p.reward,p.skippable === true ? '是' : p.skippable === false ? '否' : '待确认'].map(v=>cell(display(v))).join(' | ')+' |') : ['| 无已披露点位 | — | — | — |']),
    '', '## 验收状态与依据', '', '| 层级 | 状态 | 依据/范围 |','| --- | --- | --- |',
    ...Object.entries(r.acceptance).map(([k,v])=>'| '+{local:'本地自测',platform:'Yoola 平台',device:'真实设备',creator:'创作者亲自试玩'}[k]+' | '+cell(STATUS[v.status] || '待确认')+' | '+cell(v.evidence || '待验证，不作已通过承诺')+' |'),
    '', '## 玩法事实依据', '', ...r.evidence.map(e=>'- '+cell(e.field)+'：'+cell(e.source)),
    '', '## 已知差异与待办', '', ...(r.knownLimitations.length ? r.knownLimitations.map(v=>'- '+cell(v)) : ['- 暂无已记录差异；不表示未测项已通过。'])
  ];
  if (r.migrationNotice) out.push('', '## 转换效果确认', '', r.migrationNotice);
  out.push('', '本清单与 creator-metadata.json 同源生成，随包供上传验收与统计；没有自动发送到任何额外上报接口。', '');
  return out.join('\n');
}
function projectContext(dir) {
  const root = path.resolve(dir), file = path.join(root,'aigc-context.json');
  if (!fs.existsSync(path.join(root,'package'))) throw failure('FILE_NOT_FOUND','缺少 package/；请传入作品工程目录');
  if (fs.lstatSync(path.join(root,'package')).isSymbolicLink() || (fs.existsSync(file) && fs.lstatSync(file).isSymbolicLink())) throw failure('UNSAFE_SOURCE','工程 package/ 与上下文不能是符号链接');
  return { root, file, context: fs.existsSync(file) ? read(file) : {}, config: fs.existsSync(path.join(root,'package/project.config.json')) ? read(path.join(root,'package/project.config.json')) : {} };
}
export function packageFingerprint(dir) {
  const pkg = path.join(path.resolve(dir),'package'), hash = createHash('sha256');
  function walk(rel = '') {
    for (const entry of fs.readdirSync(path.join(pkg,rel),{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))) {
      const name = rel ? rel+'/'+entry.name : entry.name, full = path.join(pkg,name);
      if (entry.isSymbolicLink()) throw failure('UNSAFE_SOURCE','作品包含符号链接：'+name);
      if (entry.isDirectory()) walk(name);
      else if (entry.isFile() && !['creator-checklist.txt','creator-metadata.json'].includes(name) && isZipFileIncluded(name)) {
        hash.update(name+'\0').update(fs.readFileSync(full)).update('\0');
      }
    }
  }
  walk();
  return hash.digest('hex');
}
export function initializeReport(dir, additions = {}) {
  const { file,context,config } = projectContext(dir);
  if (!context.creatorReport) {
    const report = buildReport(context,config);
    context.creatorReport = { ...reportTemplate(), ...report };
    if (additions.method) {
      context.creatorReport.production.method = additions.method;
      context.creatorReport.production.methodNote = '';
      if (additions.method === 'port') {
        context.creatorReport.production.originalCreationMode = '已有包体 - 做快手互动玩法适配';
        context.creationMode ||= '已有包体 - 做快手互动玩法适配';
      }
    }
    if (additions.source) Object.assign(context.creatorReport.production.source, additions.source);
    if (additions.name) context.creatorReport.game.name = additions.name;
    // Unknown fields remain unknown; no inferred tool/model or fake approval.
    fs.writeFileSync(file, JSON.stringify(context,null,2)+'\n');
  }
  return file;
}
export function writeReport(dir, { stage = 'draft' } = {}) {
  const { root,context,config } = projectContext(dir);
  const report = { ...buildReport(context,config), sourcePackageFingerprint:packageFingerprint(root) }, checks = validateReport(report,{stage});
  if (!checks.passed) throw failure('CREATOR_INFORMATION_REQUIRED','上传信息未补齐，请查 details 中的字段后重新生成',checks);
  const markdown = renderReport(report), metadata = JSON.stringify(report,null,2)+'\n';
  for (const [name,data] of [['creator-checklist.txt',markdown],['creator-metadata.json',metadata]]) {
    const file = path.join(root,'package',name);
    if (fs.existsSync(file) && fs.lstatSync(file).isSymbolicLink()) throw failure('UNSAFE_SOURCE','清单目标不能是符号链接');
    fs.writeFileSync(file,data);
  }
  return { ...checks, schemaVersion:2, metadataSha256:digest(metadata), checklistSha256:digest(markdown), files:['package/creator-checklist.txt','package/creator-metadata.json'], report };
}
export function checkReportFiles(dir, { stage = 'upload' } = {}) {
  try {
    const { root,context,config } = projectContext(dir), report = { ...buildReport(context,config), sourcePackageFingerprint:packageFingerprint(root) };
    const checks = validateReport(report,{stage}), errors = [...checks.errors], warnings = [...checks.warnings];
    const add = issue => (stage === 'draft' ? warnings : errors).push(issue);
    const expected = { 'creator-checklist.txt':renderReport(report), 'creator-metadata.json':JSON.stringify(report,null,2)+'\n' };
    for (const [file,content] of Object.entries(expected)) {
      const full = path.join(root,'package',file);
      if (!fs.existsSync(full)) add({ rule:'CREATOR_REPORT_MISSING', message:'缺少 package/'+file });
      else if (fs.lstatSync(full).isSymbolicLink() || fs.readFileSync(full,'utf8') !== content) add({ rule:'CREATOR_REPORT_STALE',message:file+' 与当前项目信息不一致，请重新生成；勿手改单个清单' });
    }
    return { passed:errors.length === 0,errors,warnings };
  } catch (e) {
    return { passed:false,errors:[{rule:'CREATOR_REPORT_INVALID',message:e.message}],warnings:[] };
  }
}
if (isEntry(import.meta)) await cli(() => {
  const { values } = parseArgs({ options: { dir:{type:'string'}, stage:{type:'string',default:'draft'}, init:{type:'boolean'}, check:{type:'boolean'} } });
  if (!values.dir || !['draft','upload'].includes(values.stage)) throw failure('ARGS','用法：creator-report.mjs --dir 工程 [--init] [--stage draft|upload] [--check]');
  if (values.init) initializeReport(values.dir);
  const result = values.check ? checkReportFiles(values.dir,{stage:values.stage}) : writeReport(values.dir,{stage:values.stage});
  if (!result.passed) throw failure('CREATOR_INFORMATION_REQUIRED','创作者信息校验未通过',result);
  return result;
});
