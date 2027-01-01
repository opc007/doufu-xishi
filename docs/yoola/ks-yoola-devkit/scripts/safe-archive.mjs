// Read untrusted source archives without executing them. ZIP64/encryption are
// deliberately unsupported; ask for a regular source ZIP rather than guessing.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { failure } from './cli-result.mjs';

const LIMIT = { archive: 200 * 1024 ** 2, expanded: 512 * 1024 ** 2, file: 64 * 1024 ** 2, entries: 20000 };
function assert(condition, message) { if (!condition) throw failure('UNSAFE_ARCHIVE', message); }
export function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
export function safeRelative(name) {
  assert(name && !name.includes('\\') && !/[\x00-\x1f\x7f:]/.test(name), 'ZIP 包含非法路径');
  assert(!path.posix.isAbsolute(name) && path.posix.normalize(name) === name, 'ZIP 路径越界或未规范化');
  assert(!name.split('/').some(p => p === '..' || /[. ]$/.test(p) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p)), 'ZIP 路径不可安全跨平台解压');
  return name;
}
export function readArchive(bytes) {
  assert(bytes.length >= 22 && bytes.length <= LIMIT.archive, 'ZIP 文件大小无效或超过 200 MiB');
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (bytes.readUInt32LE(i) === 0x06054b50 && i + 22 + bytes.readUInt16LE(i + 20) === bytes.length) { end = i; break; }
  }
  assert(end >= 0, 'ZIP 缺少有效中央目录');
  const count = bytes.readUInt16LE(end + 10), centralSize = bytes.readUInt32LE(end + 12), central = bytes.readUInt32LE(end + 16);
  assert(bytes.readUInt16LE(end + 4) === 0 && bytes.readUInt16LE(end + 6) === 0 && bytes.readUInt16LE(end + 8) === count, '不支持分卷 ZIP');
  assert(count > 0 && count <= LIMIT.entries && count !== 65535 && central + centralSize === end, 'ZIP64、条目数或目录范围不受支持');
  const records = [], names = new Set(), ranges = [];
  let cursor = central, expanded = 0;
  for (let i = 0; i < count; i++) {
    assert(cursor + 46 <= end && bytes.readUInt32LE(cursor) === 0x02014b50, 'ZIP 中央目录损坏');
    const flags = bytes.readUInt16LE(cursor + 8), method = bytes.readUInt16LE(cursor + 10);
    const checksum = bytes.readUInt32LE(cursor + 16), size = bytes.readUInt32LE(cursor + 24), packed = bytes.readUInt32LE(cursor + 20);
    const nameLen = bytes.readUInt16LE(cursor + 28), extraLen = bytes.readUInt16LE(cursor + 30), commentLen = bytes.readUInt16LE(cursor + 32);
    const offset = bytes.readUInt32LE(cursor + 42), attr = bytes.readUInt32LE(cursor + 38);
    assert(cursor + 46 + nameLen + extraLen + commentLen <= end && nameLen > 0, 'ZIP 文件名或目录长度无效');
    const rawName = bytes.subarray(cursor + 46, cursor + 46 + nameLen);
    const name = safeRelative(rawName.toString('utf8'));
    assert(!name.includes('\ufffd') && Buffer.from(name).equals(rawName), 'ZIP 文件名须为 UTF-8');
    const canonical = name.replace(/\/$/, '').normalize('NFC').toLowerCase();
    assert(!names.has(canonical), 'ZIP 包含重复或大小写冲突路径：' + name);
    names.add(canonical);
    assert(!(flags & 1) && [0, 8].includes(method), '不支持加密或特殊压缩方式');
    const type = (attr >>> 16) & 0xf000;
    assert([0, 0x8000, 0x4000].includes(type), 'ZIP 不允许链接或特殊文件');
    assert(size <= LIMIT.file && (expanded += size) <= LIMIT.expanded, 'ZIP 解压体积超过安全限制');
    assert(offset + 30 <= central && bytes.readUInt32LE(offset) === 0x04034b50, 'ZIP 本地文件头无效');
    const localNameLen = bytes.readUInt16LE(offset + 26), localExtraLen = bytes.readUInt16LE(offset + 28);
    const start = offset + 30 + localNameLen + localExtraLen;
    assert(start + packed <= central && bytes.subarray(offset + 30, offset + 30 + localNameLen).equals(rawName), 'ZIP 本地路径与目录不一致');
    assert(bytes.readUInt16LE(offset + 6) === flags && bytes.readUInt16LE(offset + 8) === method, 'ZIP 本地压缩方式与目录不一致');
    ranges.push([offset, start + packed]);
    const data = method === 0 ? bytes.subarray(start, start + packed) : zlib.inflateRawSync(bytes.subarray(start, start + packed), { maxOutputLength: Math.max(1, size) });
    assert(data.length === size && crc32(data) === checksum, 'ZIP 大小或 CRC 校验失败：' + name);
    const directory = name.endsWith('/');
    assert(!directory || size === 0, 'ZIP 目录条目不应有内容');
    records.push({ name, directory, data });
    cursor += 46 + nameLen + extraLen + commentLen;
  }
  assert(cursor === end, 'ZIP 中央目录长度不一致');
  ranges.sort((a,b) => a[0] - b[0]);
  for (let i = 1; i < ranges.length; i++) assert(ranges[i][0] >= ranges[i-1][1], 'ZIP 条目数据区域重叠');
  const files = new Set(records.filter(r => !r.directory).map(r => r.name.normalize('NFC').toLowerCase()));
  for (const r of records) {
    const parts = r.name.normalize('NFC').toLowerCase().split('/');
    for (let i = 1; i < parts.length; i++) assert(!files.has(parts.slice(0,i).join('/')), 'ZIP 文件与目录冲突');
  }
  return records;
}
export function extractArchive(records, output) {
  const out = path.resolve(output);
  assert(!fs.existsSync(out), '解压目录已存在；请选择全新独立目录');
  // All entries have already been checked; never merge with user data.
  fs.mkdirSync(out, { recursive: true });
  for (const r of records) {
    const target = path.join(out, r.name);
    if (r.directory) fs.mkdirSync(target, { recursive: true });
    else {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, r.data, { flag: 'wx' });
    }
  }
  return out;
}
