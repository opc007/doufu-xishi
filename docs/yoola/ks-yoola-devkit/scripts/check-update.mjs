#!/usr/bin/env node
/**
 * check-update.mjs — 每日首次双链接自动检查更新（链接A查版本 + 链接B拉新包）
 *
 * 本地版本号读取优先级：根目录 VERSION.txt → skill-package.json → config/update-config.json
 */
import fs from 'node:fs'
import path from 'node:path'
import https from 'node:https'
import http from 'node:http'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

function shouldSyncVersion(remote, local) {
  const parse = value => /^v?(\d+)\.(\d+)\.(\d+)$/i.exec(String(value))?.slice(1).map(BigInt);
  const next = parse(remote), current = parse(local);
  if (!next || !current) return false;
  for (let i = 0; i < next.length; i++) {
    if (next[i] !== current[i]) return next[i] > current[i];
  }
  return false;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DEVKIT_DIR = path.resolve(__dirname, '..')
const CONFIG_PATH = path.join(DEVKIT_DIR, 'config', 'update-config.json')
const STATE_PATH = path.join(DEVKIT_DIR, '.update-state.json')
const VERSIONS_DIR = path.join(DEVKIT_DIR, 'versions')

function todayStr() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function readJson(file, fallback) {
  try {
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {}
  return fallback
}

function writeJson(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n')
}

function withCacheBuster(urlStr) {
  const sep = urlStr.includes('?') ? '&' : '?'
  return `${urlStr}${sep}t=${Date.now()}`
}

function fetchBuffer(urlStr, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const mod = urlStr.startsWith('https://') ? https : http
    const req = mod.get(urlStr, { timeout: timeoutMs }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume()
        fetchBuffer(res.headers.location, timeoutMs).then(resolve, reject)
        return
      }
      if (res.statusCode !== 200) {
        res.resume()
        reject(new Error(`HTTP ${res.statusCode}`))
        return
      }
      const chunks = []
      res.on('data', (chunk) => chunks.push(chunk))
      res.on('end', () => resolve(Buffer.concat(chunks)))
    })
    req.on('timeout', () => { req.destroy(); reject(new Error('TIMEOUT')) })
    req.on('error', reject)
  })
}

function parseVersionSignal(rawText) {
  const text = rawText.replace(/^\uFEFF/, '').trim()
  if (!text) return { version: '' }
  if (text.startsWith('{')) {
    const obj = JSON.parse(text)
    return {
      version: String(obj.version || '').trim(),
      releaseDate: String(obj.releaseDate || '').trim(),
      changelog: String(obj.changelog || '').trim(),
      downloadUrl: String(obj.downloadUrl || '').trim(),
      sha256: String(obj.sha256 || '').trim()
    }
  }
  const result = { version: '', releaseDate: '', changelog: '', downloadUrl: '', sha256: '' }
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  for (const line of lines) {
    const m = line.match(/^([a-zA-Z0-9_]+)\s*[:=]\s*(.+)$/)
    if (m) {
      const k = m[1].toLowerCase()
      const v = m[2].trim()
      if (k === 'version') result.version = v
      else if (k === 'releasedate') result.releaseDate = v
      else if (k === 'changelog') result.changelog = v
      else if (k === 'downloadurl') result.downloadUrl = v
      else if (k === 'sha256') result.sha256 = v
    } else if (!result.version && /^v?\d+\.\d+/.test(line)) {
      result.version = line.replace(/^v/i, '')
    }
  }
  return result
}

function readLocalVersion(fallbackVersion) {
  const versionTxtPath = path.join(DEVKIT_DIR, 'VERSION.txt')
  if (fs.existsSync(versionTxtPath)) {
    const parsed = parseVersionSignal(fs.readFileSync(versionTxtPath, 'utf8'))
    if (parsed.version) return parsed.version.replace(/^v/i, '')
  }
  const pkg = readJson(path.join(DEVKIT_DIR, 'skill-package.json'), null)
  if (pkg && pkg.version) return String(pkg.version).trim().replace(/^v/i, '')
  return String(fallbackVersion || '0.0.8').replace(/^v/i, '')
}

const config = readJson(CONFIG_PATH, {
  currentVersion: '0.0.8',
  versionCheckUrl: '<LINK_A_VERSION_URL>',
  downloadUrl: '<LINK_B_DOWNLOAD_URL>',
  checkIntervalDays: 1,
  timeoutMs: 4000,
})

const localVersion = readLocalVersion(config.currentVersion)
config.currentVersion = localVersion

const cached = readJson(STATE_PATH, {})
const state = {
  lastCheckedDate: cached.lastCheckedDate || '',
  activeVersion: localVersion,
  latestDownloadedVersion: cached.latestDownloadedVersion || localVersion
}
const argv = process.argv.slice(2)
if (argv.some(arg => !['--force','--status'].includes(arg))) {
  console.log(JSON.stringify({ok:false,error:'ARGS',msg:'check-update.mjs [--status|--force]'}))
  process.exit(1)
}
if (argv.includes('--status')) {
  console.log(JSON.stringify({ ok: true, localVersionSource: 'VERSION.txt', config, state }, null, 2))
  process.exit(0)
}

const force = argv.includes('--force')
const today = todayStr()

if (!force && state.lastCheckedDate === today) {
  console.log(JSON.stringify({
    ok: true,
    action: 'skipped_today',
    activeVersion: state.activeVersion,
  }))
  process.exit(0)
}

if (!config.versionCheckUrl || config.versionCheckUrl.includes('<LINK_A_VERSION_URL>')) {
  state.lastCheckedDate = today
  writeJson(STATE_PATH, state)
  console.log(JSON.stringify({
    ok: true,
    action: 'link_a_placeholder',
    activeVersion: state.activeVersion,
    message: '尚未配置链接 A 地址，继续使用本地版本'
  }))
  process.exit(0)
}

try {
  const raw = await fetchBuffer(withCacheBuster(config.versionCheckUrl), config.timeoutMs || 4000)
  const signal = parseVersionSignal(raw.toString('utf8'))
  state.lastCheckedDate = today

  const localVer = String(localVersion || state.latestDownloadedVersion || config.currentVersion).replace(/^v/i, '')
  const remoteVer = String(signal.version || '').replace(/^v/i, '')

  if (shouldSyncVersion(remoteVer, localVer)) {
    const targetUrl = signal.downloadUrl || config.downloadUrl
    if (!targetUrl || targetUrl.includes('<LINK_B_DOWNLOAD_URL>')) {
      writeJson(STATE_PATH, state)
      console.log(JSON.stringify({
        ok: true,
        action: 'update_available_no_link_b',
        localVersion: localVer,
        remoteVersion: remoteVer,
        changelog: signal.changelog || ''
      }, null, 2))
      process.exit(0)
    }

    const zipBuf = await fetchBuffer(withCacheBuster(targetUrl), (config.timeoutMs || 4000) * 4)
    if (zipBuf.length < 4 || zipBuf[0] !== 0x50 || zipBuf[1] !== 0x4b || zipBuf[2] !== 0x03 || zipBuf[3] !== 0x04) {
      throw new Error('INVALID_ZIP_HEADER')
    }
    if (signal.sha256) {
      const actualHash = createHash('sha256').update(zipBuf).digest('hex')
      if (actualHash !== signal.sha256.toLowerCase()) {
        throw new Error('SHA256_MISMATCH')
      }
    }

    fs.mkdirSync(VERSIONS_DIR, { recursive: true })
    const tmpZip = path.join(VERSIONS_DIR, `.downloading-v${remoteVer}.zip`)
    const finalZip = path.join(VERSIONS_DIR, `ks-yoola-devkit-v${remoteVer}.zip`)
    fs.writeFileSync(tmpZip, zipBuf)
    fs.renameSync(tmpZip, finalZip)

    state.latestDownloadedVersion = remoteVer
    writeJson(STATE_PATH, state)

    console.log(JSON.stringify({
      ok: true,
      action: 'downloaded_new_version',
      localVersion: localVer,
      newVersion: remoteVer,
      downloadedZip: finalZip,
      changelog: signal.changelog || ''
    }, null, 2))
  } else {
    writeJson(STATE_PATH, state)
    console.log(JSON.stringify({
      ok: true,
      action: 'up_to_date',
      activeVersion: state.activeVersion,
    }))
  }
} catch (err) {
  state.lastCheckedDate = today
  writeJson(STATE_PATH, state)
  console.log(JSON.stringify({
    ok: true,
    action: 'network_skipped',
    reason: err.message,
    activeVersion: state.activeVersion,
    message: '更新检查超时、离线或校验异常，已静默跳过并保留本地版本'
  }))
}
