import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { m7aInstallInfo, extractJson } from './m7a.mjs';
import { bettergiInfo } from './gamepaths.mjs';
import { readJsonSafe, writeJson } from './report.mjs';
import { hasM7aIdentity, linkedRoot } from './linked-runner.mjs';

const pluginRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const relevant = /^(StarRail|YuanShen|GenshinImpact|BH3|ZenlessZoneZero|BetterGI|m7a|March7th Assistant|March7th Launcher)\.exe$/i;
const gameNames = { sr: /^(StarRail)\.exe$/i, genshin: /^(YuanShen|GenshinImpact)\.exe$/i };
const same = (a, b) => a.pid === b.pid && a.birth && a.birth === b.birth && a.path && b.path && a.path.toLowerCase() === b.path.toLowerCase();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const matchM7aProcess = (item, record) => item.pid === record.pid && Number.isFinite(item.createdAt) && Math.abs(item.createdAt - record.pid_create_time * 1000) < 2;

function installExecutable(game, info) {
  const exe = game === 'sr' ? info?.install?.exe : info?.exe;
  const expected = game === 'sr' ? 'm7a.exe' : 'BetterGI.exe';
  if (!info?.ok || typeof info.root !== 'string' || !path.isAbsolute(info.root) || typeof exe !== 'string' || path.resolve(exe).toLowerCase() !== path.join(info.root, expected).toLowerCase() || !fs.statSync(exe, { throwIfNoEntry: false })?.isFile()) {
    throw new Error(`无法确认 ${expected} 的安装及可执行文件路径`);
  }
  return exe;
}

// BetterGI 控制台的配置行与进度计数是两种不同事件。只接受本次启动的输出流。
function bettergiOutcome(text, config) {
  const lines = text.replace(/\x1b\[[0-9;]*m/g, '').split(/\r?\n/).slice(0, -1);
  let selected = false, finished = false, failed = false;
  for (const line of lines) {
    const event = /^\[\d{2}:\d{2}:\d{2} (\w{3})\] (.*)$/.exec(line);
    if (!event) continue;
    const [, level, message] = event;
    const selection = /^启用一条龙配置[：:]\s*(.*?)\s*$/.exec(message);
    if (selection) {
      if (selected || selection[1] !== config) return 'unknown';
      selected = true;
    }
    if (level === 'ERR' || level === 'FTL' || /任务(?:被|在启动阶段被)取消|取消执行|任务取消|任务失败|执行.*失败|退出执行/.test(message)) failed = true;
    if (message === '一条龙和配置组任务结束') {
      if (!selected || finished || level !== 'INF') return 'unknown';
      finished = true;
    }
  }
  return failed ? 'failed' : finished ? 'success' : null;
}

const closingActions = new Set(['关闭软件', '关闭游戏和软件']);
function inspectBettergiSelection(root) {
  const settings = fs.readFileSync(path.join(root, 'User', 'config.json'), 'utf8');
  const raw = JSON.parse(settings.replace(/^\uFEFF/, ''));
  const name = raw.selectedOneDragonFlowConfigName;
  if (typeof name !== 'string' || !name.trim() || /[\\/:*?"<>|\u0000-\u001f]/.test(name) || name !== name.trim() || name === '.' || name === '..') throw new Error('BetterGI 未选择有效的一条龙配置');
  const directory = path.join(root, 'User', 'OneDragon');
  const files = fs.readdirSync(directory).filter((file) => /\.json$/i.test(file)).sort();
  const selectedFile = `${name}.json`;
  const digest = createHash('sha256').update(JSON.stringify([settings, files]));
  const names = new Set();
  let action;
  for (const file of files) {
    const contents = fs.readFileSync(path.join(directory, file), 'utf8');
    const config = JSON.parse(contents.replace(/^\uFEFF/, ''));
    if (typeof config?.Name !== 'string' || !config.Name.trim()) throw new Error(`BetterGI 一条龙文件 ${file} 缺少内部名称`);
    const key = config.Name.toLowerCase();
    if (names.has(key)) throw new Error(`BetterGI 一条龙内部名称重复：${config.Name}`);
    names.add(key);
    if (file === selectedFile) {
      if (config.Name !== name) throw new Error(`BetterGI 配置文件名与内部名称不一致：${file}`);
      action = config.CompletionAction;
    }
    digest.update(JSON.stringify([file, contents]));
  }
  if (!files.includes(selectedFile)) throw new Error(`BetterGI 找不到当前选中的一条龙文件：${selectedFile}`);
  if (!closingActions.has(action)) throw new Error(`BetterGI 收工动作「${typeof action === 'string' && action ? action : '未设置'}」无法用于联动。请在 BetterGI 中选择关闭软件或关闭游戏和软件`);
  return { name, action, digest: digest.digest('hex') };
}

export function selectedBettergiConfig(root) { return inspectBettergiSelection(root).name; }

export function createLinkedRuntime({ stateDir, system: systemOverride, tools = {} } = {}) {
  let context;
  let preparedBettergi;
  let attachedJob;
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
  async function snapshot(deadline, handle) {
    const result = await system('snapshot', handle ? { jobId: handle.jobId, workerPid: process.pid } : {}, deadline);
    const { processes } = result;
    if (!Array.isArray(processes) || processes.some((row) => !Number.isInteger(row?.pid) || typeof row.name !== 'string') || new Set(processes.map((row) => row.pid)).size !== processes.length) throw new Error('无法完整读取进程清单');
    if (!handle) return processes;
    if (!Array.isArray(result.jobMembers) || typeof result.jobGone !== 'boolean' || (result.jobGone && (attachedJob === handle.jobId || result.jobMembers.length))) throw new Error('无法核对联动进程容器');
    if (result.jobMembers.includes(handle.workerPid)) throw new Error('前一联动控制器仍在进程容器中');
    const members = new Set(result.jobMembers);
    if ([...members].some((pid) => !processes.some((row) => row.pid === pid && row.path && row.birth && Number.isFinite(row.createdAt)))) throw new Error('联动进程容器成员身份不完整');
    return { processes, members };
  }
  const handlePath = (runId, game) => path.join(linkedRoot(stateDir), runId, `${game}-handle.json`);
  function saveHandle(handle) {
    writeJson(handlePath(handle.linkedRunId, handle.game), handle);
    if (context?.runId === handle.linkedRunId) context.persistHandle?.(handle);
  }
  async function observeProcesses(handle, deadline) {
    const { processes, members } = await snapshot(deadline, handle);
    for (const item of processes) {
      if (!members.has(item.pid)) continue;
      const known = handle.owned.find((row) => row.pid === item.pid);
      if (known && !same(known, item)) throw new Error(`容器成员 PID ${item.pid} 已复用`);
      if (!known) handle.owned.push(item);
    }
    const game = processes.find((item) => members.has(item.pid) && gameNames[handle.game].test(item.name));
    if (game && handle.gameStartedAt === null) handle.gameStartedAt = game.createdAt;
    saveHandle(handle);
    return { processes, members };
  }
  async function m7aStatus(root, exe, timeout = 20000) {
    const text = await command(exe, ['--status', '--json'], { cwd: root, timeout });
    const data = extractJson(text);
    if (!data || (data.active_run !== null && (!data.active_run || typeof data.active_run.run_id !== 'string'))) throw new Error('三月七状态接口缺少有效的 active_run');
    return data;
  }
  function m7aRecord(handle) {
    const dir = path.join(handle.root, 'logs', 'runs');
    let names;
    try { names = fs.readdirSync(dir); }
    catch (error) { if (error.code === 'ENOENT') return null; throw error; }
    const records = names.filter((name) => /^[\w-]+\.json$/.test(name) && !handle.priorRuns.includes(name)).map((name) => {
      const record = readJsonSafe(path.join(dir, name));
      return record?.run_id === name.slice(0, -5) ? record : null;
    });
    const owned = records.filter((row) => row?.task === 'main' && hasM7aIdentity(row) && Date.parse(row.started_at) >= Math.floor(handle.launchedAt / 1000) * 1000 && handle.owned.some((item) => matchM7aProcess(item, row)));
    if (owned.length > 1) throw new Error('出现多个新三月七运行，归属不明确');
    const record = owned[0];
    if (!record || (handle.runId && handle.runId !== record.run_id)) return null;
    if (!handle.runId) { handle.runId = record.run_id; saveHandle(handle); }
    return record;
  }
  function readHandle(runId, game) {
    const handle = readJsonSafe(handlePath(runId, game));
    if (handle?.schemaVersion !== 3 || handle.linkedRunId !== runId || handle.jobId !== runId || !Number.isInteger(handle.workerPid) || handle.game !== game || !Array.isArray(handle.owned) || handle.owned.some((item) => !Number.isInteger(item?.pid) || item.pid <= 0 || !Number.isFinite(item.createdAt) || typeof item.birth !== 'string' || !item.birth || typeof item.path !== 'string' || !item.path)) throw new Error(`本轮 ${game} 进程句柄缺失、损坏或来自旧版，需核对残留后恢复`);
    if (game === 'sr' && !Array.isArray(handle.priorRuns)) throw new Error('三月七基线记录缺失');
    installExecutable(game, { ok: true, root: handle.root, install: { exe: handle.exe }, exe: handle.exe });
    return handle;
  }
  async function confirmLaunch(handle, entry, deadline) {
    if (!entry) throw new Error('启动尚未完成身份登记，无法证明残留进程归属');
    if (!entry.child.pid && entry.error) {
      handle.launch = 'not-started'; saveHandle(handle); return;
    }
    const { processes, members } = await snapshot(deadline, handle);
    const root = processes.find((item) => members.has(item.pid) && item.pid === entry.child.pid && item.parent === process.pid && item.createdAt >= handle.launchedAt && item.createdAt <= entry.returnedAt + 1000 && item.path.toLowerCase() === handle.exe.toLowerCase());
    if (!root || entry.exited || entry.child.exitCode != null || entry.child.signalCode != null) throw new Error(`无法确认本轮启动进程身份（PID ${entry.child.pid ?? '未知'}）`);
    handle.owned.push(root);
    handle.launch = 'confirmed';
    saveHandle(handle);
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
      const exe = installExecutable('sr', m7a);
      installExecutable('genshin', bgi);
      const status = await m7aStatus(m7a.root, exe, Math.max(1, Math.min(20000, ctx.deadline - Date.now())));
      if (!status.first_run_completed || (!status.game_path_exists && !status.cloud_game_enable) || status.active_run) return { ok: false, error: '三月七前置条件未满足' };
      preparedBettergi = { root: bgi.root, ...inspectBettergiSelection(bgi.root) };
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
      const exe = installExecutable(game, info);
      const selection = game === 'genshin' ? inspectBettergiSelection(info.root) : null;
      if (selection && preparedBettergi && (info.root !== preparedBettergi.root || selection.digest !== preparedBettergi.digest)) throw new Error('BetterGI 配置在准备后发生变化，请核对后重新运行');
      if (!attachedJob) {
        const contained = await system('job-create', { jobId: ctx.runId, workerPid: process.pid }, ctx.deadline);
        if (contained.ok !== true) throw new Error('无法创建联动进程容器');
        attachedJob = ctx.runId;
      }
      if (attachedJob !== ctx.runId) throw new Error('每个联动工作进程只能承载一轮');
      const handle = { schemaVersion: 3, game, linkedRunId: ctx.runId, jobId: attachedJob, workerPid: process.pid, runId: '', root: info.root, exe, owned: [], launch: 'pending', launchPid: null, gameStartedAt: null, foregroundGuard: ctx.config.foregroundGuard, config: selection?.name ?? null };
      if (game === 'genshin') { handle.logSince = `${ctx.runId}:stdout`; handle.runId = ctx.runId; }
      else handle.priorRuns = fs.existsSync(path.join(info.root, 'logs', 'runs')) ? fs.readdirSync(path.join(info.root, 'logs', 'runs')).filter((name) => name.endsWith('.json')) : [];
      // 先将启动意图写入控制器待恢复记录。写入失败时不会启动。
      ctx.persistHandle(handle);
      saveHandle(handle);
      const args = game === 'sr' ? ['main', '--after-finish', 'None', '--non-interactive', '--json'] : ['startOneDragon', handle.config];
      if (selection) {
        try {
          if (inspectBettergiSelection(info.root).digest !== selection.digest) throw new Error('BetterGI 配置在实际启动前发生变化');
        } catch (error) {
          handle.launch = 'not-started';
          saveHandle(handle);
          throw error;
        }
      }
      handle.launchedAt = Date.now();
      const child = (tools.launch || spawn)(exe, args, { cwd: info.root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      const entry = { child, returnedAt: Date.now(), output: '', stderr: '', exited: false, exitCode: null };
      live.set(game, entry);
      child.on('error', (error) => { entry.error = error.message; entry.exited = true; });
      child.on('exit', (code) => { entry.exited = true; entry.exitCode = code; });
      child.on('close', () => { entry.closed = true; });
      child.stdout.setEncoding('utf8').on('data', (chunk) => {
        if (game !== 'genshin') return;
        if (entry.output.length + chunk.length > 8 * 1024 * 1024) { entry.outputOverflow = true; return; }
        entry.output += chunk;
      });
      child.stderr.setEncoding('utf8').on('data', (chunk) => { entry.stderr = (entry.stderr + chunk).slice(-4000); });
      handle.launchPid = child.pid ?? null;
      saveHandle(handle);
      await confirmLaunch(handle, entry, ctx.deadline);
      if (handle.launch !== 'confirmed') throw new Error(entry.error || '工具未启动');
      await observeProcesses(handle, ctx.deadline);
      return handle;
    },
    async poll(game, handle, ctx) {
      const { processes, members } = await observeProcesses(handle, ctx.deadline);
      const entry = live.get(game);
      if (entry?.error) throw new Error(`启动失败：${entry.error}`);
      if (processes.some((item) => relevant.test(item.name) && !members.has(item.pid))) throw new Error('发现容器外的游戏或助手，无法确认本轮独占执行');
      const target = handle.foregroundGuard && !entry?.exited && processes.find((item) => gameNames[game].test(item.name) && members.has(item.pid));
      if (target) await system('focus', target, Math.min(ctx.deadline, Date.now() + 15000));
      if (game === 'sr') {
        const record = m7aRecord(handle);
        const status = await m7aStatus(handle.root, handle.exe);
        const active = status.active_run;
        if (active && handle.runId && active.run_id !== handle.runId) throw new Error('三月七活动编号发生变化');
        const current = record && processes.find((row) => row.pid === record.pid);
        const running = active ? true : !record || (current && !Number.isFinite(current.createdAt)) ? null : Boolean(current && matchM7aProcess(current, record));
        return { done: entry?.exited === true, record, running, exitCode: entry?.exitCode, gameStartedAt: handle.gameStartedAt };
      }
      if (!entry) throw new Error('缺少本轮 BetterGI 子进程观察对象');
      const logStatus = entry.outputOverflow ? 'unknown' : bettergiOutcome(entry.output, handle.config);
      const processExited = entry.exited && !processes.some((item) => item.pid === handle.launchPid);
      const done = processExited && entry.closed === true;
      const status = done ? entry.exitCode === 0 ? logStatus || 'unknown' : 'failed' : logStatus === 'success' ? 'finishing' : 'running';
      if (done) writeJson(path.join(linkedRoot(stateDir), handle.linkedRunId, 'genshin-evidence.json'), { runId: handle.runId, config: handle.config, since: handle.logSince, source: 'stdout', exitCode: entry.exitCode, text: entry.output.slice(-64000), stderr: entry.stderr });
      return { done, status, running: !done, processExited, outputClosed: entry.closed === true, exitCode: entry.exitCode, runId: handle.runId, config: handle.config, since: handle.logSince, gameStartedAt: handle.gameStartedAt };
    },
    async cleanup(game, supplied, ctx) {
      const handle = readHandle(ctx.runId, game);
      if (handle.launch === 'pending') await confirmLaunch(handle, live.get(game), ctx.deadline);
      if (handle.launch === 'not-started') return { ok: true, skipped: true };
      if (handle.launch !== 'confirmed' || !handle.owned.length) throw new Error('缺少已核验的启动进程身份');
      await observeProcesses(handle, ctx.deadline);
      if (game === 'sr') {
        const record = m7aRecord(handle);
        const status = await m7aStatus(handle.root, handle.exe, Math.max(1, Math.min(20000, ctx.deadline - Date.now())));
        if (status.active_run) {
          if (!record || status.active_run.run_id !== record.run_id) return { ok: false, error: '三月七运行编号或进程归属不匹配，未发送停止' };
          await command(handle.exe, ['--control', handle.runId, 'stop', '--json'], { cwd: handle.root, timeout: Math.max(1, Math.min(20000, ctx.deadline - Date.now())) });
          const stopDeadline = Math.min(ctx.deadline, Date.now() + 60000);
          while (Date.now() < stopDeadline) {
            if (!(await m7aStatus(handle.root, handle.exe, Math.max(1, Math.min(20000, stopDeadline - Date.now())))).active_run) break;
            await sleep(1000);
          }
        }
      }
      // 先给正常退出时间，再逐个处理核实的进程；不使用 taskkill /IM 或 /T。
      await sleep(Math.min(2000, Math.max(0, ctx.deadline - Date.now())));
      const { processes, members } = await observeProcesses(handle, ctx.deadline);
      const unknown = processes.filter((item) => relevant.test(item.name) && !members.has(item.pid));
      const errors = unknown.map((item) => `归属不明：${item.name} (${item.pid})`);
      for (const owned of [...handle.owned].reverse()) {
        const current = processes.find((item) => item.pid === owned.pid);
        if (!current) continue;
        if (!same(current, owned)) { errors.push(`PID 已复用：${owned.pid}`); continue; }
        if (!members.has(current.pid)) { errors.push(`进程不属于联动容器：${owned.pid}`); continue; }
        try { await system('terminate', owned, ctx.deadline); }
        catch (error) { errors.push(error.message); }
      }
      const after = await snapshot(ctx.deadline, handle);
      if (after.members.size || after.processes.some((item) => relevant.test(item.name) || handle.owned.some((owned) => same(owned, item)))) errors.push('仍有游戏、助手或本轮进程未退出');
      if (game === 'sr' && (await m7aStatus(handle.root, handle.exe, Math.max(1, Math.min(20000, ctx.deadline - Date.now())))).active_run) errors.push('三月七任务仍活动');
      const input = await system('input-idle', {}, ctx.deadline);
      if (input.observed !== true) errors.push('输入状态采样条件未通过，无法确认输入已释放');
      else if (input.idle !== true) errors.push('仍检测到按住的键或鼠标按钮，无法确认输入已释放');
      return { ok: errors.length === 0, errors, error: errors.join('；'), inputIdle: input.observed === true && input.idle === true, checked: handle.owned.map(({ pid, birth }) => ({ pid, birth })) };
    },
    async restore(ctx) {
      if (fs.existsSync(brightnessFile)) await system('preflight', {}, ctx.deadline);
      return restoreBrightness(ctx);
    },
    async recover(previous, ctx) {
      await system('preflight', {}, ctx.deadline);
      const results = [];
      for (const stage of previous.stages) {
        if (stage.cleanup?.ok === true || (stage.launchIntent === false && !stage.handle)) continue;
        try { results.push(await runtime.cleanup(stage.game, stage.handle, { ...ctx, runId: previous.runId })); }
        catch (error) { results.push({ ok: false, error: error.message }); }
      }
      const restored = await restoreBrightness(ctx);
      return { ok: results.every((item) => item.ok) && restored.ok, error: [...results, restored].filter((item) => !item.ok).map((item) => item.error).join('；'), cleanup: results, brightness: restored };
    },
  };
  return runtime;
}
