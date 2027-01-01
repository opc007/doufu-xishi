#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { isEntry } from './cli-entry.mjs';
import { verifyAcceptance } from './verify-acceptance.mjs';
import { createHash } from 'node:crypto';

const scripts = path.dirname(fileURLToPath(import.meta.url));

export async function completeConversion(values, { runBuild = spawnSync } = {}) {
  if (!values.plan || !values.project || !values.out) {
    throw Error('Usage: complete-conversion.mjs --plan acceptance-plan.json --project /export --out /deliverables/upload.zip [--local-only]');
  }
  for (const key of Object.keys(values)) {
    if (!['plan','project','out','local-only'].includes(key)) throw Error('Unsupported option: '+key);
  }

  const project = path.resolve(values.project);
  const out = path.resolve(values.out);
  const result = await verifyAcceptance(path.resolve(values.plan), path.join(project, 'package'));
  if (!result.passed) throw Error('Acceptance gate rejected packaging:\n' + result.failures.join('\n'));

  await fs.mkdir(path.dirname(out), { recursive: true });
  const audit = path.join(path.dirname(out), 'package-audit.json');
  execFileSync(process.execPath, [path.join(scripts, 'audit-package.mjs'), '--project', project, '--out', audit], { stdio: 'inherit' });

  const build = [path.join(scripts, 'build-upload.mjs'), '--project', project, '--out', out, '--frozen'];
  const execution = runBuild(process.execPath, build, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  if (execution.error) throw execution.error;
  if (execution.status !== 0) {
    if (execution.stdout) console.error(execution.stdout.trim());
    throw Error('本地打包或包体检查失败，请检查本次报告');
  }
  const packaged = JSON.parse(execution.stdout);
  if (packaged.success !== true || packaged.output !== out || packaged.requiresReacceptance !== false) {
    throw Error('未取得本次已验收构建的冻结包');
  }
  const sha256 = createHash('sha256').update(await fs.readFile(out)).digest('hex');
  const check = JSON.parse(await fs.readFile(out + '.preflight.json','utf8'));
  if (packaged.sha256 !== sha256 || check.sha256 !== sha256 || check.frozen !== true ||
      check.archive?.passed !== true || check.archive?.sourceAudit?.passed !== true ||
      check.requiresReacceptance !== false || check.platformVerified !== false) {
    throw Error('交付 ZIP 与本地冻结包检查结果不一致');
  }
  return {
    passed: true, localAcceptancePassed: true, localPoints: result.points, archive: out,
    sha256, mode: 'local-only', platformVerified: false
  };
}

if (isEntry(import.meta)) {
  const { values } = parseArgs({ options: {
    plan: { type: 'string' },
    project: { type: 'string' },
    out: { type: 'string' },
    'local-only': { type: 'boolean' },
  } });
  console.log(JSON.stringify(await completeConversion(values)));
}
