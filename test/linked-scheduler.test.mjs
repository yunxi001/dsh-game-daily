import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { fixture } from './fixtures/linked.mjs';
import { linkedTaskPlan } from '../lib/linked-host.mjs';
import { readJsonSafe } from '../lib/report.mjs';
const script = fileURLToPath(new URL('../automation/game-daily-register.ps1', import.meta.url));
const wrapper = fileURLToPath(new URL('./fixtures/scheduler.ps1', import.meta.url));
const json = (file) => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
test('真实 PowerShell 解释注册脚本，所有调度接口用 mock：525 分钟且只含联动任务', { skip: process.platform !== 'win32' }, () => {
  const f = fixture(); try {
    fs.mkdirSync(path.join(f.stateDir, 'automation'));
    const plan = linkedTaskPlan(f.stateDir, f.config, { taskPrefix: 'isolated-', profile: 'headless' });
    fs.writeFileSync(path.join(f.stateDir, 'automation', 'linked-tasks.json'), JSON.stringify(plan));
    const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', wrapper, '-StateDir', f.stateDir, '-ScriptPath', script], { encoding: 'utf8', windowsHide: true, timeout: 30000 });
    if (result.error) throw result.error;
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.ok(fs.existsSync(path.join(f.stateDir, 'settings-captured.json')), result.stderr || result.stdout);
    assert.equal(json(path.join(f.stateDir, 'settings-captured.json')).Minutes, 525);
    assert.match(json(path.join(f.stateDir, 'action-captured.json')).Argument, /run-linked\.mjs/);
    const registration = json(path.join(f.stateDir, 'automation', 'linked-register-result.json'));
    assert.equal(registration.tasks.length, 1); assert.equal(registration.tasks[0].action, 'would-register'); assert.equal(registration.dryRun, true);
    assert.equal(readJsonSafe(path.join(f.stateDir, 'automation', 'linked-register-result.json')).ok, true);
  } finally { f.dispose(); }
});
