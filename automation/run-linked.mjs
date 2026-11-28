#!/usr/bin/env node
// 真实入口：手动与排班共用；无配置摘要授权时直接拒绝，测试仅调用注入 runtime 的控制器。
import path from 'node:path';
import fs from 'node:fs';
import { normalizeLinkedConfig, requireLinkedAiRoute } from '../lib/linked-config.mjs';
import { runLinked } from '../lib/linked-runner.mjs';
import { createLinkedRuntime } from '../lib/linked-runtime.mjs';
import { checkLinkedAuthorization } from '../lib/linked-host.mjs';
import { readJsonSafe, writeJson } from '../lib/report.mjs';

const argv = process.argv.slice(2);
const argument = (key, fallback) => { const index = argv.indexOf(key); return index >= 0 ? argv[index + 1] : fallback; };
try {
  const dir = argument('--state-dir');
  if (!dir) throw new Error('缺少 --state-dir');
  const stateDir = path.resolve(dir);
  const trigger = argument('--trigger', 'schedule');
  const config = normalizeLinkedConfig(readJsonSafe(path.join(stateDir, 'state.json'))?.linked);
  checkLinkedAuthorization(stateDir, config, trigger === 'manual' ? 'run' : 'schedule');
  if (trigger === 'schedule' && !config.enabled) process.exit(0);
  const result = await runLinked({ stateDir, config, trigger, aiRoute: requireLinkedAiRoute(config), runtime: createLinkedRuntime({ stateDir }) });
  writeJson(path.join(stateDir, 'linked', 'worker-result.json'), { ...result, returnedAt: new Date().toISOString() });
  process.stdout.write(`${JSON.stringify(result)}\n`);
  process.exitCode = result.ok || result.skipped ? 0 : 1;
} catch (error) {
  process.stderr.write(`联动运行失败：${error.message}\n`);
  const dir = argument('--state-dir');
  if (dir && fs.existsSync(path.resolve(dir))) writeJson(path.join(path.resolve(dir), 'linked', 'worker-result.json'), { ok: false, error: error.message, returnedAt: new Date().toISOString() });
  process.exitCode = 1;
}
