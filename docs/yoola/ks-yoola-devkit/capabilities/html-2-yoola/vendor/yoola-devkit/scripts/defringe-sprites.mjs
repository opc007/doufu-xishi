#!/usr/bin/env node
/**
 * defringe-sprites.mjs — 透明 PNG 精灵边缘毛躁/白边检查与一键清理工具（零外部依赖）
 *
 * 用法：
 *   node scripts/defringe-sprites.mjs --check <文件或目录>   # 只读扫描边缘白边/灰边毛躁与孤立杂点
 *   node scripts/defringe-sprites.mjs --fix   <文件或目录>   # 执行双遍去白边 + 边缘暖暗化去色污 + 孤立杂点清理
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

function decodePng(filePath) {
  const buf = fs.readFileSync(filePath)
  if (buf.length < 8 || buf[0] !== 137 || buf[1] !== 80 || buf[2] !== 78 || buf[3] !== 71) {
    return null
  }
  let pos = 8
  let width = 0
  let height = 0
  let bitDepth = 8
  let colorType = 6
  const idats = []
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos)
    const type = buf.subarray(pos + 4, pos + 8).toString('ascii')
    const data = buf.subarray(pos + 8, pos + 8 + len)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      bitDepth = data[8]
      colorType = data[9]
    } else if (type === 'IDAT') {
      idats.push(data)
    }
    pos += 12 + len
  }
  if (bitDepth !== 8 || (colorType !== 6 && colorType !== 2)) return null
  const bpp = colorType === 6 ? 4 : 3
  const raw = zlib.inflateSync(Buffer.concat(idats))
  const stride = width * bpp
  const recon = Buffer.alloc(height * stride)

  function paeth(a, b, c) {
    const p = a + b - c
    const pa = Math.abs(p - a)
    const pb = Math.abs(p - b)
    const pc = Math.abs(p - c)
    return (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c)
  }

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]
    const srcOff = y * (stride + 1) + 1
    const dstOff = y * stride
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? recon[dstOff + x - bpp] : 0
      const b = y > 0 ? recon[dstOff - stride + x] : 0
      const c = (x >= bpp && y > 0) ? recon[dstOff - stride + x - bpp] : 0
      const v = raw[srcOff + x]
      let o = v
      if (filter === 1) o = (v + a) & 0xff
      else if (filter === 2) o = (v + b) & 0xff
      else if (filter === 3) o = (v + ((a + b) >> 1)) & 0xff
      else if (filter === 4) o = (v + paeth(a, b, c)) & 0xff
      recon[dstOff + x] = o
    }
  }

  const rgba = Buffer.alloc(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const s = y * stride + x * bpp
      const d = (y * width + x) * 4
      rgba[d] = recon[s]
      rgba[d + 1] = recon[s + 1]
      rgba[d + 2] = recon[s + 2]
      rgba[d + 3] = bpp === 4 ? recon[s + 3] : 255
    }
  }
  return { width, height, rgba, hasAlpha: colorType === 6 }
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  function crc32(b) {
    let c = 0xffffffff
    for (const byte of b) {
      c ^= byte
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0)
    }
    return (c ^ 0xffffffff) >>> 0
  }
  function chunk(type, data) {
    const t = Buffer.from(type, 'ascii')
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length, 0)
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0)
    return Buffer.concat([len, t, data, crc])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const stride = width * 4
  const raw = Buffer.alloc(height * (stride + 1))
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride)
  }
  const idat = zlib.deflateSync(raw, { level: 9 })
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))])
}

function inspectSprite(img) {
  const { width: w, height: h, rgba: buf } = img
  let edgePixels = 0
  let fringePixels = 0
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      const a = buf[i * 4 + 3]
      if (a < 25) continue
      const adjTrans =
        buf[(i - 1) * 4 + 3] < 25 || buf[(i + 1) * 4 + 3] < 25 ||
        buf[(i - w) * 4 + 3] < 25 || buf[(i + w) * 4 + 3] < 25
      if (!adjTrans) continue
      edgePixels++
      const r = buf[i * 4]
      const g = buf[i * 4 + 1]
      const b = buf[i * 4 + 2]
      const lum = 0.299 * r + 0.587 * g + 0.114 * b
      const sat = Math.max(r, g, b) - Math.min(r, g, b)
      if (lum > 165 && sat < 42) fringePixels++
    }
  }
  const fringeRatio = edgePixels > 0 ? Number((fringePixels / edgePixels).toFixed(3)) : 0
  return { edgePixels, fringePixels, fringeRatio, needsClean: fringePixels >= 12 && fringeRatio >= 0.06 }
}

function defringeSprite(img) {
  const { width: w, height: h, rgba: buf } = img

  // 双遍外部浅灰/白边剥离 + 边缘暖暗化去色污
  for (let pass = 0; pass < 2; pass++) {
    const alphaCopy = new Uint8Array(w * h)
    for (let i = 0; i < w * h; i++) alphaCopy[i] = buf[i * 4 + 3]

    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x
        if (alphaCopy[i] === 0) continue
        const nbs = [i - 1, i + 1, i - w, i + w, i - w - 1, i - w + 1, i + w - 1, i + w + 1]
        let adjTrans = false
        for (let k = 0; k < nbs.length; k++) {
          if (alphaCopy[nbs[k]] === 0) { adjTrans = true; break }
        }
        if (!adjTrans) continue
        const o = i * 4
        const r = buf[o], g = buf[o + 1], b = buf[o + 2]
        const lum = 0.299 * r + 0.587 * g + 0.114 * b
        const sat = Math.max(r, g, b) - Math.min(r, g, b)
        if (lum > 150 && sat < 45) {
          if (pass === 0 && lum > 175) {
            buf[o + 3] = 0
          } else {
            const a = Math.max(0, Math.min(255, Math.round(((215 - lum) / 75) * 220)))
            buf[o + 3] = Math.min(buf[o + 3], a)
            buf[o] = Math.round(r * 0.45)
            buf[o + 1] = Math.round(g * 0.35)
            buf[o + 2] = Math.round(b * 0.28)
          }
        }
      }
    }
  }

  // 清除孤立微小杂点（< 18 像素的连通域）
  const kept = new Uint8Array(w * h)
  const compQ = new Int32Array(w * h)
  const compIdx = new Int32Array(w * h)
  for (let i = 0; i < w * h; i++) {
    if (kept[i] || buf[i * 4 + 3] < 25) continue
    let hq = 0, tq = 0
    compQ[tq++] = i
    kept[i] = 1
    while (hq < tq) {
      const cur = compQ[hq++]
      compIdx[hq - 1] = cur
      const cx = cur % w
      const cy = (cur - cx) / w
      const ns = [
        cx > 0 ? cur - 1 : -1,
        cx < w - 1 ? cur + 1 : -1,
        cy > 0 ? cur - w : -1,
        cy < h - 1 ? cur + w : -1
      ]
      for (let k = 0; k < 4; k++) {
        const ni = ns[k]
        if (ni >= 0 && !kept[ni] && buf[ni * 4 + 3] >= 25) {
          kept[ni] = 1
          compQ[tq++] = ni
        }
      }
    }
    if (tq < 18) {
      for (let k = 0; k < tq; k++) buf[compIdx[k] * 4 + 3] = 0
    }
  }

  return encodePng(w, h, buf)
}

function collectPngs(target) {
  const abs = path.resolve(target)
  if (!fs.existsSync(abs)) return []
  const stat = fs.statSync(abs)
  if (stat.isFile()) return abs.toLowerCase().endsWith('.png') ? [abs] : []
  const list = []
  for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
    const full = path.join(abs, e.name)
    if (e.isDirectory()) list.push(...collectPngs(full))
    else if (e.isFile() && e.name.toLowerCase().endsWith('.png')) list.push(full)
  }
  return list
}

const args = process.argv.slice(2)
const mode = args.includes('--fix') ? 'fix' : 'check'
const target = args.find((a) => !a.startsWith('--'))

if (!target) {
  console.log(JSON.stringify({ ok: false, error: '用法：node scripts/defringe-sprites.mjs [--check|--fix] <PNG文件或目录>' }))
  process.exit(1)
}

const files = collectPngs(target)
const report = []
let issuesFound = 0
let fixedCount = 0

for (const file of files) {
  const img = decodePng(file)
  if (!img || !img.hasAlpha) continue
  const before = inspectSprite(img)
  if (before.needsClean) issuesFound++
  if (mode === 'fix' && before.needsClean) {
    const out = defringeSprite(img)
    fs.writeFileSync(file, out)
    fixedCount++
    const afterImg = decodePng(file)
    const after = afterImg ? inspectSprite(afterImg) : null
    report.push({ file: path.basename(file), before, after, fixed: true })
  } else {
    report.push({ file: path.basename(file), ...before, fixed: false })
  }
}

console.log(JSON.stringify({
  ok: true,
  mode,
  filesScanned: report.length,
  issuesFound,
  fixedCount,
  files: report
}, null, 2))
