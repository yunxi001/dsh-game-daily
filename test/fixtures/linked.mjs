import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defaultLinkedConfig } from '../../lib/linked-config.mjs';
import { acquireRunLock } from '../../lib/run-lock.mjs';
import { runLinked } from '../../lib/linked-runner.mjs';

export function fixture(options = {}) {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gd-linked-'));
  const config = defaultLinkedConfig();
  config.timeouts = { sr: 210, genshin: 270 };
  config.enabled = true;
  config.ai = { provider: 'fixture-provider', model: 'fixture-model' };
  config.schedule.time = '08:00';
  let time = new Date('2026-11-28T09:00:00+08:00').getTime();
  const events = [];
  const now = () => time;
  const runtime = {
    async recover(previous) { events.push('recover'); return { ok: options.recoverOk !== false }; },
    async prepare() { events.push('prepare'); if (options.prepareThrows) throw new Error('模拟准备权限不足'); return { ok: options.prepareOk !== false }; },
    async start(game, ctx) { events.push(`start:${game}`); const handle = { runId: `${ctx.runId}-${game}`, config: '当前配置', logSince: ctx.runId }; ctx.persistHandle(handle); if (options.startThrows) throw new Error('模拟启动中途失败'); return handle; },
    async poll(game, handle) {
      events.push(`poll:${game}`);
      if (options.poll) return options.poll(game, handle, { now, advance: (ms) => { time += ms; } });
      const startedAt = time;
      const result = game === 'sr' ? {
        done: true, gameStartedAt: startedAt, running: false, exitCode: 0,
        record: { run_id: handle.runId, task: 'main', status: 'success', exit_code: 0, pid: 200, pid_create_time: time / 1000, started_at: new Date(time).toISOString(), ended_at: new Date(time).toISOString() },
      } : { done: true, gameStartedAt: startedAt, running: false, status: 'success', exitCode: 0, outputClosed: true, processExited: true, runId: handle.runId, config: handle.config, since: handle.logSince };
      if (game === 'sr' && options.result) Object.assign(result, options.result(result));
      if (game === 'genshin' && options.genshin) Object.assign(result, options.genshin(result));
      return result;
    },
    async cleanup(game, handle) { events.push(`cleanup:${game}`); if (options.cleanupThrows) throw new Error('模拟清理权限不足'); return { ok: options.cleanupOk !== false, error: options.cleanupOk === false ? '模拟清理失败' : undefined, handleSaved: Boolean(handle) }; },
    async restore() { events.push('restore'); if (options.restoreThrows) throw new Error('模拟恢复失败'); return { ok: options.restoreOk !== false }; },
  };
  return { stateDir, config, runtime, events, now, advance: (ms) => { time += ms; },
    run(extra = {}) { return runLinked({ stateDir, config, runtime, now, sleep: async (ms) => { time += options.stepMs || ms; }, lock: (dir, settings) => acquireRunLock(dir, { ...settings, identity: () => 'fixture-process' }), ...extra }); },
    dispose() { fs.rmSync(stateDir, { recursive: true, force: true }); },
  };
}
