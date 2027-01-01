import fs from "node:fs/promises";
import path from "node:path";
export const escapeHTML = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export async function writeReport(directory, report) {
  await fs.writeFile(
    path.join(directory, "report.json"),
    JSON.stringify(report, null, 2),
  );
  const e = escapeHTML,
    pct = (x) => (x * 100).toFixed(3) + "%";
  const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>还原度检查报告</title><style>body{margin:40px auto;max-width:1280px;padding:0 24px;font:15px/1.7 system-ui;background:#f5f6f4;color:#1d3439}h1{font-size:32px}h2{margin-top:40px}code,pre{background:#e4e9e7;padding:8px;white-space:pre-wrap;overflow-wrap:anywhere}.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}.grid img{width:100%;border:1px solid #ccd5d2}.good{color:#167352}.bad{color:#c43e42}table{border-collapse:collapse;width:100%}td,th{text-align:left;border-bottom:1px solid #ccd5d2;padding:10px}a{color:#277c83}small{color:#5c7176}@media(max-width:700px){.grid{grid-template-columns:repeat(2,1fr)}}details{margin:12px 0}</style><h1>HTML 还原度检查</h1><p>${e(report.name)} · ${e(report.createdAt)}</p><p class="${report.passed ? "good" : "bad"}">${report.passed ? "通过所有检查点" : "未通过 / 存在运行异常"} · ${report.checkpoints.length} 个检查点 · 差异像素上限 ${pct(report.config.comparison.maxDiffRatio)}</p><p>差异率 = 超出颜色阈值的像素 / 未忽略像素。它不是人类感知的“还原度百分比”。截图只验证当前浏览器环境，平台兼容性另行验收。</p><p><a href="flow.json">回放操作 JSON</a> · <a href="report.json">完整报告 JSON</a></p><table><tr><th>检查点</th><th>差异率</th><th>画面</th><th>状态</th><th>运行</th></tr>${report.checkpoints.map((c) => `<tr><td><a href="#${e(c.id)}">${e(c.name)}</a></td><td>${pct(c.metrics.diffRatio)}</td><td>${c.metrics.passed ? "通过" : "偏差超限"}</td><td>${c.stateEqual === null ? "未提供状态钩子" : c.stateEqual ? "一致" : "不一致"}</td><td>${c.runtimeErrors ? c.runtimeErrors + " 条异常" : "正常"}</td></tr>`).join("")}</table>${report.checkpoints
    .map(
      (c) =>
        `<section id="${e(c.id)}"><h2>${e(c.name)}</h2><p>差异 ${pct(c.metrics.diffRatio)} · ${c.metrics.diffPixels} px · 差异包围盒（CSS px） <code>${e(JSON.stringify(c.metrics.bounds))}</code></p><p><a href="${e(c.files.layout)}">参考页布局、字体和素材测量 JSON</a></p><div class="grid">${[
          ["reference", "参考 DOM"],
          ["candidate", "候选 Canvas/WebGL"],
          ["overlay", "50% 叠加"],
          ["heatmap", "差异热图"],
        ]
          .map(
            ([k, label]) =>
              `<div><b>${label}</b><a href="${e(c.files[k])}"><img loading="lazy" src="${e(c.files[k])}"></a></div>`,
          )
          .join(
            "",
          )}</div>${c.metrics.regions.length ? `<pre>${e(JSON.stringify(c.metrics.regions, null, 2))}</pre>` : ""}<details><summary>业务状态与渲染诊断</summary><pre>${e(JSON.stringify({ reference: c.reference, candidate: c.candidate }, null, 2))}</pre></details></section>`,
    )
    .join(
      "",
    )}<h2>运行日志 / 资源异常</h2><pre>${e(JSON.stringify(report.diagnostics, null, 2))}</pre><h2>环境与阈值</h2><pre>${e(JSON.stringify({ environment: report.environment, config: report.config }, null, 2))}</pre></html>`;
  await fs.writeFile(path.join(directory, "report.html"), html);
}
