import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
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
test('原生 Windows 容器跟踪父进程已退出的测试后代，容器关闭时回收', { skip: process.platform !== 'win32' }, async () => {
  const f = fixture();
  try {
    const file = (relative) => fileURLToPath(new URL(relative, import.meta.url));
    const run = spawnSync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-File', file('./fixtures/job-worker.ps1'),
      '-JobSource', file('../automation/linked-job.cs'), '-NodeExe', process.execPath,
      '-OrphanScript', file('./fixtures/job-orphan.mjs'), '-PidFile', path.join(f.stateDir, 'leaf.txt'),
    ], { encoding: 'utf8', windowsHide: true, timeout: 30000 });
    if (run.error) throw run.error;
    assert.equal(run.status, 0, run.stderr || run.stdout);
    const result = JSON.parse(run.stdout);
    assert.ok(result.members.includes(result.leaf));
    const deadline = Date.now() + 2000;
    while (true) {
      try { process.kill(result.leaf, 0); }
      catch (error) { assert.equal(error.code, 'ESRCH'); break; }
      assert.ok(Date.now() < deadline, '测试容器关闭后，自建进程仍在');
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  } finally { f.dispose(); }
});
