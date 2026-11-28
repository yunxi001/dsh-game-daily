import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { normalizeLinkedConfig, validateLinkedConfig, outerTimeoutMin, requireLinkedAiRoute } from './linked-config.mjs';
import { readJsonSafe, writeJson } from './report.mjs';
import { linkedRoot, linkedStatus } from './linked-runner.mjs';
import { queryTasks, refreshTaskInfo, computeNextRun, ensureRegisterScript, startRegistration } from './tasks.mjs';
import { resolveNodeExe } from './nodeexe.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// 授权绑定当前界面已明确告知的 Job 自动回收范围。旧确认需重新授予。
export const linkedDigest = (config) => createHash('sha256').update(JSON.stringify({ executionNotice: 2, config: normalizeLinkedConfig(config) })).digest('hex');
export function authorizeLinked(stateDir, config, scope, confirmed) {
  if (confirmed !== true || !['run', 'schedule'].includes(scope)) throw new Error('真实运行或排班注册必须单独确认');
  if (scope === 'run' || config.enabled) requireLinkedAiRoute(config);
  const file = path.join(linkedRoot(stateDir), 'authorization.json');
  const prior = readJsonSafe(file);
  const digest = linkedDigest(config);
  const scopes = prior?.digest === digest ? prior.scopes : [];
  writeJson(file, { digest, scopes: [...new Set([...scopes, scope])], confirmedAt: new Date().toISOString() });
}
export function checkLinkedAuthorization(stateDir, config, scope) {
  const permit = readJsonSafe(path.join(linkedRoot(stateDir), 'authorization.json'));
  if (permit?.digest !== linkedDigest(config) || !permit?.scopes?.includes(scope)) throw new Error('此联动配置尚未获得真实执行确认；修改清单或参数后须重新确认');
  if (scope === 'run' || config.enabled) requireLinkedAiRoute(config);
}
export function linkedView(stateDir, config, taskPrefix) {
  const name = `${taskPrefix}linked`;
  const names = [name, ...['sr', 'genshin'].map((id) => `${taskPrefix}${id}`)];
  const rows = queryTasks(names);
  void refreshTaskInfo(names).catch(() => {});
  const conflicts = names.slice(1).filter((task) => rows[task]?.exists && rows[task]?.enabled !== false);
  return { config, digest: linkedDigest(config), outerTimeoutMin: outerTimeoutMin(config), task: { ...rows[name], taskName: name, nextRunTime: rows[name]?.nextRunTime || (rows[name]?.exists ? computeNextRun(config.schedule) : '') }, conflicts, latest: linkedStatus(stateDir), workerResult: readJsonSafe(path.join(linkedRoot(stateDir), 'worker-result.json')), launchError: readJsonSafe(path.join(linkedRoot(stateDir), 'launch-error.json')), registration: readJsonSafe(path.join(stateDir, 'automation', 'linked-register-result.json')) };
}
export function linkedTaskPlan(stateDir, config, { taskPrefix, profile, conflicts = [] }) {
  validateLinkedConfig(config, { scheduling: config.enabled });
  return { schemaVersion: 1, stateDir, taskPrefix, profile, nodeExe: resolveNodeExe(), runnerScript: path.join(root, 'automation', 'run-linked.mjs'), approvedConflicts: conflicts, games: [{ id: 'linked', title: '联动日常', taskName: `${taskPrefix}linked`, time: config.schedule.time, weekdays: config.schedule.weekdays, catchUp: config.schedule.catchUp, timeoutMin: outerTimeoutMin(config), enabled: config.enabled, mode: 'real' }] };
}
export function registerLinked({ stateDir, config, taskPrefix, profile, confirmed = false, conflictConfirmed = false, preview = false }) {
  const view = linkedView(stateDir, config, taskPrefix);
  const plan = linkedTaskPlan(stateDir, config, { taskPrefix, profile, conflicts: view.conflicts });
  if (preview) return { ok: true, preview: true, plan, conflicts: view.conflicts };
  if (view.conflicts.length && conflictConfirmed !== true) return { ok: false, error: '存在独立排班冲突，请先查看并确认；未修改其他任务', conflicts: view.conflicts };
  authorizeLinked(stateDir, config, 'schedule', confirmed);
  const sync = ensureRegisterScript(stateDir);
  if (!sync.ok) return sync;
  writeJson(path.join(stateDir, 'automation', 'linked-tasks.json'), plan);
  return startRegistration({ stateDir, linkedOnly: true });
}
export function startLinkedWorker({ stateDir, config, profile, confirmed }) {
  authorizeLinked(stateDir, config, 'run', confirmed);
  const dir = linkedRoot(stateDir);
  fs.mkdirSync(dir, { recursive: true });
  for (const name of ['worker-result.json', 'launch-error.json']) fs.rmSync(path.join(dir, name), { force: true });
  const fd = fs.openSync(path.join(dir, 'worker.log'), 'a');
  try {
    const child = spawn(resolveNodeExe(), [path.join(root, 'automation', 'run-linked.mjs'), '--state-dir', stateDir, '--profile', profile, '--trigger', 'manual'], { windowsHide: true, detached: true, stdio: ['ignore', fd, fd] });
    child.on('error', (error) => writeJson(path.join(dir, 'launch-error.json'), { error: error.message, at: new Date().toISOString() }));
    child.unref();
    return { ok: true, pid: child.pid };
  } finally { fs.closeSync(fd); }
}
