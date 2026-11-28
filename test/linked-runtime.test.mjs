import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { fixture } from './fixtures/linked.mjs';
import { createLinkedRuntime } from '../lib/linked-runtime.mjs';
import { m7aInstallInfo } from '../lib/m7a.mjs';
import { readJsonSafe, writeJson } from '../lib/report.mjs';

function adapterFixture({ badInstall = false } = {}) {
  const f = fixture();
  const root = path.join(f.stateDir, 'tool');
  fs.mkdirSync(path.join(root, 'User', 'OneDragon'), { recursive: true });
  fs.mkdirSync(path.join(root, 'logs', 'runs'), { recursive: true });
  fs.mkdirSync(path.join(root, 'log'), { recursive: true });
  writeJson(path.join(root, 'User', 'config.json'), { selectedOneDragonFlowConfigName: '打本' });
  writeJson(path.join(root, 'User', 'OneDragon', '打本.json'), { Name: '打本', CompletionAction: '关闭游戏和软件' });
  for (const name of ['m7a.exe', 'BetterGI.exe', 'March7th Assistant.exe']) fs.writeFileSync(path.join(root, name), '');
  const key = 'DSH_GAME_DAILY_M7A_ROOT';
  const prior = process.env[key];
  process.env[key] = root;
  let m7a;
  try { m7a = m7aInstallInfo(); }
  finally { if (prior === undefined) delete process.env[key]; else process.env[key] = prior; }
  assert.equal(m7a.install?.exe, path.join(root, 'm7a.exe'));
  if (badInstall) delete m7a.install.exe;
  const info = (exe) => ({ ok: true, root, exe: path.join(root, exe) });
  const calls = [], processes = [];
  let brightness = 70, status = { first_run_completed: true, game_path_exists: true, active_run: null };
  let child;
  const system = async (action, request) => {
    calls.push({ action, request });
    if (f.failAction === action) throw new Error('模拟权限不足');
    if (action === 'snapshot') {
      if (f.snapshotError) throw new Error('模拟进程快照失败');
      return { ok: true, processes: f.incompleteSnapshot ? null : [...processes], jobMembers: request.jobId ? (f.members || processes.filter((item) => item.inJob).map((item) => item.pid)) : undefined, jobGone: f.jobGone === true };
    }
    if (action === 'input-idle') return { ok: true, observed: f.inputObserved !== false, idle: f.inputIdle !== false };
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
    tools: { m7a, bgi: info('BetterGI.exe'),
      async command(exe, args) { calls.push({ action: 'command', exe, args }); if (args.includes('--control')) status.active_run = null; return JSON.stringify(status); },
      launch(exe, args) {
        calls.push({ action: 'launch', exe, args });
        child = new EventEmitter(); child.stdout = new PassThrough(); child.stderr = new PassThrough(); child.pid = 100;
        const createdAt = Date.now();
        processes.push({ pid: 100, parent: process.pid, path: exe, name: path.basename(exe), birth: new Date(createdAt).toISOString(), createdAt, inJob: true });
        processes.push({ pid: 101, parent: 100, path: 'C:\\Game\\StarRail.exe', name: exe.endsWith('m7a.exe') ? 'StarRail.exe' : 'YuanShen.exe', birth: new Date(createdAt).toISOString(), createdAt, inJob: true });
        f.afterLaunch?.();
        return child;
      },
    },
  });
  const ctx = { stateDir: f.stateDir, runId: 'runtime-test', lease: {}, config: { ...f.config, foregroundGuard: false }, deadline: Date.now() + 300_000, stop: () => false, persistHandle(handle) { f.handle = handle; } };
  return Object.assign(f, { runtime, root, ctx, calls, processes, getChild: () => child, getBrightness: () => brightness, setBrightness: (value) => { brightness = value; }, setStatus: (value) => { status = value; } });
}

function writeM7aRecord(f, handle, changes = {}) {
  const root = f.processes.find((row) => row.pid === 100);
  const record = { run_id: 'run-bound', task: 'main', status: 'success', exit_code: 0, pid: root.pid, pid_create_time: root.createdAt / 1000, started_at: new Date(handle.launchedAt).toISOString(), ended_at: new Date().toISOString(), ...changes };
  writeJson(path.join(f.root, 'logs', 'runs', 'run-bound.json'), record);
}

const selection = (name) => `[08:00:00 INF] 启用一条龙配置：${name}\n`;
const finish = '[08:01:00 INF] 一条龙和配置组任务结束\n';
function exitBettergi(f, code = 0) {
  f.processes.splice(f.processes.findIndex((row) => row.pid === 100), 1);
  f.getChild().emit('exit', code);
}
function closeBettergi(f, code = 0) {
  exitBettergi(f, code);
  f.getChild().emit('close', code);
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
  const f = adapterFixture(); try {
    f.processes.push({ pid: 90, name: 'March7th Launcher.exe', path: 'C:\\existing.exe', birth: 'old' });
    assert.equal((await f.runtime.prepare(f.ctx)).ok, false);
    await f.runtime.restore(f.ctx);
    assert.ok(!f.calls.some((row) => ['terminate', 'input-idle', 'release-input', 'focus'].includes(row.action)));
  } finally { f.dispose(); }
});
test('三月七路径缺失时预检和启动均拒绝，未调用启动接口', async () => {
  const f = adapterFixture({ badInstall: true });
  try {
    await assert.rejects(() => f.runtime.prepare(f.ctx), /m7a.exe/);
    await assert.rejects(() => f.runtime.start('sr', f.ctx), /m7a.exe/);
    assert.ok(!f.calls.some((row) => row.action === 'launch'));
  } finally { f.dispose(); }
});
test('M7A 实际适配绑定新记录，main/None 命令不改配置', async () => {
  const f = adapterFixture(); try {
    const handle = await f.runtime.start('sr', f.ctx);
    writeM7aRecord(f, handle);
    f.getChild().emit('exit', 0);
    f.processes.splice(f.processes.findIndex((row) => row.pid === 100), 1);
    const result = await f.runtime.poll('sr', handle, f.ctx);
    // 父进程在启动时已记录，记录编号仍可由同轮身份核对。
    assert.equal(handle.runId, 'run-bound'); assert.equal(result.record.run_id, handle.runId); assert.equal(result.running, false); assert.equal(result.exitCode, 0);
    assert.deepEqual(f.calls.find((row) => row.action === 'launch').args, ['main', '--after-finish', 'None', '--non-interactive', '--json']);
  } finally { f.dispose(); }
});
test('BetterGI 旧日志、截断、轮转及外部新写入不参与判定，只认本轮标准输出', async () => {
  const f = adapterFixture(); try {
    const log = path.join(f.root, 'log', 'better-genshin-impact20261128.log');
    fs.writeFileSync(log, selection('打本') + finish);
    const handle = await f.runtime.start('genshin', f.ctx);
    assert.equal((await f.runtime.poll('genshin', handle, f.ctx)).done, false);
    fs.writeFileSync(log, '');
    fs.renameSync(log, `${log}.old`);
    fs.writeFileSync(log, selection('打本') + finish);
    assert.equal((await f.runtime.poll('genshin', handle, f.ctx)).done, false);
    const stream = f.getChild().stdout;
    stream.write(selection('打本') + '[08:00:30 INF] 一条龙任务执行: 1/2\n' + finish.slice(0, -1));
    assert.equal((await f.runtime.poll('genshin', handle, f.ctx)).done, false);
    stream.write('\n');
    const finishing = await f.runtime.poll('genshin', handle, f.ctx);
    assert.equal(finishing.status, 'finishing');
    assert.equal(finishing.done, false);
    closeBettergi(f);
    const result = await f.runtime.poll('genshin', handle, f.ctx);
    assert.equal(result.status, 'success'); assert.equal(result.since, handle.logSince);
    assert.equal(readJsonSafe(path.join(f.stateDir, 'linked', f.ctx.runId, 'genshin-evidence.json')).source, 'stdout');
  } finally { f.dispose(); }
});
test('BetterGI 本轮错误即使有结束标记也不成功', async () => {
  const f = adapterFixture(); try { const handle = await f.runtime.start('genshin', f.ctx); f.getChild().stdout.write(selection('打本') + '[08:00:30 ERR] 失败\n' + finish); closeBettergi(f); assert.equal((await f.runtime.poll('genshin', handle, f.ctx)).status, 'failed'); } finally { f.dispose(); }
});
for (const [name, output] of [['配置名前缀', selection('打本2') + finish], ['重复配置启动', selection('打本') + selection('打本') + finish], ['仅进度计数', '[08:00:00 INF] 一条龙任务执行: 1/2\n' + finish]]) test(`BetterGI 拒绝${name}`, async () => {
  const f = adapterFixture(); try { const handle = await f.runtime.start('genshin', f.ctx); f.getChild().stdout.write(output); closeBettergi(f); assert.equal((await f.runtime.poll('genshin', handle, f.ctx)).status, 'unknown'); } finally { f.dispose(); }
});
test('本轮外 BetterGI 并发出现时即使有完成输出也拒绝', async () => {
  const f = adapterFixture(); try {
    const handle = await f.runtime.start('genshin', f.ctx);
    f.getChild().stdout.write(selection('打本') + finish);
    f.processes.push({ pid: 200, parent: 0, name: 'BetterGI.exe', path: handle.exe, birth: 'external', createdAt: Date.now() });
    await assert.rejects(() => f.runtime.poll('genshin', handle, f.ctx), /容器外/);
  } finally { f.dispose(); }
});
for (const scenario of ['owned', 'reused', 'unknown', 'permission']) test(`清理适配：${scenario}`, async () => {
  const f = adapterFixture(); try {
    const handle = await f.runtime.start('sr', f.ctx);
    const item = f.processes.pop();
    f.processes.push(scenario === 'reused' ? { ...item, birth: 'reused', inJob: false } : item);
    if (scenario === 'unknown') {
      handle.owned = handle.owned.filter((row) => row.pid !== item.pid);
      f.processes[1].parent = 0;
      f.processes[1].inJob = false;
      writeJson(path.join(f.stateDir, 'linked', f.ctx.runId, 'sr-handle.json'), handle);
    }
    if (scenario === 'permission') f.failAction = 'terminate';
    const result = await f.runtime.cleanup('sr', handle, f.ctx);
    assert.equal(result.ok, scenario === 'owned');
    if (scenario === 'reused' || scenario === 'unknown') assert.ok(!f.calls.some((row) => row.action === 'terminate' && row.request.pid === item.pid));
    if (scenario === 'owned') assert.equal(f.processes.length, 0);
  } finally { f.dispose(); }
});
test('停止三月七只发送指定本轮编号，编号不同拒绝发送', async () => {
  const f = adapterFixture(); try {
    const handle = await f.runtime.start('sr', f.ctx);
    writeM7aRecord(f, handle);
    f.setStatus({ active_run: { run_id: 'someone-else' } });
    const result = await f.runtime.cleanup('sr', handle, f.ctx);
    assert.equal(result.ok, false); assert.ok(!f.calls.some((row) => row.action === 'command' && row.args.includes('--control')));
  } finally { f.dispose(); }
});
test('三月七停止使用本轮编号且停止后复查活动状态', async () => {
  const f = adapterFixture(); try {
    const handle = await f.runtime.start('sr', f.ctx);
    writeM7aRecord(f, handle);
    f.setStatus({ active_run: { run_id: 'run-bound' } });
    const result = await f.runtime.cleanup('sr', handle, f.ctx);
    assert.equal(result.ok, true);
    assert.deepEqual(f.calls.find((row) => row.action === 'command' && row.args.includes('--control')).args, ['--control', 'run-bound', 'stop', '--json']);
  } finally { f.dispose(); }
});
test('联动只启动已核实路径的游戏工具，守护单次执行且没有 AI 或独立守护子进程', async () => {
  const f = adapterFixture(); try {
    f.ctx.config.foregroundGuard = true;
    const handle = await f.runtime.start('sr', f.ctx);
    await f.runtime.poll('sr', handle, f.ctx);
    assert.deepEqual(f.calls.filter((row) => row.action === 'launch').map((row) => path.basename(row.exe)), ['m7a.exe']);
    assert.equal(f.calls.find((row) => row.action === 'focus').request.pid, 101);
    assert.ok(!('observer' in handle) && !('guard' in handle));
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
test('第一次核验前 PID 已变成其他进程，不认领也不终止', async () => {
  const f = adapterFixture();
  try {
    f.afterLaunch = () => Object.assign(f.processes[0], { name: 'editor.exe', path: 'C:\\Tools\\editor.exe', birth: 'reused', parent: 42 });
    await assert.rejects(() => f.runtime.start('sr', f.ctx), /无法确认本轮启动进程身份/);
    await assert.rejects(() => f.runtime.cleanup('sr', f.handle, f.ctx), /无法确认本轮启动进程身份/);
    assert.ok(!f.calls.some((row) => row.action === 'terminate'));
  } finally { f.dispose(); }
});
test('启动后首次快照失败，已留启动意图，冷恢复不能省略未识别进程', async () => {
  const f = adapterFixture();
  try {
    f.afterLaunch = () => { f.snapshotError = true; };
    await assert.rejects(() => f.runtime.start('sr', f.ctx), /快照失败/);
    const persisted = readJsonSafe(path.join(f.stateDir, 'linked', f.ctx.runId, 'sr-handle.json'));
    assert.equal(persisted.launch, 'pending');
    assert.equal(persisted.launchPid, 100);
    const cold = createLinkedRuntime({ stateDir: f.stateDir, system: async (action) => {
      assert.equal(action, 'preflight');
      return { ok: true };
    } });
    const result = await cold.recover({ runId: f.ctx.runId, stages: [{ game: 'sr', launchIntent: true, handle: persisted }] }, f.ctx);
    assert.equal(result.ok, false);
    assert.match(result.error, /无法证明残留进程归属/);
    f.snapshotError = false;
    assert.equal((await f.runtime.cleanup('sr', f.handle, f.ctx)).ok, true);
  } finally { f.dispose(); }
});
test('BetterGI 的收工持续超过两秒，仍等到退出和输出关闭，尾部错误使结果失败', async () => {
  const f = adapterFixture();
  try {
    const handle = await f.runtime.start('genshin', f.ctx);
    f.getChild().stdout.write(selection('打本') + finish);
    for (const seconds of [0, 1, 2, 3]) {
      const result = await f.runtime.poll('genshin', handle, { ...f.ctx, now: () => Date.now() + seconds * 1000 });
      assert.equal(result.status, 'finishing');
      assert.equal(result.done, false);
    }
    exitBettergi(f);
    assert.equal((await f.runtime.poll('genshin', handle, f.ctx)).done, false);
    f.getChild().stdout.write('[08:01:04 ERR] 收工请求失败\n');
    f.getChild().emit('close', 0);
    assert.equal((await f.runtime.poll('genshin', handle, f.ctx)).status, 'failed');
    assert.ok(!f.calls.some((row) => row.action === 'terminate'));
  } finally { f.dispose(); }
});
test('BetterGI 输出已关闭但退出码非零或进程表仍在，均不得成功', async () => {
  const f = adapterFixture();
  try {
    const handle = await f.runtime.start('genshin', f.ctx);
    f.getChild().stdout.write(selection('打本') + finish);
    f.getChild().emit('exit', 1);
    f.getChild().emit('close', 1);
    assert.equal((await f.runtime.poll('genshin', handle, f.ctx)).done, false);
    f.processes.shift();
    assert.equal((await f.runtime.poll('genshin', handle, f.ctx)).status, 'failed');
  } finally { f.dispose(); }
});
for (const [label, settings, pattern] of [
  ['内部名称不同', { Name: '其他', CompletionAction: '关闭软件' }, /内部名称不一致/],
  ['关机', { Name: '打本', CompletionAction: '关机' }, /收工动作「关机」/],
  ['未知动作', { Name: '打本', CompletionAction: '睡眠' }, /收工动作「睡眠」/],
  ['不退出软件', { Name: '打本', CompletionAction: '关闭游戏' }, /无法用于联动/],
]) test(`BetterGI 在启动前拒绝${label}`, async () => {
  const f = adapterFixture();
  try {
    writeJson(path.join(f.root, 'User', 'OneDragon', '打本.json'), settings);
    await assert.rejects(() => f.runtime.start('genshin', f.ctx), pattern);
    assert.ok(!f.calls.some((row) => row.action === 'launch'));
  } finally { f.dispose(); }
});
test('BetterGI 重名配置导致命令行选择不唯一，拒绝启动', async () => {
  const f = adapterFixture();
  try {
    writeJson(path.join(f.root, 'User', 'OneDragon', '副本.json'), { Name: '打本', CompletionAction: '关机' });
    await assert.rejects(() => f.runtime.start('genshin', f.ctx), /内部名称重复/);
    assert.ok(!f.calls.some((row) => row.action === 'launch'));
  } finally { f.dispose(); }
});
test('BetterGI 在准备与实际启动之间，或写入启动意图时发生配置变化，均阻断', async () => {
  const before = adapterFixture();
  const intent = adapterFixture();
  try {
    await before.runtime.prepare(before.ctx);
    writeJson(path.join(before.root, 'User', 'OneDragon', '打本.json'), { Name: '打本', CompletionAction: '关闭软件' });
    await assert.rejects(() => before.runtime.start('genshin', before.ctx), /准备后发生变化/);
    intent.ctx.persistHandle = () => { writeJson(path.join(intent.root, 'User', 'OneDragon', '打本.json'), { Name: '打本', CompletionAction: '关闭软件' }); };
    await assert.rejects(() => intent.runtime.start('genshin', intent.ctx), /实际启动前发生变化/);
    assert.ok(![...before.calls, ...intent.calls].some((row) => row.action === 'launch'));
    assert.equal((await intent.runtime.cleanup('genshin', null, intent.ctx)).skipped, true);
  } finally { before.dispose(); intent.dispose(); }
});
test('容器中父进程已退出的助手仍可核验并清理，外部孤儿不认领', async () => {
  const f = adapterFixture();
  try {
    const handle = await f.runtime.start('sr', f.ctx);
    const orphan = { pid: 211, parent: 7777, path: 'C:\\fixture\\helper.exe', name: 'helper.exe', birth: 'in-job', createdAt: Date.now(), inJob: true };
    f.processes.push(orphan, { ...orphan, pid: 212, birth: 'external', inJob: false });
    assert.equal((await f.runtime.cleanup('sr', handle, f.ctx)).ok, true);
    assert.ok(f.calls.some((row) => row.action === 'terminate' && row.request.pid === 211));
    assert.deepEqual(f.processes.map((row) => row.pid), [212]);
  } finally { f.dispose(); }
});
test('无法证明容器成员或输入读取能力时，拒绝启动或清理成功', async () => {
  const before = adapterFixture();
  const after = adapterFixture();
  try {
    before.failAction = 'job-create';
    await assert.rejects(() => before.runtime.start('sr', before.ctx), /权限不足/);
    assert.ok(!before.calls.some((row) => row.action === 'launch'));
    const handle = await after.runtime.start('sr', after.ctx);
    after.members = [100, 101, 999];
    await assert.rejects(() => after.runtime.cleanup('sr', handle, after.ctx), /成员身份不完整/);
    assert.ok(!after.calls.some((row) => row.action === 'terminate'));
    after.members = undefined;
    after.inputObserved = false;
    const result = await after.runtime.cleanup('sr', handle, after.ctx);
    assert.equal(result.ok, false);
    assert.match(result.error, /输入状态采样条件未通过/);
  } finally { before.dispose(); after.dispose(); }
});
for (const type of ['缺少', '损坏', '旧守护或 AI']) test(`恢复阻断：${type}的启动句柄`, async () => {
  const f = adapterFixture();
  try {
    const file = path.join(f.stateDir, 'linked', f.ctx.runId, 'sr-handle.json');
    if (type === '损坏') { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, '{bad'); }
    if (type === '旧守护或 AI') writeJson(file, { game: 'sr', linkedRunId: f.ctx.runId, owned: [], guard: { pid: 201 }, observer: { pid: 202 } });
    const result = await f.runtime.recover({ runId: f.ctx.runId, stages: [{ game: 'sr', launchIntent: true }] }, f.ctx);
    assert.equal(result.ok, false);
    assert.match(result.error, /句柄缺失、损坏或来自旧版/);
    assert.ok(!f.calls.some((row) => row.action === 'terminate'));
  } finally { f.dispose(); }
});
test('活动状态为空但本轮任务仍在或缺少任务 PID 时，不报告已停止', async () => {
  const f = adapterFixture();
  try {
    const handle = await f.runtime.start('sr', f.ctx);
    writeM7aRecord(f, handle);
    assert.equal((await f.runtime.poll('sr', handle, f.ctx)).running, true);
    writeM7aRecord(f, handle, { pid: undefined, pid_create_time: undefined });
    const result = await f.runtime.poll('sr', handle, f.ctx);
    assert.equal(result.running, null);
    assert.equal(result.record, null);
    f.incompleteSnapshot = true;
    await assert.rejects(() => f.runtime.poll('sr', handle, f.ctx), /无法完整读取进程清单/);
  } finally { f.dispose(); }
});
test('前置检查失败后恢复不触碰输入，已启动后的非空闲输入会阻断清理', async () => {
  const before = adapterFixture();
  const started = adapterFixture();
  try {
    before.failAction = 'preflight';
    await assert.rejects(() => before.runtime.prepare(before.ctx), /权限不足/);
    await before.runtime.restore(before.ctx);
    assert.deepEqual(before.calls.map((row) => row.action), ['preflight']);
    const handle = await started.runtime.start('sr', started.ctx);
    started.inputIdle = false;
    const result = await started.runtime.cleanup('sr', handle, started.ctx);
    assert.equal(result.ok, false);
    assert.match(result.error, /无法确认输入已释放/);
    assert.ok(!started.calls.some((row) => row.action === 'release-input'));
  } finally { before.dispose(); started.dispose(); }
});
