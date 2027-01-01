import fs from "node:fs/promises";
import path from "node:path";
import { startServer, LAB_ROOT } from "./server.mjs";
import { loadConfig, validateFlow } from "./lib/config.mjs";
const args = process.argv.slice(2);
const get = (flag, fallback) => {
  const i = args.indexOf(flag);
  return i < 0 ? fallback : args[i + 1];
};
const app = await startServer({ port: 0, ...(get('--out')?{artifactsDir:path.resolve(get('--out'))}:{}) });
try {
  const config = await loadConfig(
    path.resolve(get("--config", path.join(LAB_ROOT, "configs/demo.json"))),
  );
  const flow = JSON.parse(
    await fs.readFile(
      path.resolve(get("--flow", path.join(LAB_ROOT, "flows/demo.json"))),
      "utf8",
    ),
  );
  validateFlow(flow, config);
  if(flow.timing?.afterActionMs!==undefined)config.afterActionMs=flow.timing.afterActionMs;
  await app.session.start(config);
  for (const step of flow.steps) await app.session.perform(step);
  const report = JSON.parse(
    await fs.readFile(path.join(app.session.outputDir, "report.json"), "utf8"),
  );
  console.log(
    JSON.stringify(
      {
        passed: report.passed,
        report: path.join(app.session.outputDir, "report.html"),
        checkpoints: report.checkpoints.map((c) => ({
          name: c.name,
          diffRatio: c.metrics.diffRatio,
          stateEqual: c.stateEqual,
          runtimeErrors: c.runtimeErrors,
          passed: c.passed,
        })),
      },
      null,
      2,
    ),
  );
  process.exitCode = report.passed ? 0 : 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
} finally {
  await app.close();
}
