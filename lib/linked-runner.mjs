import fs from 'node:fs';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { acquireRunLock, ownsRunLock } from './run-lock.mjs';
import { normalizeLinkedConfig, validateLinkedConfig, outerTimeoutMin, scheduleCycle, LINKED_BUDGET } from './linked-config.mjs';
import { readJsonSafe, writeJson } from './report.mjs';

export const linkedRoot = (stateDir) => path.join(stateDir, 'linked');
export function linkedStatus(stateDir) { return readJsonSafe(path.join(linkedRoot(stateDir), 'latest.json')); }

function readRecoveryRecord(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  const row = JSON.parse(text.replace(/^\uFEFF/, ''));
  if (!row || !/^[\w-]+$/.test(row.runId || '') || !['running', 'success', 'failed', 'timeout', 'aborted'].includes(row.status) || !Array.isArray(row.stages) || row.stages.some((stage) => !['sr', 'genshin'].includes(stage?.game))) throw new Error('恢复记录字段不完整');
  return row;
}

export function hasM7aIdentity(record) {
  return Number.isSafeInteger(record?.pid) && record.pid > 0 && Number.isFinite(record.pid_create_time) && record.pid_create_time > 0;
}

export function validateM7aResult(record, { runId, startedAt, running, exitCode }) {
  if (!record || record.run_id !== runId || !runId) return '缺少同轮三月七运行记录';
  if (record.task !== 'main' || record.status !== 'success') return '三月七未报告完整运行成功';
  if (record.exit_code !== 0 || exitCode !== 0) return '三月七退出码不是 0';
  if (!hasM7aIdentity(record)) return '缺少有效的三月七任务进程身份';
  const start = Date.parse(record.started_at), end = Date.parse(record.ended_at);
  // 本机 M7A 时间戳精度为秒；只按该字段的实际精度比较，编号仍必须精确匹配。
  const earliestStart = /T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/.test(record.started_at || '') ? Math.floor(startedAt / 1000) * 1000 : startedAt;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < earliestStart || end < start) return '三月七记录不完整或属于旧轮次';
  if (running !== false) return '无法确认三月七任务已停止';
  return '';
}

// 输入必须是启动前记录的字节偏移之后的数据，不能使用“最新日志”全文。
export function validateBettergiResult(result, handle) {
  if (!result || result.runId !== handle.runId || result.config !== handle.config || result.since !== handle.logSince) return '原神日志未绑定本轮';
  if (result.status !== 'success' || result.running !== false) return '原神一条龙未确认完成';
  return '';
}

export function requestLinkedStop(stateDir, runId) {
  const current = linkedStatus(stateDir);
  if (!current || current.runId !== runId || current.status !== 'running') return { ok: false, error: '没有匹配的联动运行' };
  writeJson(path.join(linkedRoot(stateDir), `${runId}.stop.json`), { runId });
  return { ok: true };
}

export async function runLinked({ stateDir, config: rawConfig, runtime, trigger = 'manual', now = () => Date.now(), sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), lock = acquireRunLock }) {
  const enteredAt = now();
  const config = validateLinkedConfig(normalizeLinkedConfig(rawConfig), { scheduling: trigger === 'schedule' });
  if (trigger === 'schedule' && !config.enabled) return { ok: false, skipped: true, error: '联动排班未启用' };
  let lease;
  try { lease = lock(stateDir, { owner: 'linked' }); }
  catch (error) { return { ok: false, error: error.message }; }
  const runId = randomUUID();
  const root = linkedRoot(stateDir);
  const latestFile = path.join(root, 'latest.json');
  const pendingFile = path.join(root, 'pending-recovery.json');
  const row = { schemaVersion: 1, runId, trigger, status: 'running', phase: 'preparing', startedAt: new Date(enteredAt).toISOString(), outerTimeoutMin: outerTimeoutMin(config), stages: [], preparation: null, restoration: null };
  let tracked = false;
  const persist = () => {
    if (tracked) writeJson(pendingFile, row);
    writeJson(path.join(root, runId, 'report.json'), row);
    writeJson(latestFile, row);
  };
  const stop = () => readJsonSafe(path.join(root, `${runId}.stop.json`))?.runId === runId;
  let prepared = false;
  const control = { runId, stateDir, lease, config, now, stop, deadline: enteredAt + outerTimeoutMin(config) * 60_000 };
  try {
    let previous;
    try {
      const latest = readRecoveryRecord(latestFile);
      previous = readRecoveryRecord(pendingFile);
      if (!previous && (latest?.status === 'running' || latest?.restoration?.ok === false || latest?.stages.some((stage) => stage.cleanup?.ok === false))) previous = latest;
    } catch (error) {
      return { ok: false, error: `联动恢复记录无法读取，已保留原文件：${error.message}` };
    }
    if (trigger === 'schedule') {
      const cycle = scheduleCycle(config, new Date(enteredAt));
      if (!cycle) return { ok: false, skipped: true, error: '没有到期且允许补跑的排班周期' };
      const key = createHash('sha256').update(cycle).digest('hex');
      fs.mkdirSync(path.join(root, 'cycles'), { recursive: true });
      try { fs.writeFileSync(path.join(root, 'cycles', key), JSON.stringify({ runId, cycle }), { flag: 'wx' }); }
      catch (error) { if (error.code === 'EEXIST') return { ok: false, skipped: true, error: '此周期已经开始过，不自动重跑' }; throw error; }
      row.cycle = cycle;
    }
    if (previous) {
      // 保留独立的待恢复记录，即使后续恢复尝试失败并更新界面报告。
      writeJson(pendingFile, previous);
      row.recovery = await runtime.recover(previous, { ...control, deadline: enteredAt + LINKED_BUDGET.prepare * 60_000 });
      if (row.recovery?.ok !== true) throw new Error(row.recovery?.error || '上次中断的清理或恢复未确认完成');
      const interrupted = { ...previous, recovery: row.recovery };
      if (previous.status === 'running') Object.assign(interrupted, { status: 'aborted', phase: 'interrupted', endedAt: new Date(now()).toISOString() });
      writeJson(path.join(root, previous.runId, 'report.json'), interrupted);
    }
    if (now() >= enteredAt + LINKED_BUDGET.prepare * 60_000) throw new Error('恢复已用完准备预算');
    tracked = true;
    persist();
    prepared = true; // 即使准备中途失败，也必须进入恢复。
    row.preparation = await runtime.prepare({ ...control, deadline: enteredAt + LINKED_BUDGET.prepare * 60_000 });
    persist();
    if (row.preparation?.ok !== true || now() > enteredAt + LINKED_BUDGET.prepare * 60_000) throw new Error(row.preparation?.error || '准备阶段失败或超出 5 分钟预算');
    for (const game of ['sr', 'genshin']) {
      if (!ownsRunLock(lease, stateDir)) throw new Error('运行锁已丢失，停止联动');
      if (stop()) throw new Error('用户停止本轮联动');
      const remainingGamesMin = game === 'sr' ? config.timeouts.sr + config.timeouts.genshin : config.timeouts.genshin;
      const remainingOverheadMin = game === 'sr' ? 2 * (LINKED_BUDGET.launch + LINKED_BUDGET.cleanup) + LINKED_BUDGET.restore : LINKED_BUDGET.launch + LINKED_BUDGET.cleanup + LINKED_BUDGET.restore;
      if (control.deadline - now() < (remainingGamesMin + remainingOverheadMin) * 60_000) throw new Error('外层剩余预算不足以覆盖完整游戏时长及收尾，不再启动游戏');
      const stage = { game, status: 'running', phase: 'starting', launchIntent: false, startedAt: new Date(now()).toISOString() };
      row.stages.push(stage); row.phase = `${game}:starting`; persist();
      const launchDeadline = now() + LINKED_BUDGET.launch * 60_000;
      const ctx = { ...control, game, deadline: launchDeadline, persistHandle(handle) { stage.launchIntent = true; stage.handle = handle; persist(); } };
      let handle, result;
      try {
        handle = await runtime.start(game, ctx);
        stage.handle = handle; persist();
        let gameStartedAt = null;
        while (true) {
          if (!ownsRunLock(lease, stateDir)) throw new Error('运行锁已丢失，停止本阶段');
          if (stop()) throw new Error('用户停止本轮联动');
          result = await runtime.poll(game, handle, control);
          if (result.gameStartedAt !== undefined && result.gameStartedAt !== null && gameStartedAt === null) {
            gameStartedAt = result.gameStartedAt;
            if (!Number.isFinite(gameStartedAt) || gameStartedAt < Date.parse(stage.startedAt) || gameStartedAt > now()) throw new Error('无法确认游戏实际启动时间');
            stage.gameStartedAt = new Date(gameStartedAt).toISOString();
            stage.deadline = new Date(gameStartedAt + config.timeouts[game] * 60_000).toISOString();
            row.phase = `${game}:running`; stage.phase = 'running'; persist();
          }
          if (gameStartedAt !== null && now() >= gameStartedAt + config.timeouts[game] * 60_000) { stage.status = 'timeout'; throw new Error(`${game} 已用满 ${config.timeouts[game]} 分钟`); }
          if (result.done) {
            const error = game === 'sr' ? validateM7aResult(result.record, { runId: handle.runId, startedAt: Date.parse(stage.startedAt), running: result.running, exitCode: result.exitCode }) : validateBettergiResult(result, handle);
            stage.evidence = result;
            if (error) throw new Error(error);
            if (gameStartedAt === null) throw new Error('缺少游戏实际启动证据');
            stage.status = 'success'; break;
          }
          if (gameStartedAt === null && now() >= launchDeadline) { stage.status = 'timeout'; throw new Error('游戏启动等待超过 10 分钟'); }
          await sleep(1000);
        }
      } catch (error) {
        stage.status = stage.status === 'timeout' ? 'timeout' : 'failed'; stage.error = error.message;
      } finally {
        stage.phase = 'cleanup'; row.phase = `${game}:cleanup`; persist();
        const cleanupDeadline = now() + LINKED_BUDGET.cleanup * 60_000;
        try {
          stage.cleanup = stage.handle
            ? await runtime.cleanup(game, stage.handle, { ...control, deadline: cleanupDeadline })
            : { ok: true, skipped: true, notes: '启动前退出，未提交启动意图' };
          if (now() > cleanupDeadline) stage.cleanup = { ...stage.cleanup, ok: false, error: '清理超过 5 分钟预算' };
        }
        catch (error) { stage.cleanup = { ok: false, error: error.message }; }
        stage.endedAt = new Date(now()).toISOString(); stage.phase = 'done'; persist();
      }
      if (stage.cleanup?.ok !== true) throw new Error(stage.cleanup?.error || '清理未确认完成，阻断后续游戏');
      if (Date.parse(stage.endedAt) - Date.parse(stage.startedAt) > (LINKED_BUDGET.launch + config.timeouts[game] + LINKED_BUDGET.cleanup) * 60_000) throw new Error('阶段超过有效运行及收尾总预算，阻断后续游戏');
      if (stage.status !== 'success') throw new Error(stage.error || '业务未成功，阻断后续游戏');
    }
    row.status = 'success';
  } catch (error) { row.status = row.stages.some((s) => s.status === 'timeout') ? 'timeout' : 'failed'; row.error = error.message; }
  finally {
    try {
      if (prepared) {
        row.phase = 'restoring'; persist();
        try { row.restoration = await runtime.restore({ ...control, deadline: now() + LINKED_BUDGET.restore * 60_000 }); }
        catch (error) { row.restoration = { ok: false, error: error.message }; }
        if (row.restoration?.ok !== true) { row.status = 'failed'; row.error = row.restoration?.error || '亮度或输入恢复失败'; }
      }
      // 未领取周期的重复触发不会覆盖最近结果。
      if (row.preparation !== null || row.error || row.recovery) { row.phase = 'done'; row.endedAt = new Date(now()).toISOString(); persist(); }
      if (tracked && row.restoration?.ok === true && row.stages.every((stage) => stage.cleanup?.ok === true)) fs.rmSync(pendingFile);
    } finally { lease.release(); }
  }
  return { ok: row.status === 'success', ...row };
}
