#!/usr/bin/env node
/**
 * build-zip.mjs — 本地交付 zip 打包
 *
 * 用法：node build-zip.mjs --dir <GAME_DIR> [--out <输出路径>]
 * 输出：stdout JSON { success, output, fileCount, sizeMiB }
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { checkReportFiles } from './creator-report.mjs'
import { isZipFileAllowed, isZipFileExcluded } from './package-files.mjs'

const MiB = 1024 * 1024
const MAX_UPLOAD_ZIP_BYTES = 200 * MiB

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

function walkFiles(dir) {
  const result = []
  if (!fs.existsSync(dir)) return result
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) result.push(...walkFiles(full))
    else if (entry.isFile()) result.push(full)
  }
  return result
}

function toZipPath(filePath) {
  return filePath.split(path.sep).join('/').replace(/^\.\//, '')
}

function crc32(buffer) {
  let crc = 0xffffffff
  for (const byte of buffer) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

function dosDateTime(date) {
  const year = Math.max(date.getFullYear(), 1980)
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()
  }
}

function createZip(entries) {
  const localHeaders = []
  const centralHeaders = []
  let offset = 0
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8')
    const data = fs.readFileSync(entry.file)
    const compressed = zlib.deflateRawSync(data)
    const crc = crc32(data)
    const dos = dosDateTime(fs.statSync(entry.file).mtime)
    const local = Buffer.alloc(30 + name.length)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt16LE(8, 8)
    local.writeUInt16LE(dos.time, 10)
    local.writeUInt16LE(dos.date, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(compressed.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(name.length, 26)
    name.copy(local, 30)
    localHeaders.push(local, compressed)

    const central = Buffer.alloc(46 + name.length)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(8, 10)
    central.writeUInt16LE(dos.time, 12)
    central.writeUInt16LE(dos.date, 14)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(compressed.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(name.length, 28)
    central.writeUInt16LE(0, 30)
    central.writeUInt16LE(0, 32)
    central.writeUInt16LE(0, 34)
    central.writeUInt32LE(0, 38)
    central.writeUInt32LE(offset, 42)
    name.copy(central, 46)
    centralHeaders.push(central)
    offset += local.length + compressed.length
  }

  const centralDirectory = Buffer.concat(centralHeaders)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(centralDirectory.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...localHeaders, centralDirectory, end])
}

const { dir: gameDir, out: outArg } = parseArgs(process.argv.slice(2))
if (!gameDir) fail('用法：node build-zip.mjs --dir <GAME_DIR> [--out <输出路径>]')

const resolvedGameDir = path.resolve(gameDir)
const packageDir = path.join(resolvedGameDir, 'package')
if (!fs.existsSync(packageDir)) fail(`未找到项目包目录：${packageDir}`)

if (fs.existsSync(path.join(resolvedGameDir, '.canvas-port-generated'))) {
  fail('HTML 迁移终包必须通过 yoola.mjs html complete-conversion 的冻结验收门禁；本命令不代替迁移验收')
}
const metadataCheck = checkReportFiles(resolvedGameDir, { stage: 'upload' })
if (!metadataCheck.passed) fail('上传信息或清单不完整：' + JSON.stringify(metadataCheck.errors))
const preflight = spawnSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), 'validate-package.mjs'), '--dir', resolvedGameDir], { encoding: 'utf8', timeout: 60000, maxBuffer: 8 * 1024 * 1024 })
if (preflight.error || preflight.status !== 0) fail('上传前校验未通过：' + (preflight.stdout || preflight.error?.message || preflight.stderr))

const contextFile = path.join(resolvedGameDir, 'aigc-context.json')
let gameName = path.basename(resolvedGameDir)
if (fs.existsSync(contextFile)) {
  try {
    gameName = JSON.parse(fs.readFileSync(contextFile, 'utf8')).gameName || gameName
  } catch {}
}

const safeName = String(gameName).replace(/[\\/:*?"<>|\x00-\x1f]/g, '-') || 'yoola-work'
const outputPath = outArg ? path.resolve(outArg) : path.join(resolvedGameDir, safeName + '.zip')
if (outputPath === packageDir || outputPath.startsWith(packageDir + path.sep)) fail('ZIP 输出不能放进 package/ 中')

const allFiles = walkFiles(packageDir)
const allowedFiles = allFiles.filter((file) => isZipFileAllowed(path.relative(packageDir, file)))
const selectedFiles = allowedFiles.filter((file) => !isZipFileExcluded(path.relative(packageDir, file)))
if (allowedFiles.length === 0) fail('允许清单未命中任何文件，打包已终止')
if (selectedFiles.length === 0) fail('排除清单命中了全部允许文件，打包已终止')

const checklistPath = path.join(packageDir, 'creator-checklist.txt')
if (!selectedFiles.includes(checklistPath) || !fs.readFileSync(checklistPath, 'utf8').trim()) {
  fail('缺少非空的 package/creator-checklist.txt，更新本次创作者验收清单后再打包')
}

const entries = selectedFiles
  .map((file) => ({ file, name: toZipPath(path.relative(packageDir, file)) }))
  .sort((a, b) => a.name.localeCompare(b.name))
const zipBuffer = createZip(entries)
if (zipBuffer.length > MAX_UPLOAD_ZIP_BYTES) {
  fail(`压缩后的上传 ZIP 超过 200 MiB：${Math.round((zipBuffer.length / MiB) * 100) / 100} MiB`)
}
fs.mkdirSync(path.dirname(outputPath), { recursive: true })
fs.writeFileSync(outputPath, zipBuffer)

console.log(JSON.stringify({
  success: true,
  output: outputPath,
  fileCount: selectedFiles.length,
  sha256: createHash('sha256').update(zipBuffer).digest('hex'),
  sizeMiB: Math.round((fs.statSync(outputPath).size / (1024 * 1024)) * 100) / 100
}))
