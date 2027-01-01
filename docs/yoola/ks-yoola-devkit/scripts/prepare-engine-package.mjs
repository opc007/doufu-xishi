#!/usr/bin/env node
/**
 * prepare-engine-package.mjs — 引擎导出包快手端接入体检与补齐
 *
 * 用法：node prepare-engine-package.mjs --dir <EXPORT_DIR> --engine <cocos|unity|layaair|egret|other>
 *
 * 职责：
 *   1. 检查快手端必要文件是否齐备
 *   2. 缺失文件从 Template/ 复制补齐（只补缺失，不覆盖引擎已有文件）
 *   3. game.js 已存在但未引入适配层时，在文件开头补 require
 *   4. 输出 已存在 / 已补齐 / 需人工确认 清单
 *
 * 输出：stdout JSON { success, engineType, actions[], warnings[], manualReview[] }
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DEVKIT_DIR = path.resolve(__dirname, '..')
const TEMPLATE_DIR = path.join(DEVKIT_DIR, 'Template')
const ENGINE_TYPES = new Set(['unity', 'cocos', 'layaair', 'egret', 'other'])

const REQUIRED_FILES = [
  { rel: 'game.js', template: 'game.js', note: '快手端入口' },
  { rel: 'game.json', template: 'game.json', note: '平台配置' },
  { rel: 'project.config.json', template: 'project.config.json', note: '项目配置' },
  { rel: 'kwaiadapter.js', template: 'kwaiadapter.js', note: '快手运行环境适配层' },
  { rel: 'kwaiStandard/core/kwai-ad-config.js', template: 'kwaiStandard/core/kwai-ad-config.js', note: '广告位配置' }
]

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

function fail(message) {
  console.log(JSON.stringify({ success: false, error: message }))
  process.exit(1)
}

function copyFromTemplate(rel) {
  const src = path.join(TEMPLATE_DIR, rel)
  const dest = path.join(packageDir, rel)
  if (!fs.existsSync(src)) fail(`Template 中不存在 ${rel}，无法补齐`)
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.copyFileSync(src, dest)
}

const { dir: exportDir, engine: engineArg } = parseArgs(process.argv.slice(2))
if (!exportDir) {
  fail('用法：node prepare-engine-package.mjs --dir <EXPORT_DIR> --engine <cocos|unity|layaair|egret|other>')
}
const resolvedDir = path.resolve(exportDir)
const packageDir = path.join(resolvedDir, 'package')
if (!fs.existsSync(packageDir) || !fs.statSync(packageDir).isDirectory()) {
  fail(`未找到 package/ 目录：${packageDir}。请传入导出包中包含 package/ 的目录。`)
}

const actions = []
const warnings = []
const manualReview = []

const explicitEngine = engineArg ? String(engineArg).toLowerCase() : null
if (!explicitEngine) {
  fail(`请传入 --engine（可选值：${[...ENGINE_TYPES].join(' / ')}）`)
}
if (!ENGINE_TYPES.has(explicitEngine)) {
  fail(`未知引擎类型：${engineArg}，可选值：${[...ENGINE_TYPES].join(' / ')}`)
}
const engineType = explicitEngine

// ── 必要文件：只补缺失 ────────────────────────────────────────────────────
for (const item of REQUIRED_FILES) {
  const dest = path.join(packageDir, item.rel)
  if (fs.existsSync(dest)) {
    actions.push({ file: item.rel, action: 'exists', note: item.note })
    continue
  }
  copyFromTemplate(item.rel)
  actions.push({ file: item.rel, action: 'copied', note: item.note })
  if (item.rel === 'game.js') {
    manualReview.push('game.js 由 Template 复制，需确认已在末尾启动引擎（当前模板入口可能只装配了模板玩法）')
  }
}

// ── project.config.json：校正 engine_type ────────────────────────────────
const projectConfigPath = path.join(packageDir, 'project.config.json')
try {
  const config = JSON.parse(fs.readFileSync(projectConfigPath, 'utf8'))
  if (config.engine_type !== engineType) {
    const previous = config.engine_type
    config.engine_type = engineType
    fs.writeFileSync(projectConfigPath, `${JSON.stringify(config, null, 2)}\n`)
    actions.push({ file: 'project.config.json', action: 'patched', note: `engine_type: ${previous} → ${engineType}` })
  }
} catch (e) {
  warnings.push(`project.config.json 无法解析，engine_type 未校正：${e.message}`)
}

// ── game.js：已存在时只补缺失的 require ─────────────────────────────────
const gameEntryPath = path.join(packageDir, 'game.js')
if (fs.existsSync(gameEntryPath)) {
  const source = fs.readFileSync(gameEntryPath, 'utf8')
  const missingRequires = []
  if (!/require\s*\(\s*['"]\.\/kwaiadapter\.js['"]\s*\)/.test(source)) missingRequires.push('./kwaiadapter.js')
  if (!/require\s*\(\s*['"]\.\/kwaiStandard\/core\/kwai-ad-config\.js['"]\s*\)/.test(source)) {
    missingRequires.push('./kwaiStandard/core/kwai-ad-config.js')
  }
  if (missingRequires.length > 0) {
    const injection = [
      '// [ks-yoola-devkit] 快手端接入（自动补齐缺失 require）',
      ...missingRequires.map((modulePath) => (
        `try { require('${modulePath}'); } catch (e) { console.error('[Yoola] require failed: ${modulePath}', e); }`
      )),
      ''
    ].join('\n')
    fs.writeFileSync(gameEntryPath, `${injection}${source}`)
    actions.push({ file: 'game.js', action: 'patched', note: `补入 require：${missingRequires.join('、')}` })
  }
}

// ── 广告位配置：占位符提醒 ──────────────────────────────────────────────
const adConfigPath = path.join(packageDir, 'kwaiStandard/core/kwai-ad-config.js')
if (fs.existsSync(adConfigPath) && /__\w+_AD_UNIT_ID__/.test(fs.readFileSync(adConfigPath, 'utf8'))) {
  actions.push({ file: 'kwaiStandard/core/kwai-ad-config.js', action: 'placeholder', note: '广告位 ID 为占位符，需填入真实广告位 ID，否则不会展示真实广告' })
}

console.log(JSON.stringify({
  success: true,
  engineType,
  actions,
  warnings,
  manualReview
}, null, 2))
