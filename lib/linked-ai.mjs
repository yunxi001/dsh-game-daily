import fs from 'node:fs';
import path from 'node:path';
import { linkedRoot, validateBettergiResult, validateM7aResult } from './linked-runner.mjs';
import { requireLinkedAiRoute } from './linked-config.mjs';
import { acquireRunLock } from './run-lock.mjs';
import { readJsonSafe, writeJson } from './report.mjs';

const runIdPattern = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const statuses = { running: '运行中', success: '成功', failed: '失败', timeout: '超时', aborted: '中断' };
const stages = new Set(['starting', 'running', 'finishing', 'cleanup', 'done']);
const checkpoints = new Set(['sr', 'genshin', 'final']);
const systemPrompt = [
  '你是联动日常的报告模型。以中文总结下列同轮控制器事实，说明已确认的完成情况、异常、未知事项及后续建议。',
  '空值表示未核实。不得将观察到运行或工具报告成功扩大为每项奖励均已领取。不要凭空推断原因、操作或恢复结果。对回顾性观察给出阶段总结。',
  '第一行必须是「控制器状态：」加上事实中 runStatus 的原值。第二行必须是「证据：」加引用的事实 ID，以英文逗号分隔。之后给出面向用户的简明中文说明。',
  '报告只能提出建议。不要输出指令脚本、链接、路径或工具调用。',
].join('\n');

function service(ctx, key) { return ctx.get?.(key) ?? ctx[key]; }
const statePath = (stateDir, id, key) => path.join(linkedRoot(stateDir), id, `ai-${key}.json`);
const runPath = (stateDir, id) => path.join(linkedRoot(stateDir), id, 'report.json');
const terminal = (row) => row?.endedAt && ['done', 'interrupted'].includes(row.phase);

export function suggestedLinkedAiRoute(ctx) {
  try { return requireLinkedAiRoute({ ai: service(ctx, 'agentDefaultModel')?.currentSelection() }); }
  catch { return null; }
}

// 只传递固定字段和受控值。记录中的路径、配置名、日志、错误原文、截图及历史不会进入模型请求。
export function linkedAiFacts(runId, row, checkpoint) {
  if (!runIdPattern.test(runId) || row?.runId !== runId || !checkpoints.has(checkpoint) || !Object.hasOwn(statuses, row.status) || !Array.isArray(row.stages)) return null;
  const final = checkpoint === 'final';
  if (final && (!Number.isFinite(Date.parse(row.endedAt)) || row.phase !== 'done' && row.phase !== 'interrupted' || row.status === 'running')) return null;
  const observed = row.stages.find((stage) => stage?.game === checkpoint);
  if (!final && !Number.isFinite(Date.parse(observed?.gameStartedAt))) return null;
  const retrospective = !final && (row.status !== 'running' || !['running', 'finishing'].includes(observed.phase));
  const gameFacts = [];
  for (const game of ['sr', 'genshin']) {
    if (checkpoint === 'sr' && game !== 'sr') continue;
    const stage = row.stages.find((item) => item?.game === game);
    if (!stage || !Object.hasOwn(statuses, stage.status) || !stages.has(stage.phase)) continue;
    const evidence = stage.evidence;
    gameFacts.push({
      id: game === 'sr' ? 'S1' : 'G1', game: game === 'sr' ? '星穹铁道' : '原神', phase: stage.phase, status: statuses[stage.status],
      gameStarted: Number.isFinite(Date.parse(stage.gameStartedAt)), cleanupOk: typeof stage.cleanup?.ok === 'boolean' ? stage.cleanup.ok : null,
      toolSuccess: !evidence ? null : Boolean(stage.handle?.runId) && (game === 'sr'
        ? !validateM7aResult(evidence.record, { runId: stage.handle.runId, startedAt: Date.parse(stage.startedAt), running: evidence.running, exitCode: evidence.exitCode })
        : !validateBettergiResult(evidence, stage.handle)),
    });
  }
  if (final && row.status === 'success' && (row.restoration?.ok !== true || row.preparation?.ok !== true || gameFacts.length !== 2 || gameFacts.some((stage) => !stage.gameStarted || !stage.toolSuccess || !stage.cleanupOk || stage.status !== statuses.success))) return null;
  if (!final && !gameFacts.some((item) => item.id === (checkpoint === 'sr' ? 'S1' : 'G1'))) return null;
  const details = [{ id: 'R1', kind: '控制器状态', triggeredBy: row.trigger === 'schedule' ? '定时' : '手动', prepOk: row.preparation?.ok ?? null, restored: row.restoration?.ok ?? null, recoveryOk: row.recovery?.ok ?? null }];
  for (const detail of ['prepOk', 'restored', 'recoveryOk']) if (typeof details[0][detail] !== 'boolean') details[0][detail] = null;
  return { version: 1, runId, checkpoint, retrospective, runStatus: statuses[row.status], evidence: [...details, ...gameFacts] };
}

function validateStoredFacts(facts, runId, checkpoint) {
  const booleans = [true, false, null];
  const knownStatuses = Object.values(statuses);
  const root = facts?.evidence?.[0];
  if (facts?.version !== 1 || facts.runId !== runId || facts.checkpoint !== checkpoint || typeof facts.retrospective !== 'boolean' || !knownStatuses.includes(facts.runStatus) ||
    !Array.isArray(facts.evidence) || facts.evidence.length > 3 || root?.id !== 'R1' || !['手动', '定时'].includes(root.triggeredBy) || !booleans.includes(root.prepOk) || !booleans.includes(root.restored) || !booleans.includes(root.recoveryOk)) {
    throw new Error('AI 证据快照损坏或不属于本轮');
  }
  const evidence = [{ id: 'R1', kind: '控制器状态', triggeredBy: root.triggeredBy, prepOk: root.prepOk, restored: root.restored, recoveryOk: root.recoveryOk }];
  for (const item of facts.evidence.slice(1)) {
    if (!['S1', 'G1'].includes(item?.id) || evidence.some(({ id }) => id === item.id) || !stages.has(item.phase) || !knownStatuses.includes(item.status) || typeof item.gameStarted !== 'boolean' || !booleans.includes(item.cleanupOk) || !booleans.includes(item.toolSuccess)) throw new Error('AI 证据快照的阶段无效');
    evidence.push({ id: item.id, game: item.id === 'S1' ? '星穹铁道' : '原神', phase: item.phase, status: item.status, gameStarted: item.gameStarted, cleanupOk: item.cleanupOk, toolSuccess: item.toolSuccess });
  }
  return { version: 1, runId, checkpoint, retrospective: facts.retrospective, runStatus: facts.runStatus, evidence };
}

function checkReportText(text, facts) {
  const lines = text.trim().split(/\r?\n/);
  const refs = /^证据：([A-Z0-9]+(?:\s*,\s*[A-Z0-9]+)*)$/.exec(lines[1] || '');
  const ids = refs?.[1].split(',').map((id) => id.trim());
  if (lines[0] !== `控制器状态：${facts.runStatus}` || !ids?.includes('R1') || ids.some((id) => !facts.evidence.some((item) => item.id === id)) || !lines.slice(2).join('').trim() || text.length > 4800 || /https?:|!\[|[A-Z]:[\\/]|<\/?[a-z]/i.test(text)) throw new Error('AI 报告缺少有效的同轮状态、证据引用或建议');
}

export async function generateLinkedAiReport(ctx, route, facts, signal) {
  const llm = service(ctx, 'llm');
  if (typeof llm?.stream !== 'function') throw new Error('DSH 模型流接口不可用');
  let text = '', finish, textIndex;
  const request = { ...route, messages: [{ role: 'user', content: [{ type: 'text', text: JSON.stringify(facts) }] }], system: systemPrompt, tools: [], maxTokens: 1800, signal };
  let iterator;
  try { iterator = llm.stream(request); }
  catch { throw new Error('DSH 模型连接失败，请核对服务、模型及凭据'); }
  for await (const chunk of iterator) {
    if (finish || chunk?.type === 'tool-call-delta' || chunk?.blockType === 'tool-call' || chunk?.block?.type === 'tool-call') throw new Error('模型返回了工具调用或无效的输出流');
    if (chunk?.type === 'text-delta') {
      textIndex ??= chunk.index;
      if (!Number.isSafeInteger(chunk.index) || chunk.index < 0 || chunk.index !== textIndex || typeof chunk.text !== 'string') throw new Error('模型没有返回单段可验证的报告文本');
      text += chunk.text;
      if (text.length > 4800) throw new Error('模型报告超过允许长度');
    }
    if (chunk?.type === 'finish') {
      finish = chunk.reason?.kind;
      if (finish !== 'stop') throw new Error('模型请求失败、中断或输出不完整');
    }
  }
  if (finish !== 'stop') throw new Error('模型响应缺少完成收据');
  checkReportText(text, facts);
  return { text };
}

export async function deliverLinkedAiReport(ctx, stateDir, runId, facts, route, generated, signal) {
  signal?.throwIfAborted();
  const controller = service(ctx, 'sessionController');
  const sessions = service(ctx, 'sessions');
  if (typeof controller?.create !== 'function' || typeof sessions?.get !== 'function' || typeof sessions.flush !== 'function') throw new Error('DSH 会话写入或持久化接口不可用');
  const sessionId = `session-${runId}`;
  const cwd = path.resolve(stateDir, 'linked-report-sessions');
  const registry = service(ctx, 'workspaceRegistry');
  if (typeof registry?.resolveByPath !== 'function' || typeof registry?.create !== 'function') throw new Error('DSH 工作区接口不可用，无法保证汇报会话可见');
  fs.mkdirSync(cwd, { recursive: true });
  let workspace = await registry.resolveByPath(cwd);
  signal?.throwIfAborted();
  workspace ||= await registry.create(cwd, '联动日常报告');
  if (!workspace?.id) throw new Error('DSH 汇报工作区不可用');
  signal?.throwIfAborted();
  const factId = `linked-facts-${runId}`;
  const reportId = `linked-ai-${runId}`;
  const factText = `本轮控制器事实\n${JSON.stringify(facts)}`;
  const belongsHere = (header) => typeof header?.cwd === 'string' && path.resolve(header.cwd) === cwd && workspace.sessionIds?.includes(sessionId);
  const complete = (events) => events.some((event) => event.type === 'user/message' && event.data?.id === factId && event.data.content?.[0]?.text === factText) &&
    events.some((event) => event.type === 'assistant/message' && event.data?.message?.id === reportId && event.data.message.content?.[0]?.text === generated.text) &&
    events.some((event) => event.type === 'turn/end' && event.data?.turn === 1);
  let session = sessions.get(sessionId);
  if (!session) {
    // 已经写入的会话在宿主重启后可能只有磁盘记录。先核对，避免再次创建会话。
    if (workspace.sessionIds?.includes(sessionId)) {
      const query = service(ctx, 'sessionQuery');
      if (typeof query?.observeSession !== 'function') throw new Error('DSH 历史会话查询不可用，无法核对上次投递');
      let observed;
      try {
        observed = await query.observeSession(sessionId);
        signal?.throwIfAborted();
        if (belongsHere(observed.header) && complete(observed.events)) return sessionId;
        if (observed.events.some((event) => event.type === 'turn/start')) throw new Error('DSH 历史汇报会话内容不完整或有冲突，请人工核对');
      } catch (error) {
        if (error?.code !== 'SESSION_QUERY_SESSION_NOT_FOUND') throw error;
      } finally { observed?.[Symbol.dispose]?.(); }
    }
    const created = await controller.create({ workspaceId: workspace.id, sessionId });
    if ((created?.sessionId || created?.id) !== sessionId) throw new Error('DSH 未接纳本轮的固定汇报会话编号');
    session = sessions.get(sessionId);
  }
  if (typeof session?.append !== 'function' || typeof session.snapshotEvents !== 'function') throw new Error('DSH 不支持被动写入汇报会话');
  signal?.throwIfAborted();
  if (!belongsHere(session.header)) throw new Error('DSH 汇报会话不属于联动报告工作区');
  const events = session.snapshotEvents();
  if (!complete(events)) {
    if (events.some((event) => event.type === 'turn/start' || event.type === 'user/message' || event.type === 'assistant/message')) throw new Error('DSH 汇报会话内容不完整或有冲突，请人工核对');
    // 采用宿主会话导入器的普通轮次结构，保存最终可见文本；不重放推理流。
    const turn = { turn: 1 }, step = { ...turn, step: 1 };
    session.append([
      { type: 'turn/start', data: turn },
      { type: 'step/start', data: step },
      { type: 'system/message', surfaceOp: 'append', data: { ...step, message: { role: 'system', id: `linked-head-${runId}`, source: { kind: 'system-prompt' }, content: [] } } },
      { type: 'user/message', surfaceOp: 'append', data: { role: 'user', id: factId, source: { kind: 'user' }, content: [{ type: 'text', text: factText }] } },
      { type: 'assistant/message', surfaceOp: 'append', data: { ...step, stream: [], message: { role: 'assistant', id: reportId, source: { kind: 'model', ...route }, content: [{ type: 'text', text: generated.text }] } } },
      { type: 'step/end', data: step },
      { type: 'turn/end', data: { ...turn, reason: { kind: 'completed' } } },
    ]);
  }
  if (await sessions.flush(session) !== true) throw new Error('DSH 未确认 AI 报告已经持久化');
  return sessionId;
}

function withDeadline(timeoutMs, label, operation) {
  const signal = AbortSignal.timeout(timeoutMs);
  const timedOut = new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error(`${label}超时`)), { once: true }));
  return Promise.race([operation(signal), timedOut]);
}

export function linkedAiView(stateDir, runId) {
  if (!runIdPattern.test(runId || '')) return null;
  const row = readJsonSafe(runPath(stateDir, runId));
  if (!row?.aiRoute || row.runId !== runId) return null;
  const items = {};
  for (const key of checkpoints) {
    const report = readJsonSafe(statePath(stateDir, runId, key));
    if (report?.runId === runId && report.checkpoint === key) {
      items[key] = { generation: report.generation, delivery: report.delivery, retrospective: report.facts?.retrospective === true, text: report.generated?.text, sessionId: report.sessionId, error: report.error };
    }
  }
  return { route: row.aiRoute, items };
}

export function createLinkedAiQueue(ctx, stateDir, { lock = acquireRunLock, timeoutMs = 90000 } = {}) {
  let busy = false;
  const reportRoot = linkedRoot(stateDir);

  async function processReport(runId, checkpoint, retry) {
    const row = readJsonSafe(runPath(stateDir, runId));
    if (row?.runId !== runId || !row.aiRoute) return false;
    const route = requireLinkedAiRoute({ ai: row.aiRoute });
    const file = statePath(stateDir, runId, checkpoint);
    let entry = readJsonSafe(file);
    if ((!entry && fs.existsSync(file)) || (entry && (entry.runId !== runId || entry.checkpoint !== checkpoint || entry.route?.provider !== route.provider || entry.route?.model !== route.model))) throw new Error('AI 报告状态损坏或不属于本轮，已保留原记录');
    const facts = entry?.facts ? validateStoredFacts(entry.facts, runId, checkpoint) : linkedAiFacts(runId, row, checkpoint);
    if (!facts) {
      if (checkpoint !== 'final' || !terminal(row) || entry) return false;
      writeJson(file, { runId, checkpoint, route, generation: 'no-evidence', delivery: 'waiting', error: '控制器证据缺失或互相矛盾，未调用模型' }, { flush: true });
      return false;
    }
    if (entry && (entry.delivery === 'delivered' || (!retry && entry.generation !== 'ready') || (!retry && entry.delivery !== 'pending'))) return false;
    if (entry?.generation === 'ready') checkReportText(entry.generated?.text || '', facts);
    entry ??= { runId, checkpoint, route, facts, generation: 'pending', delivery: 'waiting' };
    const persist = () => writeJson(file, entry, { flush: true });
    if (entry.generation !== 'ready') {
      entry.facts = facts;
      entry.generation = 'generating';
      delete entry.error;
      persist();
      try {
        entry.generated = await withDeadline(timeoutMs, 'DSH 模型调用', (signal) => generateLinkedAiReport(ctx, route, facts, signal));
        entry.generation = 'ready';
        entry.delivery = checkpoint === 'final' ? 'pending' : 'not-applicable';
      } catch (error) {
        entry.generation = 'failed';
        entry.error = error.message || 'DSH 模型调用失败';
      }
      persist();
    }
    if (checkpoint === 'final' && entry.generation === 'ready') {
      entry.delivery = 'sending';
      delete entry.error;
      persist();
      try {
        entry.sessionId = await withDeadline(timeoutMs, 'DSH 会话投递', (signal) => deliverLinkedAiReport(ctx, stateDir, runId, facts, route, entry.generated, signal));
        entry.delivery = 'delivered';
      } catch (error) {
        entry.delivery = 'failed';
        entry.error = error.message || 'DSH 会话投递失败';
      }
      persist();
    }
    return true;
  }

  async function reconcile({ retryRunId, retryCheckpoint = 'final' } = {}) {
    if (retryRunId !== undefined && (!runIdPattern.test(retryRunId) || !checkpoints.has(retryCheckpoint))) throw new Error('无效的联动报告编号或阶段');
    if (busy) return { ok: false, busy: true, error: '报告队列正在处理，请稍后查看' };
    const runs = retryRunId ? [retryRunId] : fs.existsSync(reportRoot) ? fs.readdirSync(reportRoot).filter((id) => {
      if (!runIdPattern.test(id)) return false;
      const row = readJsonSafe(runPath(stateDir, id));
      if (!row?.aiRoute || row.runId !== id) return false;
      return [...checkpoints].some((key) => {
        const file = statePath(stateDir, id, key);
        const entry = readJsonSafe(file);
        if (entry) return entry.generation === 'ready' && entry.delivery === 'pending';
        return !fs.existsSync(file) && (key === 'final' ? terminal(row) : row.stages?.some((stage) => stage.game === key && stage.gameStartedAt));
      });
    }) : [];
    if (!runs.length) return { ok: true, processed: 0 };
    busy = true;
    let lease;
    try {
      lease = lock(path.join(reportRoot, 'report-queue'), { owner: 'linked-ai' });
      let processed = 0;
      const failures = [];
      for (const id of runs) {
        const keys = retryRunId ? [retryCheckpoint] : ['final', 'genshin', 'sr'];
        for (const key of keys) {
          try { if (await processReport(id, key, Boolean(retryRunId))) processed++; }
          catch (error) { failures.push(`${id} / ${key}：${error.message}`); }
        }
      }
      if (failures.length) return { ok: false, processed, error: failures.join('\n') };
      if (retryRunId && !processed) return { ok: false, processed, error: '此阶段缺少可重试的证据，或报告已投递' };
      return { ok: true, processed };
    } finally {
      busy = false;
      lease?.release();
    }
  }
  return { reconcile };
}
