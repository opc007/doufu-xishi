import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { cli, failure, isEntry } from './cli-result.mjs';
import { readArchive, extractArchive } from './safe-archive.mjs';

const TEXT_LIMIT = 2 * 1024 ** 2;
const IGNORED = new Set(['node_modules', '.git', '.cache', '__MACOSX']);
const important = name => /\.(?:html?|m?js|json)$/i.test(name);
function sourceFiles(root) {
  const records = [];
  let textBytes = 0;
  function walk(dir, prefix = '', depth = 0) {
    if (depth > 24) throw failure('INPUT_LIMIT', '项目目录层级过深，请提供具体作品子目录');
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (IGNORED.has(e.name) || e.name.startsWith('.')) continue;
      const name = prefix + e.name, file = path.join(dir, e.name);
      if (e.isSymbolicLink()) throw failure('UNSAFE_SOURCE', '来源包含符号链接，请提供独立真实文件：' + name);
      if (e.isDirectory()) walk(file, name + '/', depth + 1);
      else if (e.isFile()) {
        if (records.length >= 20000) throw failure('INPUT_LIMIT', '文件过多，请提供单个项目');
        const size = fs.statSync(file).size;
        if (important(name) && size <= TEXT_LIMIT && (textBytes += size) > 64 * 1024 ** 2) throw failure('INPUT_LIMIT','文本内容超过 64 MiB，请提供单个作品目录');
        records.push({ name, data: important(name) && size <= TEXT_LIMIT ? fs.readFileSync(file) : null, size });
      }
    }
  }
  walk(root);
  return records;
}
export function classify(records, selectedEntry) {
  const files = new Map(records.filter(r => !r.directory && !r.name.split('/').some(p => IGNORED.has(p) || p.startsWith('.'))).map(r => [r.name, r]));
  const text = n => (files.get(n)?.data?.length <= TEXT_LIMIT ? files.get(n).data.toString('utf8') : '');
  const json = n => { try { return JSON.parse(text(n)); } catch { return null; } };
  const native = [];
  for (const name of files.keys()) if (name.endsWith('project.config.json')) {
    const root = name.slice(0,-'project.config.json'.length), config = json(name);
    if (files.has(root + 'game.js') && files.has(root + 'game.json') && config) {
      const yoola = files.has(root + 'kwaiadapter.js') && (files.has(root + 'kwaiStandard/main.js') || files.has(root + 'kwaiStandard/core/kwai-ad-config.js'));
      native.push({ type: yoola ? 'yoola-project' : 'native-export', root, engine: config.engine_type || 'unknown', evidence: [name, root + 'game.js', root + 'game.json'] });
    }
  }
  if (native.length) {
    if (native.length > 1) return { kind: 'ambiguous', route: 'ask-project-root', candidates: native };
    return { kind: native[0].type, route: native[0].type === 'yoola-project' ? 'resume-yoola' : 'engine-adaptation', ...native[0], htmlConversionAllowed: false };
  }
  const engineEvidence = [];
  for (const name of files.keys()) {
    if (/(\.unityweb|\.loader\.js|(?:^|\/)(?:cocos|laya|egret)(?:[-./]|$))/i.test(name) ||
        /\bcreateUnityInstance\s*\(|\bcc\.game\.run\s*\(|\b(?:Laya\.init|egret\.runEgret)\s*\(|from\s*['"]cc['"]/.test(text(name))) engineEvidence.push(name);
  }
  if (engineEvidence.length) return { kind: 'engine-export', route: 'engine-adaptation', evidence: engineEvidence.slice(0,30), engine: 'requires-creator-confirmation', htmlConversionAllowed: false };
  // A native mini-game without project.config.json must not be mistaken for
  // an HTML game merely because it also has a browser preview.
  const nativeRoots = [...files.keys()].filter(n => n.endsWith('game.json') && files.has(n.slice(0,-9) + 'game.js'));
  if (nativeRoots.length) return { kind: 'native-export', route: 'engine-adaptation', evidence: nativeRoots, htmlConversionAllowed: false };
  const html = [...files.keys()].filter(n => /\.html?$/i.test(n) && /<(?:!doctype\s+html|html|body|canvas|script)\b/i.test(text(n)));
  const scripted = html.filter(n => /<script\b/i.test(text(n)));
  if (selectedEntry && !scripted.includes(selectedEntry)) throw failure('ENTRY_INVALID', '指定入口不是已检查到的可运行 HTML 入口');
  let entry = selectedEntry || (scripted.length === 1 ? scripted[0] : null);
  // Multiple HTML entries can be different games or reference/candidate
  // pairs. Do not silently pick index.html and migrate the wrong project.
  if (!entry && scripted.length > 1) return { kind: 'ambiguous', route: 'ask-html-entry', candidates: scripted, htmlConversionAllowed: false };
  if (entry) {
    const missingScripts = [];
    for (const m of text(entry).matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) {
      if (/^(?:[a-z]+:|\/\/)/i.test(m[1])) { missingScripts.push(m[1].split('?')[0]); continue; }
      const p = path.posix.normalize(path.posix.join(path.posix.dirname(entry), m[1].split(/[?#]/)[0]));
      if (!files.has(p)) missingScripts.push(m[1]);
    }
    return {
      kind: 'html', route: 'html-2-yoola', entry, htmlConversionAllowed: true,
      evidence: [entry, 'HTML 内存在实际脚本入口；未发现优先级更高的原生/引擎包特征'],
      requiresAdaptationReview: /type\s*=\s*["']module["']|\bgetContext\s*\(\s*["']webgl/i.test(text(entry)),
      missingScripts, readyForConversion: missingScripts.length === 0,
      note: '这里只判断项目格式，不代表玩法、兼容性或转换效果通过。'
    };
  }
  return { kind: html.length ? 'static-html' : 'unknown', route: 'request-source', evidence: html, htmlConversionAllowed: false, note: '请补充可运行的 HTML 入口、业务脚本及素材；只有截图/APK/孤立资源不能自动转换。' };
}
export function inspectInput(input, { output, entry } = {}) {
  if (!input) throw failure('ARGS', '请提供 --input 本地项目、HTML 文件或 ZIP');
  const source = fs.realpathSync(path.resolve(input)), stat = fs.statSync(source);
  let records, root, sourceSha256;
  if (stat.isFile() && /\.zip$/i.test(source)) {
    if (stat.size > 200 * 1024 ** 2) throw failure('INPUT_LIMIT', 'ZIP 超过 200 MiB，请缩小到单个作品源码');
    const bytes = fs.readFileSync(source);
    records = readArchive(bytes);
    sourceSha256 = createHash('sha256').update(bytes).digest('hex');
    root = output ? extractArchive(records, output) : null;
  } else {
    if (output) throw failure('ARGS', '--out 仅用于 ZIP 的独立安全解压，目录输入保持只读');
    root = stat.isDirectory() ? source : path.dirname(source);
    if (!stat.isDirectory() && !/\.html?$/i.test(source)) throw failure('UNSUPPORTED_SOURCE', '请提供项目目录、HTML 入口或 ZIP');
    records = sourceFiles(root);
    entry ??= stat.isFile() ? path.basename(source) : undefined;
  }
  const classification = classify(records, entry);
  return { sourceName: path.basename(source), sourceSha256, sourceRoot: root, fileCount: records.length, ...classification,
    inputPath: classification.entry && root ? path.join(root, classification.entry) : null, sourceExecuted: false };
}
if (isEntry(import.meta)) await cli(() => {
  const { values } = parseArgs({ options: { input: { type: 'string' }, out: { type: 'string' }, entry: { type: 'string' } } });
  return inspectInput(values.input, { output: values.out, entry: values.entry });
});
