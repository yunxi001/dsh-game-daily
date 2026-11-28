import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
for (const args of [['test/check-syntax.mjs'], ['test/smoke.mjs'], ['--test', 'test/linked.test.mjs', 'test/linked-runtime.test.mjs', 'test/linked-ui.test.mjs', 'test/linked-lock.test.mjs', 'test/linked-scheduler.test.mjs', 'test/linked-ai.test.mjs']]) {
  const result = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit', windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
