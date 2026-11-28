import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { fixture } from './fixtures/linked.mjs';
const worker = fileURLToPath(new URL('./lock-worker.mjs', import.meta.url));
function run(dir, mode) {
  const child = spawn(process.execPath, [worker, dir, mode || ''], { windowsHide: true });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });
  return new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, output }));
  });
}
test('真实独立 Node 进程竞争同一隔离锁，只有一个持锁', async () => {
  const f = fixture(); try { const reports = await Promise.all([run(f.stateDir), run(f.stateDir), run(f.stateDir)]); assert.equal(reports.filter((row) => row.code === 0).length, 1); assert.equal(reports.filter((row) => row.code === 2).length, 2); } finally { f.dispose(); }
});
test('子进程自然退出留下锁后，下一个进程可以回收', async () => {
  const f = fixture(); try { assert.equal((await run(f.stateDir, 'orphan')).code, 0); const next = await run(f.stateDir); assert.equal(next.code, 0, next.output); } finally { f.dispose(); }
});
