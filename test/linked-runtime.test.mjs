import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { fixture } from './fixtures/linked.mjs';
import { createLinkedRuntime } from '../lib/linked-runtime.mjs';
import { readJsonSafe, writeJson } from '../lib/report.mjs';

function adapterFixture() {
  const f = fixture();
  const root = path.join(f.stateDir, 'tool');
  fs.mkdirSync(path.join(root, 'User', 'OneDragon'), { recursive: true });
  fs.mkdirSync(path.join(root, 'logs', 'runs'), { recursive: true });
  fs.mkdirSync(path.join(root, 'log'), { recursive: true });
  writeJson(path.join(root, 'User', 'config.json'), { selectedOneDragonFlowConfigName: '打本' });
  writeJson(path.join(root, 'User', 'OneDragon', '打本.json'), {});
  const info = (exe) => ({ ok: true, root, exe: path.join(root, exe) });
  const calls = [], processes = [];
  let brightness = 70, status = { first_run_completed: true, game_path_exists: true, active_run: null };
  let child;
  const system = async (action, request) => {
    calls.push({ action, request });
    if (f.failAction === action) throw new Error('模拟权限不足');
    if (action === 'snapshot') return { ok: true, processes: [...processes] };
    if (action === 'brightness') {
      if (request.set) brightness = request.value;
      return { ok: true, value: brightness, instance: 'screen-1' };
    }
    if (action === 'terminate') {
      const index = processes.findIndex((row) => row.pid === request.pid);
      if (index >= 0) processes.splice(index, 1);
    }
    return { ok: true };
  };
  const runtime = createLinkedRuntime({ stateDir: f.stateDir, system,
    tools: { m7a: info('m7a.exe'), bgi: info('BetterGI.exe'),
      async command(exe, args) { calls.push({ action: 'command', exe, args }); if (args.includes('--control')) status.active_run = null; return JSON.stringify(status); },
      launch(exe, args) {
        calls.push({ action: 'launch', exe, args });
        child = new EventEmitter(); child.stdout = new PassThrough(); child.stderr = new PassThrough(); child.pid = 100;
        const createdAt = Date.now();
        processes.push({ pid: 100, parent: 0, path: exe, name: path.basename(exe), birth: new Date(createdAt).toISOString(), createdAt });
        processes.push({ pid: 101, parent: 100, path: 'C:\\Game\\StarRail.exe', name: exe.endsWith('m7a.exe') ? 'StarRail.exe' : 'YuanShen.exe', birth: new Date(createdAt).toISOString(), createdAt });
        return child;
      },
    }, observer: async () => {
      const createdAt = Date.now(); processes.push({ pid: 102, parent: 0, name: 'node.exe', path: 'C:\\node.exe', birth: new Date(createdAt).toISOString(), createdAt });
      const dir = path.join(f.stateDir, 'ai-report'); writeJson(path.join(dir, 'report.json'), { status: 'success', notes: '模拟只读观察' });
      return { ok: true, pid: 102, runId: 'ai', runDir: dir };
    },
  });
  const ctx = { stateDir: f.stateDir, runId: 'runtime-test', lease: {}, config: { ...f.config, foregroundGuard: false }, deadline: Date.now() + 300_000, stop: () => false, persistHandle(handle) { f.handle = handle; } };
  return Object.assign(f, { runtime, root, ctx, calls, processes, getChild: () => child, getBrightness: () => brightness, setBrightness: (value) => { brightness = value; }, setStatus: (value) => { status = value; } });
}

test('三轮准备与亮度恢复保留同一原值，不操作空服务清单', async () => {
  const f = adapterFixture(); try {
    f.ctx.config.preparation.dimBrightness = true; f.ctx.config.preparation.brightness = 5;
    for (let round = 0; round < 3; round++) {
      assert.equal((await f.runtime.prepare(f.ctx)).ok, true); assert.equal(f.getBrightness(), 5);
      assert.equal(readJsonSafe(path.join(f.stateDir, 'linked', 'brightness.json')).original, 70);
      assert.equal((await f.runtime.restore(f.ctx)).ok, true); assert.equal(f.getBrightness(), 70);
    }
    assert.ok(!f.calls.some((row) => ['service', 'program', 'power'].includes(row.action)));
  } finally { f.dispose(); }
});
test('重复准备先恢复残留快照，再记录原始亮度，不覆盖成调暗值', async () => {
  const f = adapterFixture(); try {
    f.ctx.config.preparation.dimBrightness = true;
    await f.runtime.prepare(f.ctx); await f.runtime.prepare(f.ctx);
    assert.equal(readJsonSafe(path.join(f.stateDir, 'linked', 'brightness.json')).original, 70);
    await f.runtime.restore(f.ctx); assert.equal(f.getBrightness(), 70);
  } finally { f.dispose(); }
});
test('用户中断后手动改亮度时不覆盖，并保留恢复记录', async () => {
  const f = adapterFixture(); try {
    f.ctx.config.preparation.dimBrightness = true; await f.runtime.prepare(f.ctx); f.setBrightness(35);
    const result = await f.runtime.restore(f.ctx); assert.equal(result.ok, false); assert.equal(f.getBrightness(), 35);
    assert.ok(fs.existsSync(path.join(f.stateDir, 'linked', 'brightness.json')));
  } finally { f.dispose(); }
});
for (const action of ['preflight', 'brightness', 'service', 'program', 'power']) test(`准备权限不足可见：${action}`, async () => {
  const f = adapterFixture(); try {
    f.failAction = action;
    f.ctx.config.preparation = { services: [{ name: 'ExactService', critical: true }], programs: [{ name: 'app.exe', path: 'C:\\app.exe', critical: true }], highPerformance: true, preventSleep: true, dimBrightness: true, brightness: 0 };
    await assert.rejects(() => f.runtime.prepare(f.ctx), /权限不足/);
  } finally { f.dispose(); }
});
test('可选准备项失败记录警告，关键项失败中止', async () => {
  const f = adapterFixture(); try { f.failAction = 'service'; f.ctx.config.preparation.services = [{ name: 'Optional', critical: false }]; const result = await f.runtime.prepare(f.ctx); assert.equal(result.ok, true); assert.equal(result.items[0].ok, false); } finally { f.dispose(); }
});
test('预存 GUI 或游戏会阻断，不终止任何进程', async () => {
  const f = adapterFixture(); try { f.processes.push({ pid: 90, name: 'March7th Launcher.exe', path: 'C:\\existing.exe', birth: 'old' }); assert.equal((await f.runtime.prepare(f.ctx)).ok, false); assert.ok(!f.calls.some((row) => row.action === 'terminate')); } finally { f.dispose(); }
});
test('M7A 实际适配绑定新记录，main/None 命令不改配置', async () => {
  const f = adapterFixture(); try {
    const handle = await f.runtime.start('sr', f.ctx);
    const root = f.processes.find((row) => row.pid === 100);
    const record = { run_id: 'run-bound', task: 'main', status: 'success', exit_code: 0, pid: root.pid, pid_create_time: root.createdAt / 1000, started_at: new Date(handle.launchedAt).toISOString(), ended_at: new Date().toISOString() };
    writeJson(path.join(f.root, 'logs', 'runs', 'run-bound.json'), record);
    f.getChild().emit('exit', 0);
    f.processes.splice(f.processes.findIndex((row) => row.pid === 100), 1);
    const result = await f.runtime.poll('sr', handle, f.ctx);
    // 父进程在启动时已记录，记录编号仍可由同轮身份核对。
    assert.equal(handle.runId, 'run-bound'); assert.equal(result.record.run_id, handle.runId); assert.equal(result.running, false); assert.equal(result.exitCode, 0);
    assert.deepEqual(f.calls.find((row) => row.action === 'launch').args, ['main', '--after-finish', 'None', '--non-interactive', '--json']);
  } finally { f.dispose(); }
});
test('BetterGI 旧结束日志无效；只认游标后的当前配置开始和结束', async () => {
  const f = adapterFixture(); try {
    const log = path.join(f.root, 'log', 'better-genshin-impact20261128.log');
    fs.writeFileSync(log, '一条龙任务执行: 打本\n一条龙和配置组任务结束\n');
    const handle = await f.runtime.start('genshin', f.ctx);
    assert.equal((await f.runtime.poll('genshin', handle, f.ctx)).done, false);
    fs.appendFileSync(log, '一条龙任务执行: 打本\n一条龙和配置组任务结束\n');
    const result = await f.runtime.poll('genshin', handle, f.ctx);
    assert.equal(result.status, 'success'); assert.equal(result.since, handle.logSince);
    fs.writeFileSync(log, ''); await assert.rejects(() => f.runtime.poll('genshin', handle, f.ctx), /截断/);
  } finally { f.dispose(); }
});
test('BetterGI 本轮错误即使有结束标记也不成功', async () => {
  const f = adapterFixture(); try { const log = path.join(f.root, 'log', 'better-genshin-impact20261128.log'); fs.writeFileSync(log, ''); const handle = await f.runtime.start('genshin', f.ctx); fs.appendFileSync(log, '一条龙任务执行: 打本\n[ERR] 失败\n一条龙和配置组任务结束\n'); assert.equal((await f.runtime.poll('genshin', handle, f.ctx)).status, 'failed'); } finally { f.dispose(); }
});
for (const scenario of ['owned', 'reused', 'unknown', 'permission']) test(`清理适配：${scenario}`, async () => {
  const f = adapterFixture(); try {
    const item = { pid: 200, parent: 0, name: 'StarRail.exe', path: 'C:\\Game\\StarRail.exe', birth: 'original', createdAt: Date.now() - 1000 };
    const handle = { game: 'sr', linkedRunId: 'runtime-test', root: f.root, runId: 'run-bound', owned: [{ ...item }], gameStartedAt: item.createdAt };
    f.processes.push(scenario === 'reused' ? { ...item, birth: 'reused' } : item);
    if (scenario === 'unknown') handle.owned = [];
    if (scenario === 'permission') f.failAction = 'terminate';
    const result = await f.runtime.cleanup('sr', handle, f.ctx);
    assert.equal(result.ok, scenario === 'owned');
    if (scenario === 'reused' || scenario === 'unknown') assert.ok(!f.calls.some((row) => row.action === 'terminate'));
    if (scenario === 'owned') assert.equal(f.processes.length, 0);
  } finally { f.dispose(); }
});
test('停止三月七只发送指定本轮编号，编号不同拒绝发送', async () => {
  const f = adapterFixture(); try {
    f.setStatus({ active_run: { run_id: 'someone-else' } });
    const result = await f.runtime.cleanup('sr', { game: 'sr', linkedRunId: 'runtime-test', root: f.root, runId: 'run-bound', owned: [] }, f.ctx);
    assert.equal(result.ok, false); assert.ok(!f.calls.some((row) => row.action === 'command' && row.args.includes('--control')));
  } finally { f.dispose(); }
});
test('三月七停止使用本轮编号且停止后复查活动状态', async () => {
  const f = adapterFixture(); try {
    f.setStatus({ active_run: { run_id: 'run-bound' } });
    const result = await f.runtime.cleanup('sr', { game: 'sr', linkedRunId: 'runtime-test', root: f.root, runId: 'run-bound', owned: [] }, f.ctx);
    assert.equal(result.ok, true);
    assert.deepEqual(f.calls.find((row) => row.action === 'command' && row.args.includes('--control')).args, ['--control', 'run-bound', 'stop', '--json']);
  } finally { f.dispose(); }
});
test('AI 值守提前退出或模型失败立即阻断业务阶段', async () => {
  const f = adapterFixture(); try {
    const handle = await f.runtime.start('sr', f.ctx);
    writeJson(path.join(handle.observer.runDir, 'report.json'), { status: 'failed', generatedBy: 'runner-fallback' });
    await assert.rejects(() => f.runtime.poll('sr', handle, f.ctx), /AI 值守提前失败/);
  } finally { f.dispose(); }
});
test('损坏的亮度快照不会被新一轮覆盖', async () => {
  const f = adapterFixture(); try {
    fs.mkdirSync(path.join(f.stateDir, 'linked'), { recursive: true });
    const file = path.join(f.stateDir, 'linked', 'brightness.json'); fs.writeFileSync(file, '{invalid');
    await assert.rejects(() => f.runtime.prepare(f.ctx), /记录损坏/);
    assert.equal(fs.readFileSync(file, 'utf8'), '{invalid'); assert.equal(f.getBrightness(), 70);
  } finally { f.dispose(); }
});
