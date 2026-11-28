import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { m7aInstallInfo, extractJson } from './m7a.mjs';
import { bettergiInfo } from './gamepaths.mjs';
import { startRun, startForegroundGuard } from './runner.mjs';
import { readJsonSafe, writeJson } from './report.mjs';
import { linkedRoot } from './linked-runner.mjs';

const pluginRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const relevant = /^(StarRail|YuanShen|GenshinImpact|BH3|ZenlessZoneZero|BetterGI|m7a|March7th Assistant|March7th Launcher)\.exe$/i;
const gameNames = { sr: /^(StarRail)\.exe$/i, genshin: /^(YuanShen|GenshinImpact)\.exe$/i };
const same = (a, b) => a.pid === b.pid && a.birth && a.birth === b.birth && a.path && b.path && a.path.toLowerCase() === b.path.toLowerCase();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function selectedBettergiConfig(root) {
  const raw = JSON.parse(fs.readFileSync(path.join(root, 'User', 'config.json'), 'utf8').replace(/^\uFEFF/, ''));
  const name = raw.selectedOneDragonFlowConfigName;
  if (typeof name !== 'string' || !name.trim() || /[\\/:*?"<>|]/.test(name) || name === '.' || name === '..') throw new Error('BetterGI 未选择有效的一条龙配置');
  const file = path.join(root, 'User', 'OneDragon', `${name}.json`);
  JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  return name;
}

export function discoverOwned(processes, owned) {
  const result = [...owned];
  let changed = true;
  while (changed) {
    changed = false;
    for (const item of processes) {
      if (!item.path || result.some((row) => same(row, item))) continue;
      const parent = processes.find((row) => row.pid === item.parent);
      if (parent && item.birth && Number.isFinite(item.createdAt) && Number.isFinite(parent.createdAt) && result.some((row) => same(row, parent)) && item.createdAt >= parent.createdAt) { result.push(item); changed = true; }
    }
  }
  return result;
}

export function createLinkedRuntime({ stateDir, profile = 'headless', system: systemOverride, observer = startRun, tools = {} } = {}) {
  let context;
  const live = new Map();
  const brightnessFile = path.join(linkedRoot(stateDir), 'brightness.json');

  async function command(exe, args, { timeout = 20000, cwd } = {}) {
    if (tools.command) return tools.command(exe, args, { timeout, cwd });
    return new Promise((resolve, reject) => execFile(exe, args, { cwd, encoding: 'utf8', windowsHide: true, timeout, maxBuffer: 8 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) { reject(new Error(`命令失败：${path.basename(exe)}：${stderr || error.message}`)); return; }
      resolve(stdout);
    }));
  }
  async function system(action, request = {}, deadline = Date.now() + 20000) {
    if (systemOverride) return systemOverride(action, request, deadline);
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error('系统操作已超过阶段预算');
    const dir = path.join(linkedRoot(stateDir), 'requests');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.json`);
    writeJson(file, request);
    try {
      const stdout = await command('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(pluginRoot, 'automation', 'linked-system.ps1'), '-Action', action, '-RequestFile', file], { timeout: Math.min(45000, remaining) });
      const result = JSON.parse(stdout.replace(/^\uFEFF/, '').trim());
      if (result.ok !== true) throw new Error(result.error || '系统操作失败');
      return result;
    } finally { fs.rmSync(file, { force: true }); }
  }
  const snapshot = async (deadline) => (await system('snapshot', {}, deadline)).processes;
  function saveHandle(handle) {
    writeJson(path.join(linkedRoot(stateDir), handle.linkedRunId, `${handle.game}-handle.json`), handle);
    context?.persistHandle?.(handle);
  }
  async function observeProcesses(handle, deadline) {
    const all = await snapshot(deadline);
    if (!Array.isArray(all)) throw new Error('无法完整读取进程清单');
    handle.owned = discoverOwned(all, handle.owned);
    const game = all.find((item) => gameNames[handle.game].test(item.name) && handle.owned.some((owned) => same(owned, item)));
    if (game && handle.gameStartedAt === null) handle.gameStartedAt = game.createdAt;
    saveHandle(handle);
    return all;
  }
  async function m7aStatus(root, timeout = 20000) {
    const text = await command(path.join(root, 'm7a.exe'), ['--status', '--json'], { cwd: root, timeout });
    const data = extractJson(text);
    if (!data || !Object.hasOwn(data, 'active_run')) throw new Error('三月七状态接口缺少 active_run');
    return data;
  }
  function logOffsets(root) {
    const dir = path.join(root, 'log');
    const offsets = {};
    for (const name of fs.readdirSync(dir).filter((name) => /^better-genshin-impact.*\.log$/.test(name))) offsets[name] = fs.statSync(path.join(dir, name)).size;
    return offsets;
  }
  function newLog(handle) {
    const offsets = logOffsets(handle.root);
    const parts = [];
    for (const [name, size] of Object.entries(offsets).sort()) {
      const offset = handle.offsets[name] || 0;
      if (size < offset) throw new Error('BetterGI 日志被截断，无法确认本轮结果');
      if (size - offset > 8 * 1024 * 1024) throw new Error('BetterGI 本轮日志超过读取上限，请人工核验');
      const fd = fs.openSync(path.join(handle.root, 'log', name), 'r');
      try { const buffer = Buffer.alloc(size - offset); fs.readSync(fd, buffer, 0, buffer.length, offset); parts.push(buffer.toString('utf8')); }
      finally { fs.closeSync(fd); }
    }
    return parts.join('\n');
  }
  async function restoreBrightness(ctx) {
    const pending = readJsonSafe(brightnessFile);
    if (!pending) {
      if (fs.existsSync(brightnessFile)) throw new Error('亮度恢复记录损坏，未覆盖原始快照');
      return { ok: true, skipped: true };
    }
    if (typeof pending.instance !== 'string' || !Number.isFinite(pending.original) || !Number.isFinite(pending.applied)) throw new Error('亮度恢复记录字段不完整，未覆盖原始快照');
    const current = await system('brightness', {}, ctx.deadline);
    if (current.instance !== pending.instance) return { ok: false, error: '显示器变化，保留亮度恢复记录' };
    if (current.value === pending.original) { fs.rmSync(brightnessFile); return { ok: true, alreadyRestored: true }; }
    if (current.value !== pending.applied) return { ok: false, error: '用户可能已调整亮度，未覆盖；请处理残留亮度记录' };
    await system('brightness', { set: true, instance: pending.instance, value: pending.original }, ctx.deadline);
    fs.rmSync(brightnessFile);
    return { ok: true, restored: true };
  }
  const runtime = {
    async prepare(ctx) {
      context = ctx;
      await system('preflight', {}, ctx.deadline);
      const recovered = await restoreBrightness(ctx);
      if (!recovered.ok) return recovered;
      const all = await snapshot(ctx.deadline);
      if (all.some((row) => relevant.test(row.name))) return { ok: false, error: '已有游戏或助手进程，请先正常退出；不会关闭预存进程' };
      const m7a = tools.m7a || m7aInstallInfo(), bgi = tools.bgi || bettergiInfo();
      if (!m7a.ok || !bgi.ok) return { ok: false, error: '缺少三月七或 BetterGI 安装，未自动安装' };
      const status = await m7aStatus(m7a.root, Math.max(1, Math.min(20000, ctx.deadline - Date.now())));
      if (!status.first_run_completed || (!status.game_path_exists && !status.cloud_game_enable) || status.active_run) return { ok: false, error: '三月七前置条件未满足' };
      selectedBettergiConfig(bgi.root);
      const preparation = ctx.config.preparation;
      const items = [];
      for (const [kind, rows] of [['service', preparation.services], ['program', preparation.programs]]) {
        for (const item of rows) {
          if (ctx.stop()) throw new Error('用户停止准备');
          try { items.push({ kind, name: item.name, ...await system(kind, item, ctx.deadline) }); }
          catch (error) { items.push({ kind, name: item.name, ok: false, error: error.message }); if (item.critical) throw error; }
        }
      }
      if (preparation.highPerformance || preparation.preventSleep) await system('power', preparation, ctx.deadline);
      if (preparation.dimBrightness) {
        const before = await system('brightness', {}, ctx.deadline);
        // 必须先落盘再调暗；重复准备不能覆盖尚未恢复的快照。
        writeJson(brightnessFile, { runId: ctx.runId, instance: before.instance, original: before.value, applied: preparation.brightness });
        await system('brightness', { set: true, instance: before.instance, value: preparation.brightness }, ctx.deadline);
      }
      await system('preflight', {}, ctx.deadline);
      return { ok: true, items, powerRestoration: '电源、服务和后台程序按确认清单保持改变', brightness: preparation.dimBrightness };
    },
    async start(game, ctx) {
      context = ctx;
      await system('preflight', {}, ctx.deadline);
      const before = await snapshot(ctx.deadline);
      if (before.some((row) => relevant.test(row.name))) throw new Error('启动前发现游戏或助手冲突');
      const info = game === 'sr' ? tools.m7a || m7aInstallInfo() : tools.bgi || bettergiInfo();
      const handle = { game, linkedRunId: ctx.runId, runId: '', root: info.root, owned: [], launchPid: null, launchedAt: Date.now(), gameStartedAt: null, baseline: before.filter((row) => relevant.test(row.name)), config: game === 'genshin' ? selectedBettergiConfig(info.root) : null };
      if (game === 'genshin') { handle.offsets = logOffsets(info.root); handle.logSince = `${ctx.runId}:${Date.now()}`; handle.runId = ctx.runId; }
      else handle.priorRuns = fs.existsSync(path.join(info.root, 'logs', 'runs')) ? fs.readdirSync(path.join(info.root, 'logs', 'runs')).filter((name) => name.endsWith('.json')) : [];
      ctx.persistHandle(handle); saveHandle(handle);
      const args = game === 'sr' ? ['main', '--after-finish', 'None', '--non-interactive', '--json'] : ['startOneDragon', handle.config];
      const child = (tools.launch || spawn)(info.exe, args, { cwd: info.root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      const entry = { child, output: '', exited: false, exitCode: null };
      live.set(game, entry);
      child.on('error', (error) => { entry.error = error.message; entry.exited = true; });
      child.on('exit', (code) => { entry.exited = true; entry.exitCode = code; });
      for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => { entry.output = (entry.output + chunk).slice(-256000); });
      handle.launchPid = child.pid; saveHandle(handle);
      const rootProcess = (await snapshot(ctx.deadline)).find((item) => item.pid === child.pid && item.createdAt >= handle.launchedAt && item.path?.toLowerCase() === info.exe.toLowerCase());
      if (!rootProcess?.birth) throw new Error('无法确认工具启动进程的创建时间和路径');
      handle.owned.push(rootProcess); saveHandle(handle);
      await observeProcesses(handle, ctx.deadline);
      if (ctx.config.foregroundGuard) {
        const guard = startForegroundGuard({ stateDir, game: { id: game, process: [game === 'sr' ? 'StarRail.exe' : 'YuanShen.exe'] }, maxMinutes: ctx.config.timeouts[game] + 15 });
        if (!guard.ok) throw new Error(guard.error);
        handle.guard = guard;
        const guardProcess = (await snapshot(ctx.deadline)).find((item) => item.pid === guard.pid);
        if (!guardProcess?.path || !guardProcess.birth) throw new Error('无法确认前台守护进程归属');
        handle.owned.push(guardProcess); saveHandle(handle);
      }
      const watched = await observer({ gameId: game, stateDir, profile, mode: 'real', guard: false, lease: ctx.lease, observerOnly: true, observerContext: { linkedRunId: ctx.runId, handleFile: path.join(linkedRoot(stateDir), ctx.runId, `${game}-handle.json`) } });
      if (!watched.ok) throw new Error(`AI 值守启动失败：${watched.error}`);
      handle.observer = watched;
      const ai = (await snapshot(ctx.deadline)).find((item) => item.pid === watched.pid);
      if (!ai?.path || !ai.birth) throw new Error('无法确认 AI 值守进程归属');
      handle.owned.push(ai); saveHandle(handle);
      return handle;
    },
    async poll(game, handle, ctx) {
      const processes = await observeProcesses(handle, ctx.deadline);
      const entry = live.get(game);
      if (entry?.error) throw new Error(`启动失败：${entry.error}`);
      const aiReport = handle.observer && readJsonSafe(path.join(handle.observer.runDir, 'report.json'));
      if (aiReport?.generatedBy === 'runner-fallback' || (aiReport && ['failed', 'aborted', 'unknown'].includes(aiReport.status))) throw new Error('AI 值守提前失败，停止本阶段');
      if (game === 'sr') {
        if (!handle.runId) {
          const output = extractJson(entry?.output || '');
          if (output?.run_id && /^[\w-]+$/.test(output.run_id)) handle.runId = output.run_id;
          const candidates = fs.readdirSync(path.join(handle.root, 'logs', 'runs')).filter((name) => name.endsWith('.json') && !handle.priorRuns.includes(name)).map((name) => readJsonSafe(path.join(handle.root, 'logs', 'runs', name))).filter((row) => row && row.task === 'main' && Date.parse(row.started_at) >= Math.floor(handle.launchedAt / 1000) * 1000 && handle.owned.some((item) => item.pid === row.pid && Math.abs(item.createdAt - row.pid_create_time * 1000) < 2));
          if (!handle.runId && candidates.length === 1) handle.runId = candidates[0].run_id;
          if (candidates.length > 1) throw new Error('出现多个新三月七运行，归属不明确');
          saveHandle(handle);
        }
        const record = handle.runId && /^[\w-]+$/.test(handle.runId) ? readJsonSafe(path.join(handle.root, 'logs', 'runs', `${handle.runId}.json`)) : null;
        const status = await m7aStatus(handle.root);
        const active = status.active_run;
        if (active && handle.runId && active.run_id !== handle.runId) throw new Error('三月七活动编号发生变化');
        const taskAlive = record ? processes.some((row) => row.pid === record.pid && Math.abs(row.createdAt - record.pid_create_time * 1000) < 2) : true;
        return { done: entry?.exited === true, record, running: Boolean(active) || taskAlive, exitCode: entry?.exitCode, gameStartedAt: handle.gameStartedAt };
      }
      const text = newLog(handle);
      writeJson(path.join(linkedRoot(stateDir), handle.linkedRunId, 'genshin-evidence.json'), { runId: handle.runId, config: handle.config, since: handle.logSince, text });
      const start = text.indexOf(`一条龙任务执行: ${handle.config}`);
      const alternate = text.indexOf(`一条龙任务执行：${handle.config}`);
      const index = start >= 0 ? start : alternate;
      const section = index < 0 ? '' : text.slice(index);
      const finished = section.includes('一条龙和配置组任务结束');
      const failed = /\[ERR\]|任务失败|执行失败|取消执行|任务取消/.test(section);
      if (entry?.exited && !finished) return { done: true, status: 'unknown', running: false, runId: handle.runId, config: handle.config, since: handle.logSince, gameStartedAt: handle.gameStartedAt };
      return { done: finished, status: failed ? 'failed' : finished ? 'success' : 'running', running: !finished, runId: handle.runId, config: handle.config, since: handle.logSince, gameStartedAt: handle.gameStartedAt };
    },
    async cleanup(game, supplied, ctx) {
      const handle = supplied && readJsonSafe(path.join(linkedRoot(stateDir), supplied.linkedRunId, `${game}-handle.json`)) || supplied;
      if (!handle) {
        const all = await snapshot(ctx.deadline);
        return { ok: !all.some((item) => relevant.test(item.name)), error: '缺少本轮进程归属记录' };
      }
      let all = await observeProcesses(handle, ctx.deadline);
      if (game === 'sr') {
        const status = await m7aStatus(handle.root, Math.max(1, Math.min(20000, ctx.deadline - Date.now())));
        if (status.active_run) {
          if (!handle.runId || status.active_run.run_id !== handle.runId) return { ok: false, error: '三月七运行编号不匹配，未发送停止' };
          await command(path.join(handle.root, 'm7a.exe'), ['--control', handle.runId, 'stop', '--json'], { cwd: handle.root, timeout: Math.max(1, Math.min(20000, ctx.deadline - Date.now())) });
          const stopDeadline = Math.min(ctx.deadline, Date.now() + 60000);
          while (Date.now() < stopDeadline) {
            if (!(await m7aStatus(handle.root, Math.max(1, Math.min(20000, stopDeadline - Date.now())))).active_run) break;
            await sleep(1000);
          }
        }
      }
      if (handle.guard?.stopFile) fs.writeFileSync(handle.guard.stopFile, 'stop\n');
      // 先给正常退出时间，再逐个处理核实的进程；不使用 taskkill /IM 或 /T。
      await sleep(Math.min(2000, Math.max(0, ctx.deadline - Date.now())));
      all = await observeProcesses(handle, ctx.deadline);
      const unknown = all.filter((item) => relevant.test(item.name) && !handle.owned.some((owned) => same(owned, item)));
      const errors = unknown.map((item) => `归属不明：${item.name} (${item.pid})`);
      let aiReport = null;
      if (handle.observer) {
        const reportFile = path.join(handle.observer.runDir, 'report.json');
        const aiDeadline = Math.min(ctx.deadline, Date.now() + 60000);
        while (Date.now() < aiDeadline) {
          aiReport = readJsonSafe(reportFile);
          if (aiReport) break;
          await sleep(1000);
        }
        if (!aiReport || aiReport.generatedBy === 'runner-fallback' || !['success', 'partial', 'failed', 'aborted'].includes(aiReport.status)) errors.push('AI 值守未提供有效观察报告');
      }
      for (const owned of [...handle.owned].reverse()) {
        const current = all.find((item) => item.pid === owned.pid);
        if (!current) continue;
        if (!same(current, owned)) { errors.push(`PID 已复用：${owned.pid}`); continue; }
        try { await system('terminate', owned, ctx.deadline); }
        catch (error) { errors.push(error.message); }
      }
      all = await snapshot(ctx.deadline);
      if (all.some((item) => relevant.test(item.name) || handle.owned.some((owned) => same(owned, item)))) errors.push('仍有游戏、助手或本轮进程未退出');
      if (game === 'sr' && (await m7aStatus(handle.root, Math.max(1, Math.min(20000, ctx.deadline - Date.now())))).active_run) errors.push('三月七任务仍活动');
      await system('release-input', {}, ctx.deadline);
      return { ok: errors.length === 0, errors, error: errors.join('；'), aiReport, checked: handle.owned.map(({ pid, birth }) => ({ pid, birth })) };
    },
    async restore(ctx) {
      const brightness = await restoreBrightness(ctx);
      await system('release-input', {}, ctx.deadline);
      return brightness;
    },
    async recover(previous, ctx) {
      const results = [];
      for (const stage of previous.stages || []) {
        const handle = readJsonSafe(path.join(linkedRoot(stateDir), previous.runId, `${stage.game}-handle.json`)) || stage.handle;
        if (handle) results.push(await runtime.cleanup(stage.game, handle, ctx));
      }
      const restored = await restoreBrightness(ctx);
      return { ok: results.every((item) => item.ok) && restored.ok, cleanup: results, brightness: restored };
    },
  };
  return runtime;
}
