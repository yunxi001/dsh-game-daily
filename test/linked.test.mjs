import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { defaultState, normalizeState } from '../lib/state.mjs';
import { defaultLinkedConfig, normalizeLinkedConfig, validateLinkedConfig, outerTimeoutMin, scheduleCycle, LINKED_BUDGET } from '../lib/linked-config.mjs';
import { linkedStatus, requestLinkedStop, validateM7aResult } from '../lib/linked-runner.mjs';
import { authorizeLinked, checkLinkedAuthorization, linkedTaskPlan } from '../lib/linked-host.mjs';
import { acquireRunLock, ownsRunLock } from '../lib/run-lock.mjs';
import { selectedBettergiConfig } from '../lib/linked-runtime.mjs';
import { writeJson } from '../lib/report.mjs';
import { startRun } from '../lib/runner.mjs';
import { fixture } from './fixtures/linked.mjs';

test('旧配置迁移保持单游戏值，联动默认禁用且未选择时间', () => {
  const old = defaultState(); delete old.linked; old.schemaVersion = 1; old.games.sr.timeoutMin = 123; old.games.genshin.timeoutMin = 155;
  const migrated = normalizeState(old);
  assert.equal(migrated.schemaVersion, 2); assert.equal(migrated.games.sr.timeoutMin, 123); assert.equal(migrated.games.genshin.timeoutMin, 155);
  assert.equal(migrated.linked.enabled, false); assert.equal(migrated.linked.schedule.time, '');
  assert.deepEqual(migrated.linked.preparation.services, []); assert.equal(migrated.linked.preparation.highPerformance, false);
});
test('210/270 得到 525，45 分钟涵盖所有非游戏预算', () => {
  const config = normalizeLinkedConfig({ timeouts: { sr: 210, genshin: 270 } });
  assert.equal(outerTimeoutMin(config), 525);
  assert.equal(LINKED_BUDGET.prepare + 2 * LINKED_BUDGET.launch + 2 * LINKED_BUDGET.cleanup + LINKED_BUDGET.restore + LINKED_BUDGET.margin, 45);
});
for (const [value, expected] of [[1, 5], [9999, 1440], [210.4, 210], ['270', 60], [null, 60]]) test(`联动超时规范化 ${value}`, () => assert.equal(normalizeLinkedConfig({ timeouts: { sr: value } }).timeouts.sr, expected));
test('服务和程序清单不接受通配符或相对路径', () => {
  for (const preparation of [{ services: [{ name: 'Dell*' }] }, { programs: [{ name: 'app.exe', path: 'app.exe' }] }, { programs: [{ name: '*.exe', path: 'C:\\app.exe' }] }]) assert.throws(() => validateLinkedConfig(normalizeLinkedConfig({ preparation })));
  assert.doesNotThrow(() => validateLinkedConfig(normalizeLinkedConfig({ preparation: { services: [{ name: 'ExactService' }], programs: [{ name: 'app.exe', path: 'C:\\Tools\\app.exe' }] } })));
});
test('严格串行成功，报告不额外要求 500/500', async () => {
  const f = fixture(); try { const result = await f.run(); assert.equal(result.ok, true); assert.equal(result.outerTimeoutMin, 525); assert.ok(f.events.indexOf('cleanup:sr') < f.events.indexOf('start:genshin')); assert.equal(linkedStatus(f.stateDir).status, 'success'); } finally { f.dispose(); }
});
const invalidResults = {
  '缺记录': () => ({ record: null }),
  '错误编号': (r) => ({ record: { ...r.record, run_id: 'other' } }),
  '旧记录': (r) => ({ record: { ...r.record, started_at: '2020-01-01T00:00:00Z' } }),
  '非 main': (r) => ({ record: { ...r.record, task: 'daily' } }),
  'partial': (r) => ({ record: { ...r.record, status: 'partial' } }),
  'unknown': (r) => ({ record: { ...r.record, status: 'unknown' } }),
  'failed': (r) => ({ record: { ...r.record, status: 'failed' } }),
  '记录非零退出': (r) => ({ record: { ...r.record, exit_code: 1 } }),
  '进程非零退出': () => ({ exitCode: 1 }),
  '缺退出码': () => ({ exitCode: null }),
  '任务仍活动': () => ({ running: true }),
  '任务活动未知': () => ({ running: undefined }),
  '缺结束时间': (r) => ({ record: { ...r.record, ended_at: '' } }),
  '缺 PID': (r) => ({ record: { ...r.record, pid: undefined } }),
  '创建时间字段类型错误': (r) => ({ record: { ...r.record, pid_create_time: '123' } }),
  '结束早于开始': (r) => ({ record: { ...r.record, ended_at: '2020-01-01T00:00:00Z' } }),
  '缺游戏启动证据': () => ({ gameStartedAt: null }),
};
for (const [name, result] of Object.entries(invalidResults)) test(`星铁阻断：${name}`, async () => {
  const f = fixture({ result }); try { const report = await f.run(); assert.equal(report.ok, false); assert.ok(!f.events.includes('start:genshin')); assert.ok(f.events.includes('cleanup:sr')); assert.ok(f.events.includes('restore')); } finally { f.dispose(); }
});
for (const name of ['cleanupOk', 'prepareOk', 'restoreOk', 'recoverOk']) test(`失败路径 ${name}`, async () => {
  const f = fixture({ [name]: false });
  try {
    if (name === 'recoverOk') { const dir = path.join(f.stateDir, 'linked'); fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, 'latest.json'), JSON.stringify({ runId: 'old', status: 'running', stages: [] })); }
    const report = await f.run(); assert.equal(report.ok, false);
    if (name !== 'restoreOk') assert.ok(!f.events.includes('start:genshin'));
  } finally { f.dispose(); }
});
for (const name of ['startThrows', 'cleanupThrows', 'prepareThrows', 'restoreThrows']) test(`异常仍收尾并释放锁：${name}`, async () => {
  const f = fixture({ [name]: true }); try { assert.equal((await f.run()).ok, false); assert.ok(f.events.includes('restore')); assert.ok(!fs.existsSync(path.join(f.stateDir, 'automation', 'execution.lock'))); } finally { f.dispose(); }
});
test('启动一半抛错仍使用已落盘句柄清理', async () => {
  const f = fixture({ startThrows: true }); try { const report = await f.run(); assert.equal(report.stages[0].cleanup.handleSaved, true); } finally { f.dispose(); }
});
for (const [name, change] of Object.entries({ '错误日志轮次': () => ({ runId: 'old' }), '错误配置': () => ({ config: '默认配置' }), '错误游标': () => ({ since: 'old' }), '未完成': () => ({ status: 'partial' }), '仍活动': () => ({ running: true }) })) test(`原神结果阻断：${name}`, async () => {
  const f = fixture({ genshin: change }); try { const report = await f.run(); assert.equal(report.ok, false); assert.equal(report.stages.length, 2); } finally { f.dispose(); }
});
for (const trigger of ['manual', 'schedule']) test(`${trigger} 从游戏启动计满 210 分钟，清理另外计时`, async () => {
  let count = 0, started;
  const f = fixture({ poll(game, handle, { now, advance }) {
    if (count++ === 0) { advance(9 * 60_000); started = now(); return { done: false, gameStartedAt: started }; }
    return { done: false, gameStartedAt: started };
  }, stepMs: 60_000 });
  try { const result = await f.run({ trigger }); assert.equal(result.status, 'timeout'); assert.equal(result.stages[0].gameStartedAt, new Date(started).toISOString()); assert.equal(Date.parse(result.stages[0].deadline) - started, 210 * 60_000); assert.equal(f.now() - started, 210 * 60_000); assert.ok(!f.events.includes('start:genshin')); } finally { f.dispose(); }
});
test('启动超时不会消耗无限时间，不启动原神', async () => {
  const f = fixture({ poll: () => ({ done: false }), stepMs: 60_000 }); try { const report = await f.run(); assert.equal(report.status, 'timeout'); assert.ok(!f.events.includes('start:genshin')); } finally { f.dispose(); }
});
test('连续三轮正常准备与恢复，无累积锁', async () => {
  const f = fixture(); try { for (let i = 0; i < 3; i++) { assert.equal((await f.run()).ok, true); f.advance(24 * 60 * 60_000); } assert.equal(f.events.filter((e) => e === 'prepare').length, 3); assert.equal(f.events.filter((e) => e === 'restore').length, 3); } finally { f.dispose(); }
});
test('补跑同周期失败不重试，下一周期可以开始', async () => {
  const f = fixture({ result: () => ({ exitCode: 1 }) }); try { assert.equal((await f.run({ trigger: 'schedule' })).ok, false); const previous = linkedStatus(f.stateDir); assert.equal((await f.run({ trigger: 'schedule' })).skipped, true); assert.deepEqual(linkedStatus(f.stateDir), previous); f.advance(24 * 60 * 60_000); assert.equal((await f.run({ trigger: 'schedule' })).skipped, undefined); assert.equal(f.events.filter((e) => e === 'start:sr').length, 2); } finally { f.dispose(); }
});
test('关闭补跑或未到期不启动；周日按 7 处理', () => {
  const config = defaultLinkedConfig(); config.schedule = { time: '08:00', weekdays: [7], catchUp: false };
  assert.equal(scheduleCycle(config, new Date('2026-11-29T08:10:00')), null);
  assert.ok(scheduleCycle(config, new Date('2026-11-29T08:00:10')));
});
test('禁用排班不启动任何步骤', async () => { const f = fixture(); try { f.config.enabled = false; assert.equal((await f.run({ trigger: 'schedule' })).skipped, true); assert.deepEqual(f.events, []); } finally { f.dispose(); } });
test('重启先恢复残留，前轮记中断，才开始新轮', async () => {
  const f = fixture(); try { fs.mkdirSync(path.join(f.stateDir, 'linked')); fs.writeFileSync(path.join(f.stateDir, 'linked', 'latest.json'), JSON.stringify({ runId: 'interrupted', status: 'running', stages: [] })); assert.equal((await f.run()).ok, true); assert.equal(f.events[0], 'recover'); assert.equal(JSON.parse(fs.readFileSync(path.join(f.stateDir, 'linked', 'interrupted', 'report.json'))).status, 'aborted'); } finally { f.dispose(); }
});
test('停止请求绑定运行编号，进入清理且不启动下一游戏', async () => {
  const f = fixture({ poll(game, handle) { assert.equal(requestLinkedStop(f.stateDir, 'wrong').ok, false); assert.equal(requestLinkedStop(f.stateDir, handle.runId.replace(/-sr$/, '')).ok, true); return { done: false, gameStartedAt: f.now() }; } });
  try { assert.equal((await f.run()).ok, false); assert.ok(f.events.includes('cleanup:sr')); assert.ok(!f.events.includes('start:genshin')); } finally { f.dispose(); }
});
test('锁竞争、PID 复用回收、拒绝释放其他所有者', () => {
  const f = fixture(); try {
    const lease = acquireRunLock(f.stateDir, { identity: () => 'birth-1' });
    assert.equal(ownsRunLock(lease, f.stateDir), true); assert.throws(() => acquireRunLock(f.stateDir, { identity: () => 'birth-1' }), /持锁/);
    const next = acquireRunLock(f.stateDir, { identity: () => 'birth-2' });
    assert.equal(ownsRunLock(lease, f.stateDir), false); assert.throws(() => lease.release(), /其他/); next.release();
  } finally { f.dispose(); }
});
test('无法读取锁进程创建时间时不认定死亡', () => {
  const f = fixture(); try { const lease = acquireRunLock(f.stateDir, { identity: () => 'birth' }); assert.throws(() => acquireRunLock(f.stateDir, { identity: (pid) => { throw new Error('权限不足'); } }), /权限/); lease.release(); } finally { f.dispose(); }
});
test('持有联动锁时，单游戏也不能启动；非法共享锁被拒绝', async () => {
  const f = fixture(); try { const lease = acquireRunLock(f.stateDir); const report = await startRun({ gameId: 'sr', stateDir: f.stateDir }); assert.equal(report.ok, false); assert.match(report.error, /持锁/); assert.equal((await startRun({ gameId: 'sr', stateDir: f.stateDir, lease: {} })).ok, false); lease.release(); } finally { f.dispose(); }
});
test('BetterGI 每次读当前选择，不默认选“日常”或“默认配置”', () => {
  const f = fixture(); try { const dir = path.join(f.stateDir, 'User'); fs.mkdirSync(path.join(dir, 'OneDragon'), { recursive: true }); for (const name of ['打本', '材料']) writeJson(path.join(dir, 'OneDragon', `${name}.json`), { Name: name, CompletionAction: '关闭软件' }); for (const name of ['打本', '材料']) { fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ selectedOneDragonFlowConfigName: name })); assert.equal(selectedBettergiConfig(f.stateDir), name); } fs.writeFileSync(path.join(dir, 'config.json'), '{}'); assert.throws(() => selectedBettergiConfig(f.stateDir)); } finally { f.dispose(); }
});
test('授权绑定确切清单与 scope，修改后失效', () => {
  const f = fixture(); try { assert.throws(() => authorizeLinked(f.stateDir, f.config, 'run', false)); authorizeLinked(f.stateDir, f.config, 'run', true); assert.doesNotThrow(() => checkLinkedAuthorization(f.stateDir, f.config, 'run')); assert.throws(() => checkLinkedAuthorization(f.stateDir, f.config, 'schedule')); f.config.preparation.services = [{ name: 'NewService', critical: true }]; assert.throws(() => checkLinkedAuthorization(f.stateDir, f.config, 'run')); } finally { f.dispose(); }
});
test('计划仅包含一个联动任务，外层 525，不改变单游戏', () => { const f = fixture(); try { const plan = linkedTaskPlan(f.stateDir, f.config, { taskPrefix: 'isolated-', profile: 'headless' }); assert.equal(plan.games.length, 1); assert.equal(plan.games[0].timeoutMin, 525); assert.equal(plan.games[0].taskName, 'isolated-linked'); assert.match(plan.runnerScript, /run-linked.mjs$/); } finally { f.dispose(); } });
test('真实命令入口没有授权就拒绝，不调用运行时', () => { const f = fixture(); try { fs.writeFileSync(path.join(f.stateDir, 'state.json'), JSON.stringify({ linked: f.config })); const result = spawnSync(process.execPath, ['automation/run-linked.mjs', '--state-dir', f.stateDir], { encoding: 'utf8' }); if (result.error) throw result.error; assert.equal(result.status, 1, result.stderr); assert.match(result.stderr, /尚未获得真实执行确认/); assert.ok(!fs.existsSync(path.join(f.stateDir, 'automation', 'execution.lock'))); } finally { f.dispose(); } });
test('清理超过预算即使返回成功仍阻断，不挤占原神有效时长', async () => {
  const f = fixture(); try { f.runtime.cleanup = async () => { f.advance(6 * 60_000); return { ok: true }; }; const report = await f.run(); assert.equal(report.ok, false); assert.match(report.error, /清理超过/); assert.ok(!f.events.includes('start:genshin')); } finally { f.dispose(); }
});
test('运行期间丢失锁时中止并清理', async () => {
  const f = fixture(); try {
    f.runtime.poll = async () => { const file = path.join(f.stateDir, 'automation', 'execution.lock', 'owner.json'); const data = JSON.parse(fs.readFileSync(file)); data.token = 'changed'; fs.writeFileSync(file, JSON.stringify(data)); return { done: false }; };
    await assert.rejects(() => f.run(), /其他运行/);
    assert.ok(f.events.includes('cleanup:sr')); assert.ok(!f.events.includes('start:genshin')); assert.match(linkedStatus(f.stateDir).stages[0].error, /运行锁已丢失/);
  } finally { f.dispose(); }
});
test('M7A 秒精度时间在本轮同一秒内有效，前一秒记录仍拒绝', () => {
  const startedAt = Date.parse('2026-11-28T01:00:00.900Z');
  const record = { run_id: 'bound', task: 'main', status: 'success', exit_code: 0, pid: 200, pid_create_time: startedAt / 1000, started_at: '2026-11-28T01:00:00Z', ended_at: '2026-11-28T01:02:00Z' };
  const context = { runId: 'bound', startedAt, running: false, exitCode: 0 };
  assert.equal(validateM7aResult(record, context), '');
  assert.match(validateM7aResult({ ...record, started_at: '2026-11-28T00:59:59Z' }, context), /旧轮次/);
});
test('两次恢复失败均保持阻断，恢复成功后才能准备下一轮', async () => {
  const options = { recoverOk: false };
  const f = fixture(options);
  try {
    const dir = path.join(f.stateDir, 'linked');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'latest.json'), JSON.stringify({ runId: 'old-run', status: 'running', stages: [] }));
    assert.equal((await f.run()).ok, false);
    assert.equal((await f.run()).ok, false);
    assert.deepEqual(f.events, ['recover', 'recover']);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'pending-recovery.json'))).runId, 'old-run');
    options.recoverOk = true;
    assert.equal((await f.run()).ok, true);
    assert.equal(f.events[2], 'recover');
    assert.equal(f.events[3], 'prepare');
    assert.equal(fs.existsSync(path.join(dir, 'pending-recovery.json')), false);
  } finally { f.dispose(); }
});
for (const name of ['latest.json', 'pending-recovery.json']) test(`损坏 ${name} 保留原文件并阻断启动`, async () => {
  const f = fixture();
  try {
    const dir = path.join(f.stateDir, 'linked');
    fs.mkdirSync(dir);
    const file = path.join(dir, name);
    fs.writeFileSync(file, '{bad');
    assert.match((await f.run()).error, /恢复记录无法读取/);
    assert.equal(fs.readFileSync(file, 'utf8'), '{bad');
    assert.deepEqual(f.events, []);
  } finally { f.dispose(); }
});
test('当轮清理失败写入待恢复，下一轮先恢复且失败时不准备', async () => {
  const f = fixture({ cleanupOk: false, recoverOk: false });
  try {
    const first = await f.run();
    assert.equal(first.ok, false);
    f.events.length = 0;
    assert.equal((await f.run()).ok, false);
    assert.deepEqual(f.events, ['recover']);
  } finally { f.dispose(); }
});
for (const operation of ['写入', '重命名']) test(`迁移旧待恢复轮次的${operation}失败时，保留唯一旧 latest`, async () => {
  const f = fixture({ recoverOk: false });
  try {
    const dir = path.join(f.stateDir, 'linked');
    const latest = path.join(dir, 'latest.json');
    const pending = path.join(dir, 'pending-recovery.json');
    const old = { runId: 'old-run', status: 'running', stages: [{ game: 'sr' }] };
    writeJson(latest, old);
    const oldText = fs.readFileSync(latest, 'utf8');
    const failWrite = (file, row) => {
      if (file !== pending) return writeJson(file, row);
      if (operation === '重命名') fs.writeFileSync(`${pending}.tmp-${process.pid}`, JSON.stringify(row));
      throw Object.assign(new Error(`模拟${operation}失败`), { code: 'EACCES' });
    };
    assert.match((await f.run({ writeRecord: failWrite })).error, /失败/);
    assert.equal(fs.readFileSync(latest, 'utf8'), oldText);
    assert.equal(fs.existsSync(pending), false);
    assert.deepEqual(f.events, []);
    assert.equal((await f.run()).ok, false);
    assert.deepEqual(f.events, ['recover']);
  } finally { f.dispose(); }
});
test('旧状态已迁移而进程中断时，下一轮从待恢复副本继续', async () => {
  const f = fixture({ recoverOk: false });
  try {
    const dir = path.join(f.stateDir, 'linked');
    writeJson(path.join(dir, 'pending-recovery.json'), { runId: 'interrupted-run', status: 'running', stages: [{ game: 'sr', launchIntent: true }] });
    writeJson(path.join(dir, 'latest.json'), { runId: 'older-view', status: 'success', stages: [] });
    assert.equal((await f.run()).ok, false);
    assert.deepEqual(f.events, ['recover']);
  } finally { f.dispose(); }
});
test('阶段写盘失败时仍执行清理和恢复，并在下一轮保留凭据', async () => {
  const f = fixture({ recoverOk: false });
  try {
    const attempt = await f.run({ writeRecord(file, row) {
      if (row.phase === 'sr:cleanup' || row.phase === 'restoring' || row.phase === 'done') throw new Error('模拟磁盘不可写');
      writeJson(file, row);
    } });
    assert.equal(attempt.ok, false);
    assert.ok(f.events.includes('cleanup:sr'));
    assert.ok(f.events.includes('restore'));
    assert.ok(!f.events.includes('start:genshin'));
    f.events.length = 0;
    assert.equal((await f.run()).ok, false);
    assert.deepEqual(f.events, ['recover']);
  } finally { f.dispose(); }
});
test('BetterGI 收工等待跨过两秒后才进入清理，清理期间阶段尚未标为成功', async () => {
  const f = fixture();
  try {
    const poll = f.runtime.poll;
    const cleanup = f.runtime.cleanup;
    const clock = [];
    f.runtime.poll = async (game, handle) => {
      const base = await poll(game, handle);
      if (game !== 'genshin') return base;
      clock.push(f.now());
      return clock.length < 5 ? { ...base, gameStartedAt: clock[0], done: false, status: 'finishing' } : base;
    };
    f.runtime.cleanup = async (game, handle) => {
      if (game === 'genshin') {
        assert.ok(f.now() - clock[0] >= 4000);
        const stage = linkedStatus(f.stateDir).stages.find((entry) => entry.game === 'genshin');
        assert.equal(stage.status, 'running');
        assert.equal(stage.phase, 'cleanup');
      }
      return cleanup(game, handle);
    };
    assert.equal((await f.run()).ok, true);
  } finally { f.dispose(); }
});
for (const [trigger, marker] of [['manual', 'pending-recovery.json'], ['schedule', 'latest.json'], ['manual', 'brightness.json']]) test(`单游戏 ${trigger} 获取锁后被 ${marker} 阻断`, async () => {
  const f = fixture({ cleanupOk: false });
  let lease;
  try {
    const linked = await f.run();
    assert.equal(linked.ok, false);
    const dir = path.join(f.stateDir, 'linked');
    if (marker !== 'pending-recovery.json') fs.unlinkSync(path.join(dir, 'pending-recovery.json'));
    if (marker === 'brightness.json') {
      writeJson(path.join(dir, 'latest.json'), { runId: linked.runId, status: 'success', stages: [] });
      writeJson(path.join(dir, marker), { original: 80, applied: 5 });
    }
    // 即使门禁失效也不会启动游戏。旧入口会先因这个夹具运行标记被拒绝。
    writeJson(path.join(f.stateDir, 'automation', 'runner-sr.pid'), { pid: process.pid });
    lease = acquireRunLock(f.stateDir, { identity: () => 'fixture-single' });
    const result = await startRun({ gameId: 'sr', mode: 'real', stateDir: f.stateDir, trigger, lease });
    assert.equal(result.ok, false);
    assert.match(result.error, /联动待恢复/);
  } finally { lease?.release(); f.dispose(); }
});
