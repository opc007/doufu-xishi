import path from 'node:path'

const VALID_FILE_EXTENSION_SUFFIX_LIST = [
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'js', 'json', 'cer', 'obj',
  'dae', 'fbx', 'mtl', 'stl', '3ds', 'mp3', 'pvr', 'wav', 'plist', 'ttf',
  'fnt', 'gz', 'ccz', 'm4a', 'mp4', 'bmp', 'atlas', 'swf', 'ani', 'part',
  'proto', 'bin', 'sk', 'mipmaps', 'txt', 'zip', 'tt', 'map', 'ogg', 'silk',
  'dbbin', 'dbmv', 'etc', 'lmat', 'lm', 'ls', 'lh', 'lani', 'lav', 'lsani',
  'ltc', 'aac', 'astc', 'br', 'csv', 'cur', 'dat', 'dds', 'glb', 'gltf',
  'ico', 'ktx', 'lmani', 'lml', 'pkm', 'prefab', 'scene', 'skel', 'wasm',
  'xml', 'ltcb', 'data', 'tmx'
]

const EXCLUDE_PATTERNS = [
  /(^|\/)node_modules\//,
  /(^|\/)\.git(\/|$)/,
  /(^|\/)tmp\//,
  /(^|\/)\.[^/]+\//,
  /(^|\/)\.[^/]+$/,
  /\.map$/i,
  /\.md$/i,
  /\.(zip|tar|gz|tgz|log)$/i,
  /(^|\/)(build|test|tests)(\/|$)/i
]

function toZipPath(filePath) {
  return filePath.split(path.sep).join('/').replace(/^\.\//, '')
}

export function isZipFileAllowed(relativePath) {
  const normalized = toZipPath(relativePath)
  const extension = path.posix.extname(normalized).slice(1).toLowerCase()
  if (normalized === 'index.html') return true
  if (extension === 'html' || extension === 'css') return false
  return VALID_FILE_EXTENSION_SUFFIX_LIST.includes(extension)
}

export function isZipFileExcluded(relativePath) {
  return EXCLUDE_PATTERNS.some((pattern) => pattern.test(toZipPath(relativePath)))
}

export function isZipFileIncluded(relativePath) {
  return isZipFileAllowed(relativePath) && !isZipFileExcluded(relativePath)
}
