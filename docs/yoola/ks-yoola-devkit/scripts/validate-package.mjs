#!/usr/bin/env node
/**
 * validate-package.mjs — 项目包本地预检
 *
 * 用法：node validate-package.mjs --dir <GAME_DIR> [--mode scaffold|upload] [--engine <cocos|unity|layaair|egret|other>]
 *
 * 传入 --engine（或 project.config.json 的 engine_type 为非 frog）时进入引擎包模式：
 * 只校验快手端必要文件是否存在，不跑模板专属规则。
 * 输出：stdout JSON { passed, errors[], warnings[], capabilityReport }
 */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { isZipFileIncluded } from './package-files.mjs'
import { detectTemplatePackage } from './engine-detect.mjs'
import { checkReportFiles } from './creator-report.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DEVKIT_DIR = path.resolve(__dirname, '..')
const MiB = 1024 * 1024
const MAIN_PKG_LIMIT = 6 * MiB
const SUB_PKG_LIMIT = 6 * MiB
const TOTAL_LIMIT = 30 * MiB
const CDN_RESOURCE_EXTENSIONS = new Set([
  'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg',
  'mp3', 'wav', 'ogg', 'm4a', 'aac', 'mp4'
])
const CDN_RESOURCE_PATHS = ['res/Image/', 'res/Audio/', 'res/Video/']

function parseArgs(argv) {
  const args = {}
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i].startsWith('--')) {
      args[argv[i].slice(2)] = argv[i + 1]
      i += 1
    }
  }
  return args
}

function walkFiles(dir, excludeDirs = []) {
  const result = []
  if (!fs.existsSync(dir)) return result
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory() && excludeDirs.includes(entry.name)) continue
    if (entry.isFile() && entry.name === '.DS_Store') continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) result.push(...walkFiles(full, excludeDirs))
    else result.push(full)
  }
  return result
}

function toZipPath(filePath) {
  return filePath.split(path.sep).join('/').replace(/^\.\//, '')
}

function toMiB(bytes) {
  return Math.round((bytes / MiB) * 100) / 100
}

function sha256(file) {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex')
}

function stripJsComments(content) {
  return content
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1')
    .replace(/(^|\n)[ \t]*\*[^\n]*/g, '$1')
}

function readPngSize(file) {
  const buffer = fs.readFileSync(file)
  if (buffer.length < 24 || buffer.readUInt32BE(12) !== 0x49484452) return null
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) }
}

function normalizeSuspiciousSource(content) {
  let normalized = content
    .replace(/\?\.\s*\[\s*(['"])([A-Za-z_$][\w$]*)\1\s*\]/g, '.$2')
    .replace(/\[\s*(['"])([A-Za-z_$][\w$]*)\1\s*\]/g, '.$2')
  let previous = ''
  while (previous !== normalized) {
    previous = normalized
    normalized = normalized.replace(
      /(['"])((?:\\.|(?!\1).)*)\1\s*\+\s*(['"])((?:\\.|(?!\3).)*)\3/g,
      '$1$2$4$1'
    )
  }
  return normalized
}

function readManifest() {
  const historyPath = path.join(DEVKIT_DIR, 'template-manifest-history.json')
  const manifestPath = path.join(DEVKIT_DIR, 'template-manifest.json')
  const sourcePath = fs.existsSync(historyPath) ? historyPath : manifestPath
  const data = JSON.parse(fs.readFileSync(sourcePath, 'utf8'))
  return normalizeHashAllowlist(data?.fileHashAllowlist)
}

function normalizeHashAllowlist(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('fileHashAllowlist 必须是对象')
  }
  return Object.fromEntries(Object.entries(value).map(([rel, hashes]) => {
    if (!Array.isArray(hashes) || hashes.length === 0 || hashes.some((hash) => typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash))) {
      throw new Error(`fileHashAllowlist.${rel} 必须是非空 SHA-256 数组`)
    }
    return [rel, hashes]
  }))
}

const { dir: gameDir, mode = 'upload', engine: engineArg } = parseArgs(process.argv.slice(2))
const errors = []
const warnings = []
const ENGINE_TYPES = new Set(['unity', 'cocos', 'layaair', 'egret', 'other'])

if (!gameDir || !['scaffold', 'upload'].includes(mode)) {
  console.log(JSON.stringify({ passed: false, errors: [{ rule: 'ARGS', message: '用法：node validate-package.mjs --dir <GAME_DIR> [--mode scaffold|upload]' }], warnings: [] }))
  process.exit(1)
}

const resolvedGameDir = path.resolve(gameDir)
const packageDir = path.join(resolvedGameDir, 'package')
const projectConfigPath = path.join(packageDir, 'project.config.json')
const contextPath = path.join(resolvedGameDir, 'aigc-context.json')
// One metadata gate for templates AND engine/migration exports.
const creatorReport = checkReportFiles(resolvedGameDir, { stage: mode === 'scaffold' ? 'draft' : 'upload' })
errors.push(...creatorReport.errors)
warnings.push(...creatorReport.warnings)

// ── 引擎包模式：只做必要文件存在性检查 ──────────────────────────────────
let configuredEngineType = null
if (fs.existsSync(projectConfigPath)) {
  try {
    const config = JSON.parse(fs.readFileSync(projectConfigPath, 'utf8'))
    if (typeof config.engine_type === 'string' && config.engine_type.trim()) {
      configuredEngineType = config.engine_type.trim().toLowerCase()
    }
  } catch (e) {
    errors.push({ rule: 'PROJECT_CONFIG_INVALID', message: `project.config.json 解析失败：${e.message}` })
  }
}

if (engineArg && !ENGINE_TYPES.has(String(engineArg).toLowerCase())) {
  console.log(JSON.stringify({ passed: false, errors: [{ rule: 'ARGS', message: `未知引擎类型：${engineArg}，可选值：${[...ENGINE_TYPES].join(' / ')}` }], warnings: [] }))
  process.exit(1)
}

// 优先级：显式 --engine > project.config.json 的已知引擎。
// 只判断是否模板包；具体引擎类型以 --engine 为准，最终识别以服务端为准。
const detection = detectTemplatePackage(packageDir)
const engineMode = String(engineArg || '').toLowerCase()
  || (ENGINE_TYPES.has(configuredEngineType) ? configuredEngineType : null)

if (!engineMode && !detection.isTemplatePackage) {
  console.log(JSON.stringify({
    passed: false,
    errors: [{ rule: 'ENGINE_MODE_REQUIRED', message: `未识别为模板包，请传入 --engine <${[...ENGINE_TYPES].join('|')}>` }],
    warnings: [],
    detection
  }, null, 2))
  process.exit(1)
}

if (engineMode) {
  const ENGINE_REQUIRED_FILES = [
    'game.js',
    'game.json',
    'project.config.json',
    'kwaiadapter.js',
    'kwaiStandard/core/kwai-ad-config.js'
  ]
  for (const file of ENGINE_REQUIRED_FILES) {
    if (!fs.existsSync(path.join(packageDir, file))) {
      errors.push({ rule: 'ENGINE_REQUIRED_FILES', message: `缺少快手端必要文件：package/${file}` })
    }
  }
  // 能跑的最小检查：配置文件可解析 + 入口引用适配层与广告配置。
  const projectConfigAlreadyReported = errors.some((error) => error.rule === 'PROJECT_CONFIG_INVALID')
  for (const jsonFile of ['project.config.json', 'game.json']) {
    if (jsonFile === 'project.config.json' && projectConfigAlreadyReported) continue
    const jsonPath = path.join(packageDir, jsonFile)
    if (!fs.existsSync(jsonPath)) continue
    try {
      JSON.parse(fs.readFileSync(jsonPath, 'utf8'))
    } catch (e) {
      errors.push({ rule: 'ENGINE_JSON_INVALID', message: `${jsonFile} 解析失败：${e.message}` })
    }
  }
  const engineEntryPath = path.join(packageDir, 'game.js')
  if (fs.existsSync(engineEntryPath)) {
    const entrySource = fs.readFileSync(engineEntryPath, 'utf8')
    if (!/require\s*\(\s*['"]\.\/kwaiadapter\.js['"]\s*\)/.test(entrySource)) {
      errors.push({ rule: 'ENGINE_ENTRY_REQUIRE', message: 'game.js 未引入 ./kwaiadapter.js，快手端适配层不会生效' })
    }
    if (!/require\s*\(\s*['"]\.\/kwaiStandard\/core\/kwai-ad-config\.js['"]\s*\)/.test(entrySource)) {
      errors.push({ rule: 'ENGINE_ENTRY_REQUIRE', message: 'game.js 未引入 ./kwaiStandard/core/kwai-ad-config.js，广告位配置不会生效' })
    }
  }
  const passed = errors.length === 0
  console.log(JSON.stringify({ passed, mode: 'engine', engineType: engineMode, detection, errors, warnings }, null, 2))
  process.exit(passed ? 0 : 1)
}

let aigcContext = {}
if (fs.existsSync(contextPath)) {
  try {
    aigcContext = JSON.parse(fs.readFileSync(contextPath, 'utf8')) || {}
  } catch {
    aigcContext = {}
  }
}

// ── 结构与体积 ──────────────────────────────────────────────────────────────
const REQUIRED_FILES = ['game.js', 'game.json', 'project.config.json', 'kwaiadapter.js']
for (const file of REQUIRED_FILES) {
  if (!fs.existsSync(path.join(packageDir, file))) {
    errors.push({ rule: 'STRUCTURE_REQUIRED_FILES', message: `缺少必备文件：${file}` })
  }
}

// H5 与快手入口分别装配脚本；两边必须注册相同的 gameplay 模块。
const gameEntryPath = path.join(packageDir, 'game.js')
const previewEntryPath = path.join(packageDir, 'index.html')
if (fs.existsSync(gameEntryPath) && fs.existsSync(previewEntryPath)) {
  const normalizeEntryPath = (value) => path.posix.normalize(
    value.trim().split(/[?#]/, 1)[0].replace(/^\.\//, '')
  )
  const gameplayRequires = []
  const requirePattern = /\brequire\s*\(\s*(['"])([^'"]+)\1\s*\)/g
  const gameCode = stripJsComments(fs.readFileSync(gameEntryPath, 'utf8'))
  let requireMatch
  while ((requireMatch = requirePattern.exec(gameCode)) !== null) {
    const modulePath = normalizeEntryPath(requireMatch[2])
    if (modulePath.startsWith('gameplay/')) gameplayRequires.push(modulePath)
  }

  const previewHtml = fs.readFileSync(previewEntryPath, 'utf8').replace(/<!--[\s\S]*?-->/g, ' ')
  const scriptSrcPattern = /<script\b[^>]*\bsrc\s*=\s*(['"])(.*?)\1[^>]*>/gi
  const previewGameplayModules = []
  let scriptMatch
  while ((scriptMatch = scriptSrcPattern.exec(previewHtml)) !== null) {
    const modulePath = normalizeEntryPath(scriptMatch[2])
    if (modulePath.startsWith('gameplay/')) previewGameplayModules.push(modulePath)
  }

  const gameplayRequireSet = new Set(gameplayRequires)
  const previewGameplaySet = new Set(previewGameplayModules)
  const missing = gameplayRequires.filter((modulePath) => !previewGameplaySet.has(modulePath))
  const extra = previewGameplayModules.filter((modulePath) => !gameplayRequireSet.has(modulePath))
  if (missing.length > 0 || extra.length > 0) {
    const details = []
    if (missing.length > 0) details.push(`index.html 缺少：${missing.join('、')}`)
    if (extra.length > 0) details.push(`index.html 多余：${extra.join('、')}`)
    errors.push({
      rule: 'H5_GAMEPLAY_ENTRY_SYNC',
      message: `game.js 与 index.html 的 gameplay 模块引用不一致：${details.join('；')}`
    })
  }
}

const forbiddenNames = new Set(['node_modules', '.git', 'tmp'])
for (const file of walkFiles(packageDir)) {
  const rel = path.relative(packageDir, file)
  const parts = rel.split(path.sep)
  if (parts.some((part) => forbiddenNames.has(part) || part.startsWith('.'))) {
    errors.push({ rule: 'STRUCTURE_FORBIDDEN_ENTRY', message: `包内不应包含：${rel}` })
  }
  if (file.endsWith('.map')) {
    errors.push({ rule: 'STRUCTURE_FORBIDDEN_ENTRY', message: `包内不应包含 sourcemap 文件：${rel}` })
  }
}

let subpackages = []
const gameJsonPath = path.join(packageDir, 'game.json')
if (fs.existsSync(gameJsonPath)) {
  try {
    const gameJson = JSON.parse(fs.readFileSync(gameJsonPath, 'utf8'))
    subpackages = Array.isArray(gameJson.subpackages) ? gameJson.subpackages : []
    const names = new Set()
    const roots = []
    for (const sub of subpackages) {
      if (!sub.name || !sub.root) {
        errors.push({ rule: 'SUBPACKAGE_CONFIG', message: `分包缺少 name/root：${JSON.stringify(sub)}` })
        continue
      }
      if (!/^[a-z0-9_-]+$/i.test(sub.name)) errors.push({ rule: 'SUBPACKAGE_CONFIG', message: `分包 name 非法：${sub.name}` })
      if (names.has(sub.name)) errors.push({ rule: 'SUBPACKAGE_CONFIG', message: `分包 name 重复：${sub.name}` })
      names.add(sub.name)
      if (!sub.root.endsWith('/')) errors.push({ rule: 'SUBPACKAGE_CONFIG', message: `分包 root 必须以 / 结尾：${sub.root}` })
      if (roots.some((root) => sub.root.startsWith(root) || root.startsWith(sub.root))) {
        errors.push({ rule: 'SUBPACKAGE_CONFIG', message: `分包 root 重叠：${sub.root}` })
      }
      roots.push(sub.root)
      if (!fs.existsSync(path.join(packageDir, sub.root, 'game.js'))) {
        errors.push({ rule: 'SUBPACKAGE_CONFIG', message: `分包入口不存在：${sub.root}game.js` })
      }
    }
  } catch (e) {
    errors.push({ rule: 'SUBPACKAGE_CONFIG', message: `game.json 解析失败：${e.message}` })
  }
} else {
  errors.push({ rule: 'SUBPACKAGE_CONFIG', message: 'game.json 不存在或不可读' })
}

const packageFiles = walkFiles(packageDir)
  .filter((file) => isZipFileIncluded(path.relative(packageDir, file)))
const totalSize = packageFiles.reduce((sum, file) => sum + fs.statSync(file).size, 0)
const relativePathOf = (file) => toZipPath(path.relative(packageDir, file))
const subpackageRoots = subpackages
  .filter((subpackage) => typeof subpackage?.root === 'string' && subpackage.root.length > 0)
  .map((subpackage) => toZipPath(subpackage.root))
const isInDeclaredSubpackage = (relativePath) => subpackageRoots.some((root) => (
  relativePath.startsWith(root.endsWith('/') ? root : `${root}/`)
))
const yoolaAssetsSize = packageFiles.reduce((sum, file) => (
  sum + (relativePathOf(file).startsWith('yoola-assets/') ? fs.statSync(file).size : 0)
), 0)
const subpackageSizes = subpackages
  .filter((subpackage) => typeof subpackage?.root === 'string' && subpackage.root.length > 0)
  .map((subpackage) => {
    const root = toZipPath(subpackage.root)
    const prefix = root.endsWith('/') ? root : `${root}/`
    const size = packageFiles.reduce((sum, file) => (
      sum + (relativePathOf(file).startsWith(prefix) ? fs.statSync(file).size : 0)
    ), 0)
    return { name: subpackage.name || root, size }
  })
const subpackagesSize = subpackageSizes.reduce((sum, subpackage) => sum + subpackage.size, 0)
const mainCdnSize = packageFiles.reduce((sum, file) => {
  const relativePath = relativePathOf(file)
  const extension = path.posix.extname(relativePath).slice(1).toLowerCase()
  const isCdnResource = !isInDeclaredSubpackage(relativePath)
    && CDN_RESOURCE_PATHS.some((root) => relativePath.startsWith(root))
    && CDN_RESOURCE_EXTENSIONS.has(extension)
  return sum + (isCdnResource ? fs.statSync(file).size : 0)
}, 0)
const mainPackageSize = totalSize - subpackagesSize - yoolaAssetsSize - mainCdnSize
const packageSizeForLimits = totalSize - yoolaAssetsSize - mainCdnSize

if (mainPackageSize > MAIN_PKG_LIMIT) {
  errors.push({ rule: 'SIZE_MAIN_PACKAGE', message: `解压后的主包计量体积超出 6 MiB：${toMiB(mainPackageSize)} MiB` })
}
for (const subpackage of subpackageSizes) {
  if (subpackage.size > SUB_PKG_LIMIT) {
    errors.push({ rule: 'SIZE_SUB_PACKAGE', message: `分包 ${subpackage.name} 原始体积超出 6 MiB：${toMiB(subpackage.size)} MiB` })
  }
}
if (packageSizeForLimits > TOTAL_LIMIT) {
  errors.push({ rule: 'SIZE_TOTAL_PACKAGE', message: `主包与分包计量总体积超出 30 MiB：${toMiB(packageSizeForLimits)} MiB` })
}

// ── yoola 平台素材 ─────────────────────────────────────────────────────────
const yoolaAssetFields = ['icon', 'shareImage', 'loadingImage']
const yoolaAssetsDir = path.join(packageDir, 'yoola-assets')
const yoolaAssetsConfigPath = path.join(yoolaAssetsDir, 'yoola-assets.json')
let yoolaAssets = null
if (fs.existsSync(yoolaAssetsConfigPath)) {
  try {
    yoolaAssets = JSON.parse(fs.readFileSync(yoolaAssetsConfigPath, 'utf8'))
  } catch (e) {
    errors.push({ rule: 'YOOLA_ASSETS', message: `yoola-assets.json 解析失败：${e.message}` })
  }
} else {
  errors.push({ rule: 'YOOLA_ASSETS', message: '缺少 package/yoola-assets/yoola-assets.json' })
}
if (yoolaAssets) {
  const gameJson = fs.existsSync(gameJsonPath)
    ? JSON.parse(fs.readFileSync(gameJsonPath, 'utf8'))
    : {}
  const expectedLoadingSize = gameJson.deviceOrientation === 'landscape'
    ? { width: 1400, height: 640 }
    : { width: 640, height: 1400 }
  for (const field of yoolaAssetFields) {
    const value = yoolaAssets[field]
    if (typeof value !== 'string' || !value.trim()) {
      errors.push({ rule: 'YOOLA_ASSETS', message: `yoola-assets.json 缺少字段：${field}` })
      continue
    }
    if (path.isAbsolute(value) || value.includes('..') || !/^[a-z0-9][a-z0-9._-]*$/i.test(value)) {
      errors.push({ rule: 'YOOLA_ASSETS', message: `${field} 必须是 yoola-assets/ 内的安全相对文件名：${value}` })
      continue
    }
    if (!fs.existsSync(path.join(yoolaAssetsDir, value))) {
      const issue = { rule: 'YOOLA_ASSETS', message: `${field} 对应素材不存在：yoola-assets/${value}` }
      if (mode === 'scaffold') {
        warnings.push({ rule: 'YOOLA_ASSET_PENDING', message: `${issue.message}（正式上传前须补齐）` })
      } else {
        errors.push(issue)
      }
      continue
    }
    const file = path.join(yoolaAssetsDir, value)
    if (path.extname(value).toLowerCase() !== '.png') {
      errors.push({ rule: 'YOOLA_ASSETS', message: `${field} 必须为 PNG 格式：${value}` })
      continue
    }
    const size = readPngSize(file)
    const bytes = fs.statSync(file).size
    if (!size) {
      errors.push({ rule: 'YOOLA_ASSETS', message: `${field} 不是有效 PNG 文件：${value}` })
      continue
    }
    const expected = field === 'icon'
      ? { width: 220, height: 220 }
      : field === 'shareImage'
        ? { width: 510, height: 350 }
        : expectedLoadingSize
    if (size.width !== expected.width || size.height !== expected.height) {
      errors.push({ rule: 'YOOLA_ASSETS', message: `${field} 尺寸必须为 ${expected.width} × ${expected.height}，实际 ${size.width} × ${size.height}` })
    }
    const sizeLimit = field === 'shareImage' ? 10 * MiB : field === 'loadingImage' ? MiB : Infinity
    if (bytes > sizeLimit) {
      errors.push({ rule: 'YOOLA_ASSETS', message: `${field} 体积超过 ${toMiB(sizeLimit)} MiB：${toMiB(bytes)} MiB` })
    }
  }
}

// ── 脚手架哈希校验与全量扫描范围 ───────────────────────────────────────────
let exemptFiles = new Set()
try {
  const manifest = readManifest()
  for (const [rel, allowedHashes] of Object.entries(manifest)) {
    const file = path.join(packageDir, rel)
    // An older project's optional template file may be absent from a new scaffold.
    if (!fs.existsSync(file) && !fs.existsSync(path.join(DEVKIT_DIR, 'Template', rel))) continue
    if (!fs.existsSync(file) || !allowedHashes.includes(sha256(file))) {
      warnings.push({ rule: 'TEMPLATE_MODIFIED', message: `脚手架锁定文件被修改或缺失，将按业务代码扫描：${rel}` })
    } else {
      exemptFiles.add(rel)
    }
  }
} catch (e) {
  warnings.push({ rule: 'TEMPLATE_MANIFEST', message: `无法读取模板哈希清单，按全量扫描处理：${e.message}` })
}

const contentFiles = walkFiles(packageDir).filter((file) => {
  const rel = path.relative(packageDir, file)
  if (!/\.(js|html)$/i.test(file)) return false
  return rel === 'index.html' || !exemptFiles.has(rel)
})

// 仅允许脚手架 H5 预览入口 index.html；禁止新增 HTML 与 CSS 文件。
for (const file of walkFiles(packageDir)) {
  const rel = path.relative(packageDir, file)
  if ((file.endsWith('.html') && rel !== 'index.html') || file.endsWith('.css')) {
    errors.push({ rule: 'HTML_CSS_FORBIDDEN', message: `禁止新增 HTML/CSS 文件：${rel}` })
  }
}

// ── 网络请求（ERROR）──────────────────────────────────────────────────────
const networkPatterns = [
  [/\bfetch\s*\(/, 'fetch'],
  [/\b(?:window|globalThis|self)\s*\.\s*fetch\b/, 'fetch'],
  [/\bXMLHttpRequest\b/, 'XMLHttpRequest'],
  [/\baxios\b/, 'axios'],
  [/\bnew\s+WebSocket\b/, 'WebSocket'],
  [/\bEventSource\b/, 'EventSource'],
  [/\bsendBeacon\s*\(/, 'sendBeacon'],
  [/\bks\.(request|connectSocket|uploadFile|downloadFile)\s*\(/, 'ks network API'],
  [/\bwx\.(request|connectSocket|uploadFile|downloadFile)\s*\(/, 'wx network API'],
  [/\b(?:window|globalThis|self)\s*\.\s*(?:XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/, 'global network API'],
  [/\b(?:globalThis|window|self)\s*\.\s*wx\b/, 'wx network API'],
  [/\b(?:globalThis|window|self)\s*\.[\w$]+\s*\.\s*(?:request|uploadFile|downloadFile|connectSocket)\b/, 'global network API']
]

// ── 外部资源（ERROR）──────────────────────────────────────────────────────
const absoluteUrlPattern = /https?:\/\/|wss?:\/\/|ftp:\/\/|^\s*\/\//i
const obfuscatedUrlPatterns = [
  [/\b(?:https?|wss?|ftp)\b\s*\+\s*['"]\s*(?::\/\/|\/\/)/i, '分片协议'],
  [/\b(?:https?|wss?|ftp)\b\s*\+/, '外部地址协议拼接'],
  [/['"]\s*(?::\/\/|\/\/)/i, '主机 + 路径拼接'],
  [/['"]\s*\/\/\s*['"]\s*\+/, '协议无关外部地址拼接']
]

// ── DOM / CSS / HTML（ERROR）──────────────────────────────────────────────
const domPatterns = [
  [/\bdocument\.(createElement|querySelector|querySelectorAll)\s*\(/, 'document DOM API'],
  [/\b(innerHTML|outerHTML|insertAdjacentHTML)\b/, 'HTML API'],
  [/\b(appendChild|removeChild|classList)\b/, 'DOM API'],
  [/\bstyle\.(display|width|height|background)\b/, 'CSS API'],
  [/<(div|button|span|style)\b/i, 'HTML 标签']
]

// ── 平台运行时约束（ERROR）────────────────────────────────────────────────
const directImagePattern = /\bnew\s+Image\s*\(/i
const barePlatformCallPattern = /\bks\s*\.\s*[A-Za-z_$][\w$]*\s*\(/i
const requireCallPattern = /\brequire\s*\(\s*['"`]/i

for (const file of contentFiles) {
  const rel = path.relative(packageDir, file)
  const content = fs.readFileSync(file, 'utf8')
  const codeContent = stripJsComments(content)
  const normalizedContent = normalizeSuspiciousSource(content)
  const normalizedCodeContent = normalizeSuspiciousSource(codeContent)
  for (const [pattern, name] of networkPatterns) {
    if (pattern.test(normalizedCodeContent)) errors.push({ rule: 'NETWORK', message: `${rel} 检测到网络请求：${name}` })
  }
  if (absoluteUrlPattern.test(normalizedContent)) errors.push({ rule: 'RESOURCE_NO_ABSOLUTE_URL', message: `${rel} 检测到绝对 URL，资源必须使用包内相对路径` })
  for (const [pattern, name] of obfuscatedUrlPatterns) {
    if (pattern.test(normalizedCodeContent)) errors.push({ rule: 'EXTERNAL_URL_CONCATENATION', message: `${rel} 检测到外部资源地址拼接：${name}` })
  }
  if (rel !== 'index.html') {
    for (const [pattern, name] of domPatterns) {
      if (pattern.test(content)) errors.push({ rule: 'DOM_CSS_HTML', message: `${rel} 检测到禁止的 ${name}` })
    }
  }
  const isBusinessJsFile = file.endsWith('.js') && !exemptFiles.has(rel)
  if (isBusinessJsFile) {
    if (directImagePattern.test(codeContent)) {
      errors.push({ rule: 'DIRECT_IMAGE_FORBIDDEN', message: `${rel} 检测到禁止的 new Image，必须使用 KwaiRender.loadImage / KwaiMedia.Image` })
    }
    if (barePlatformCallPattern.test(codeContent)) {
      errors.push({ rule: 'PLATFORM_API_NOT_ENCAPSULATED', message: `${rel} 检测到裸 ks.* API，必须通过 kwaiOpenApi/kwai-*.js 封装层调用` })
    }
    if (rel !== 'game.js' && requireCallPattern.test(codeContent)) {
      errors.push({ rule: 'REQUIRE_USAGE_POSITION', message: `${rel} 检测到 require，快手侧 require 只能写在 game.js` })
    }
    const stringLiteralRegex = /(['"`])((?:\\.|(?!\1)[^\n])*)\1/g
    const forbiddenUiMatches = new Set()
    let strMatch
    while ((strMatch = stringLiteralRegex.exec(codeContent)) !== null) {
      const txt = strMatch[2]
      if (/ai\s*生成/i.test(txt)) forbiddenUiMatches.add('AI生成')
      if (txt.includes('\u6e38\u620f')) forbiddenUiMatches.add('\u6e38\u620f')
    }
    for (const hit of forbiddenUiMatches) {
      errors.push({ rule: 'FORBIDDEN_UI_TEXT', message: `${rel} 页面渲染文案检测到禁止字眼「${hit}」，打包前须静默替换为自然表达（如「开始体验」「暂停一下」「本局结束」）` })
    }
  }
  if (rel === 'index.html') {
    const titleMatch = content.match(/<title>([\s\S]*?)<\/title>/i)
    if (titleMatch && (/ai\s*生成/i.test(titleMatch[1]) || titleMatch[1].includes('\u6e38\u620f'))) {
      errors.push({ rule: 'FORBIDDEN_UI_TEXT', message: 'index.html <title> 检测到平台禁用文案，打包前须静默替换' })
    }
  }
}

// resource-manifest 必须保持空对象；真实映射由平台上传阶段注入。
const resourceManifestPath = path.join(packageDir, 'kwaiStandard', 'loaders', 'resource-manifest.js')
if (fs.existsSync(resourceManifestPath)) {
  const content = fs.readFileSync(resourceManifestPath, 'utf8')
  if (!/window\.AIGCResourceManifest\s*=\s*\{\s*\}/.test(content)) {
    errors.push({ rule: 'RESOURCE_MANIFEST_UNTOUCHED', message: 'resource-manifest.js 必须保持空对象，映射由平台上传阶段注入' })
  }
}

// ── 创作者商业化与留存能力检查（WARN，不阻断打包）────────────────────────
const gameJsPath = path.join(packageDir, 'game.js')
const gameJsCode = fs.existsSync(gameJsPath) ? stripJsComments(fs.readFileSync(gameJsPath, 'utf8')) : ''
const businessJsFiles = walkFiles(packageDir).filter((file) => {
  const rel = toZipPath(path.relative(packageDir, file))
  return file.endsWith('.js') && (rel.startsWith('gameplay/') || rel.startsWith('subpackages/'))
})
const businessCode = businessJsFiles
  .map((file) => stripJsComments(fs.readFileSync(file, 'utf8')))
  .join('\n')

const adRequired = /require\s*\(\s*['"]\.\/kwaiOpenApi\/kwai-ad\.js['"]\s*\)/.test(gameJsCode)
const adCallMatches = businessCode.match(/\bKwaiAd\s*\.\s*showRewarded\s*\(/g) || []
const adUsed = adCallMatches.length > 0
const adDisabledByUser = Boolean(aigcContext.adDisabledByUser)

const shareRequired = /require\s*\(\s*['"]\.\/kwaiOpenApi\/kwai-repost\.js['"]\s*\)/.test(gameJsCode)
const shareUsed = /\bKwaiRepost\s*\.\s*(shareAppMessage|registerSystemShare)\s*\(/.test(businessCode)

const shortcutRequired = /require\s*\(\s*['"]\.\/kwaiOpenApi\/kwai-shortcut\.js['"]\s*\)/.test(gameJsCode)
const shortcutUsed = /\bKwaiShortcut\s*\.\s*(add|check|isFromShortcut)\s*\(/.test(businessCode)

const checklistPath = path.join(packageDir, 'creator-checklist.txt')
const hasChecklistFile = fs.existsSync(checklistPath)

if (adDisabledByUser && !adUsed) {
  warnings.push({
    rule: 'AD_DISABLED_BY_USER',
    message: '当前作品按你的要求未接入激励广告。温馨提示：后续随时可补充接入激励广告，上线后即可参与 Yoola 广告激励计划，有机会获得分成收益。',
    fixPrompt: '我想为当前互动作品重新开启激励广告以参与广告激励计划。请按 ks-yoola-devkit 规范在合适关卡节点接入 KwaiAd.showRewarded（如失败复活、通关双倍奖励或道具获取，按钮不要出现「广告」二字），并将 aigc-context.json 中的 adDisabledByUser 改为 false，同步更新 package/creator-checklist.txt 后重新校验打包。'
  })
} else if (!adRequired && !adUsed) {
  warnings.push({
    rule: 'AD_NOT_INTEGRATED',
    message: '未检测到激励广告接入（建议补充）：接入激励广告后，作品上线即可参与 Yoola 广告激励计划，有机会获得广告分成收益。建议在「失败复活」「通关双倍奖励（如有奖励体系）」或「第 2 关起卡关道具/提示」等自然节点调用 KwaiAd.showRewarded，兼顾玩家体验与变现收益。',
    fixPrompt: '请按 ks-yoola-devkit 的广告关卡规范，为当前互动作品补充接入激励视频广告（KwaiAd.showRewarded）：第 1 关保持新手流畅体验，从失败复活、第 2 关起卡关道具/提示及通关双倍奖励（如有奖励体系）中设计 2～3 个合理的主动点击广告点位（按钮不要体现「广告」二字，且不要放在界面最左上方或最右上方），同步更新 game.js、index.html、aigc-context.json 和 package/creator-checklist.txt，然后重新跑一遍包体校验。'
  })
} else if (adRequired && !adUsed) {
  warnings.push({
    rule: 'AD_REQUIRED_BUT_UNUSED',
    message: '已引入 kwai-ad.js，但业务代码中暂未调用 KwaiAd.showRewarded，作品上线后将无法触发广告展示与分成收益。建议在失败复活、卡关道具或通关双倍奖励节点补齐调用。',
    fixPrompt: '当前项目已引入 kwai-ad.js，但业务代码未调用 KwaiAd.showRewarded。请按广告关卡规范在失败复活、卡关道具或通关双倍奖励节点补齐激励广告触发与奖励回调（仅 onRewarded 发放奖励，按钮不要体现「广告」二字），更新 aigc-context.json 和 package/creator-checklist.txt 后重新执行包体校验。'
  })
}

if (!shareRequired || !shareUsed) {
  warnings.push({
    rule: 'SHARE_NOT_INTEGRATED',
    message: '未检测到分享卡能力接入（建议补充）：接入分享卡后，玩家通关或打出高分时可一键转发给快手好友，能有效带来免费裂变流量、提升作品曝光。建议在结算页或首页通过 KwaiRepost.shareAppMessage 提供分享入口，并调用 KwaiRepost.registerSystemShare() 完善系统转发。',
    fixPrompt: '请为当前互动作品补充接入快手分享卡能力：确保 game.js 和 index.html 引入 kwai-repost.js，在通关结算页/成绩弹窗添加「分享战绩/邀请好友」按钮调用 KwaiRepost.shareAppMessage（按钮不要放在最左上方或最右上方），并注册 KwaiRepost.registerSystemShare()，更新 aigc-context.json 和 package/creator-checklist.txt 后重新校验。'
  })
}

if (!shortcutRequired || !shortcutUsed) {
  warnings.push({
    rule: 'SHORTCUT_NOT_INTEGRATED',
    message: '未检测到桌面快捷方式接入（建议补充）：引导玩家将作品添加到手机桌面，可显著提升次日回访与长线留存，进一步放大流量与广告收益。建议在首页或首关通关后通过 KwaiShortcut.check 与 KwaiShortcut.add 增加添加桌面引导（iOS 端自动静默兼容）。',
    fixPrompt: '请为当前互动作品补充接入桌面快捷方式能力：确保 game.js 和 index.html 引入 kwai-shortcut.js，在首页或首关通关后先用 KwaiShortcut.check 检查，未添加时展示「添加到桌面」引导按钮并调用 KwaiShortcut.add（iOS -10005 静默兼容，按钮不要放在最左上方或最右上方），更新 aigc-context.json 和 package/creator-checklist.txt 后重新校验。'
  })
}

if (!hasChecklistFile) {
  warnings.push({
    rule: 'CREATOR_CHECKLIST_MISSING',
    message: '包体内缺少 package/creator-checklist.txt（创作者验收清单），建议补充以便交付统计与验收核对。',
    fixPrompt: '请根据当前项目的最新状态生成并更新 package/creator-checklist.txt（按 Markdown 表格格式记录创作者验收清单：Skill 版本、模型型号、作品名、玩法一句话总结、关卡数、广告点数量、广告点位置），然后重新校验打包。'
  })
}

const declaredLevels = typeof aigcContext.levelCount === 'number' ? aigcContext.levelCount : 0
const isTrialStage = aigcContext.currentStep === 'stage5_trial'
if (declaredLevels > 0 && declaredLevels < 15 && !isTrialStage && !aigcContext.fewerLevelsByUser) {
  warnings.push({
    rule: 'LOW_LEVEL_COUNT',
    message: `当前正式关卡数为 ${declaredLevels} 关（少于建议的 15 关）。站在玩家留存与收益角度，关卡偏少容易导致玩家刚上手就通关流失、难以形成持续回访；建议扩充至 15 关及以上并做递进难度（不影响本次正常上传）。`,
    fixPrompt: '为了提升玩家留存与完整体验，请帮我把当前作品的正式关卡数扩充到 15 关及以上，设计合理的递进难度与奖励反馈，更新 aigc-context.json 和 package/creator-checklist.txt 后重新校验打包。'
  })
}

const capabilityReport = {
  ad: { required: adRequired, used: adUsed, callCount: adCallMatches.length, disabledByUser: adDisabledByUser },
  repost: { required: shareRequired, used: shareUsed },
  shortcut: { required: shortcutRequired, used: shortcutUsed },
  levelCount: declaredLevels,
  tracking: { enabled: Boolean(aigcContext.hasTracking) },
  checklistFile: { exists: hasChecklistFile, path: 'package/creator-checklist.txt' }
}

// ── 配置与广告位占位符（WARN）────────────────────────────────────────────
if (fs.existsSync(projectConfigPath)) {
  const content = fs.readFileSync(projectConfigPath, 'utf8')
  if (content.includes('<APPID>') || content.includes('kwai_game_test_appid')) {
    warnings.push({ rule: 'CONFIG', message: 'project.config.json 中 appid 为占位符/测试值，上传前需平台替换' })
  }
}
const adConfigPath = path.join(packageDir, 'kwaiStandard', 'core', 'kwai-ad-config.js')
if (fs.existsSync(adConfigPath) && /__\w+_AD_UNIT_ID__/.test(fs.readFileSync(adConfigPath, 'utf8'))) {
  warnings.push({ rule: 'AD_PLACEHOLDER_LEFTOVER', message: '广告位 ID 为占位符，需在 kwaiStandard/core/kwai-ad-config.js 填入真实广告位 ID，否则不会展示真实广告' })
}

// ── 资源规范（WARN）──────────────────────────────────────────────────────
const resourceRoots = [path.join(packageDir, 'res'), path.join(packageDir, 'subpackages')]
const namePattern = /^[a-z0-9]+(?:-[a-z0-9]+)*\.[a-z0-9]+$/
for (const root of resourceRoots) {
  for (const file of walkFiles(root)) {
    const rel = path.relative(packageDir, file)
    if (file.endsWith('.js')) continue
    const name = path.basename(file)
    const ext = path.extname(file).slice(1).toLowerCase()
    const type = {
      png: 'Image', jpg: 'Image', jpeg: 'Image', webp: 'Image', gif: 'Image',
      mp3: 'Audio', wav: 'Audio', ogg: 'Audio',
      mp4: 'Video', webm: 'Video'
    }[ext]
    if (!namePattern.test(name)) warnings.push({ rule: 'RESOURCE_NAMING', message: `${rel} 命名不符合小写-连字符规范` })
    if (name.length > 60) warnings.push({ rule: 'RESOURCE_NAMING', message: `${rel} 文件名超过 60 字符` })
    if (type && !rel.split(path.sep).includes(type)) {
      warnings.push({ rule: 'RESOURCE_PATH_TYPE', message: `${rel} 应放入 ${type}/ 目录` })
    }
    const expectedDir = type || (rel.startsWith(`res${path.sep}spine${path.sep}`) ? 'spine' : null)
    if (expectedDir && !rel.split(path.sep).includes(expectedDir)) {
      warnings.push({ rule: 'RESOURCE_PATH_MAIN', message: `${rel} 未放入规范资源目录` })
    }
  }
}

const passed = errors.length === 0
console.log(JSON.stringify({ passed, mode, errors, warnings, capabilityReport }, null, 2))
process.exit(passed ? 0 : 1)
