#!/usr/bin/env node
/**
 * engine-detect.mjs — 判断包是模板包还是引擎包
 *
 * 用法：node engine-detect.mjs --dir <EXPORT_DIR>
 * 输出：stdout JSON { isTemplatePackage, evidence[] }
 *
 * 只判断「是不是模板包」，不识别具体引擎类型；引擎类型由创作者指定 --engine，
 * 最终识别以 Yoola 服务端为准。
 */
import fs from 'node:fs'
import path from 'node:path'

export function detectTemplatePackage(packageDir) {
  if (!fs.existsSync(packageDir)) {
    return { isTemplatePackage: false, evidence: [] }
  }

  const evidence = []
  if (fs.existsSync(path.join(packageDir, 'gameplay'))) evidence.push('gameplay/')
  if (fs.existsSync(path.join(packageDir, 'kwaiStandard', 'main.js'))) evidence.push('kwaiStandard/main.js')
  if (fs.existsSync(path.join(packageDir, 'index.html'))) evidence.push('index.html')

  let isFrogProject = false
  try {
    const config = JSON.parse(fs.readFileSync(path.join(packageDir, 'project.config.json'), 'utf8'))
    isFrogProject = config.engine_type === 'frog'
    if (isFrogProject) evidence.push('project.config.json:engine_type=frog')
  } catch {}

  const hasTemplateShell = evidence.includes('kwaiStandard/main.js') && evidence.includes('index.html')
  return { isTemplatePackage: hasTemplateShell && (isFrogProject || evidence.includes('gameplay/')), evidence }
}

if (import.meta.url === `file://${path.resolve(process.argv[1])}`) {
  const args = {}
  for (let i = 0; i < process.argv.length; i += 1) {
    if (process.argv[i].startsWith('--')) {
      args[process.argv[i].slice(2)] = process.argv[i + 1]
      i += 1
    }
  }
  if (!args.dir) {
    console.log(JSON.stringify({ success: false, error: '用法：node engine-detect.mjs --dir <EXPORT_DIR>' }))
    process.exit(1)
  }
  const result = detectTemplatePackage(path.join(path.resolve(args.dir), 'package'))
  console.log(JSON.stringify({ success: true, ...result }, null, 2))
}
