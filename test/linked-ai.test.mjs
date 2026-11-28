import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createLinkedAiQueue, linkedAiView, suggestedLinkedAiRoute } from '../lib/linked-ai.mjs';
import { authorizeLinked, checkLinkedAuthorization } from '../lib/linked-host.mjs';
import { writeJson } from '../lib/report.mjs';
import { fixture } from './fixtures/linked.mjs';

function setup(t) {
  const f = fixture();
  t.after(f.dispose);
  const route = f.config.ai;
  const dir = (id) => path.join(f.stateDir, 'linked', id);
  const requests = [], events = [], creates = [];
  let session, workspace, calls = 0;
  const host = { modelMode: 'ok', flushMode: true, live: true };
  const ctx = {
    llm: {
      async *stream(request) {
        requests.push(request);
        if (host.modelMode === 'failure') throw new Error('模拟模型服务不可用');
        if (host.modelMode === 'tool') { yield { type: 'block-start', blockType: 'tool-call', index: 0 }; return; }
        const facts = JSON.parse(request.messages[0].content[0].text);
        const status = host.modelMode === 'wrong-status' ? '已核验所有奖励' : facts.runStatus;
        const refs = host.modelMode === 'wrong-refs' ? 'R1,OTHER' : facts.evidence.map((item) => item.id).join(',');
        yield { type: 'text-delta', index: 1, text: `控制器状态：${status}\n证据：${refs}\n模拟模型生成的评述；请以控制器证据核对完成情况。` };
        if (host.modelMode !== 'incomplete') yield { type: 'finish', reason: { kind: 'stop' } };
      },
    },
    agentDefaultModel: { currentSelection: () => ({ ...route, reasoningEffort: 'fixture' }) },
    workspaceRegistry: {
      resolveByPath: async (cwd) => workspace?.path === cwd ? workspace : undefined,
      create: async (cwd, name) => (workspace = { id: 'fixture-workspace', path: cwd, name, sessionIds: [] }),
    },
    sessionController: {
      async create(input) {
        creates.push(input);
        workspace.sessionIds.push(input.sessionId);
        session = { id: input.sessionId, header: { cwd: workspace.path }, append: (entries) => events.push(...entries), snapshotEvents: () => events };
        return { sessionId: input.sessionId };
      },
      prompt() { assert.fail('被动投递不应调用会话 Agent'); },
    },
    sessions: {
      get: (id) => host.live && session?.id === id ? session : undefined,
      async flush() {
        calls++;
        if (host.flushMode === 'throw') throw new Error('模拟持久化失败');
        return host.flushMode;
      },
    },
    sessionQuery: {
      async observeSession(id) {
        assert.equal(id, session.id);
        return { header: session.header, events };
      },
    },
    tools: new Proxy({}, { get() { assert.fail('模型报告不应读取工具服务'); } }),
  };
  const queue = createLinkedAiQueue(ctx, f.stateDir, { lock: () => ({ release() {} }) });
  return {
    f, ctx, route, host, queue, events, requests, creates, dir, flushCalls: () => calls,
    view: (id) => linkedAiView(f.stateDir, id),
    save: (id, row) => writeJson(path.join(dir(id), 'report.json'), row),
    async run(options = {}) { return f.run({ aiRoute: route, ...options }); },
  };
}

test('真实运行入口的模拟执行：两次在线值守、收尾后自动投递带模型来源的报告', async (t) => {
  const x = setup(t);
  const unmodifiedPoll = x.f.runtime.poll;
  const paused = new Set();
  x.f.runtime.poll = async (game, handle) => {
    if (!paused.has(game)) {
      paused.add(game);
      return { done: false, gameStartedAt: x.f.now() };
    }
    return unmodifiedPoll(game, handle);
  };
  const row = await x.run({
    sleep: async () => {
      const result = await x.queue.reconcile();
      assert.equal(result.processed, 1);
      assert.equal(x.events.length, 0);
      x.f.advance(1000);
    },
  });
  assert.equal(row.status, 'success');
  assert.equal(x.requests.length, 2);
  assert.deepEqual(suggestedLinkedAiRoute(x.ctx), x.route);
  await x.queue.reconcile();
  assert.equal(x.requests.length, 3);
  const facts = x.requests.map((request) => JSON.parse(request.messages[0].content[0].text));
  assert.deepEqual(facts.map((item) => item.checkpoint), ['sr', 'genshin', 'final']);
  assert.ok(facts.every((item) => item.runId === row.runId && !item.retrospective));
  assert.deepEqual(facts[0].evidence.map((item) => item.id), ['R1', 'S1']);
  assert.equal(facts[1].evidence.find((item) => item.id === 'S1').toolSuccess, true);
  assert.equal(facts[2].evidence.find((item) => item.id === 'G1').cleanupOk, true);
  for (const request of x.requests) {
    assert.deepEqual(request.tools, []);
    assert.ok(!('sessionId' in request) && !('toolHistory' in request));
    assert.deepEqual({ provider: request.provider, model: request.model }, x.route);
  }
  assert.deepEqual(x.events.map((event) => event.type), ['turn/start', 'step/start', 'system/message', 'user/message', 'assistant/message', 'step/end', 'turn/end']);
  const assistant = x.events.find((event) => event.type === 'assistant/message');
  assert.equal(assistant.data.message.id, `linked-ai-${row.runId}`);
  assert.deepEqual(assistant.data.message.source, { kind: 'model', ...x.route });
  assert.match(assistant.data.message.content[0].text, /模拟模型生成的评述/);
  assert.equal(x.view(row.runId).items.final.delivery, 'delivered');
  assert.equal(x.view(row.runId).items.final.sessionId, `session-${row.runId}`);
  assert.deepEqual(await x.queue.reconcile(), { ok: true, processed: 0 });
  assert.equal(x.flushCalls(), 1);
});

test('桌面端错过阶段时标记回顾，模型输入只包含同轮白名单字段', async (t) => {
  const x = setup(t);
  const row = await x.run();
  const staleId = randomUUID();
  const secret = '模拟敏感值：账号、日志、截图、路径和其他轮次';
  Object.assign(row, { path: 'C:\\private\\profile', error: secret, stdout: secret, screenshot: secret });
  Object.assign(row.stages[0].evidence.record, { error: secret, screenshot: secret, stdout: secret });
  x.save(row.runId, row);
  x.save(staleId, row);
  await x.queue.reconcile();
  assert.equal(x.requests.length, 3);
  assert.equal(x.view(row.runId).items.sr.retrospective, true);
  assert.equal(x.view(row.runId).items.genshin.retrospective, true);
  assert.equal(x.view(staleId), null);
  for (const { messages } of x.requests) {
    const { text } = messages[0].content[0];
    assert.ok(!text.includes(secret) && !text.includes('private') && !text.includes(staleId) && !text.includes('当前配置'));
    assert.equal(JSON.parse(text).runId, row.runId);
  }
});

test('旧三月七证据不能生成或投递成功的最终 AI 报告', async (t) => {
  const x = setup(t);
  const row = await x.run();
  row.stages[0].evidence.record.run_id = 'old-run';
  x.save(row.runId, row);
  await x.queue.reconcile();
  assert.equal(x.view(row.runId).items.final.generation, 'no-evidence');
  assert.ok(x.requests.every((request) => JSON.parse(request.messages[0].content[0].text).checkpoint !== 'final'));
  assert.equal(x.events.length, 0);
});

for (const mode of ['failure', 'tool', 'wrong-status', 'wrong-refs', 'incomplete']) {
  test(`模型输出 ${mode}：记录失败、无自动重试，允许明确手动重试`, async (t) => {
    const x = setup(t);
    x.host.modelMode = mode;
    const row = await x.run();
    await x.queue.reconcile();
    assert.equal(x.view(row.runId).items.final.generation, 'failed');
    assert.equal(x.view(row.runId).items.final.delivery, 'waiting');
    assert.equal(x.events.length, 0);
    const calls = x.requests.length;
    await x.queue.reconcile();
    assert.equal(x.requests.length, calls);
    x.host.modelMode = 'ok';
    assert.equal((await x.queue.reconcile({ retryRunId: row.runId })).processed, 1);
    assert.equal(x.requests.length, calls + 1);
    assert.equal(x.view(row.runId).items.final.delivery, 'delivered');
  });
}

for (const flush of [false, 'throw']) {
  test(`落盘状态 ${flush}：手动投递重试复用同一模型结果及会话消息`, async (t) => {
    const x = setup(t);
    x.host.flushMode = flush;
    const row = await x.run();
    await x.queue.reconcile();
    assert.equal(x.view(row.runId).items.final.delivery, 'failed');
    assert.equal(x.view(row.runId).items.final.generation, 'ready');
    assert.equal(x.view(row.runId).items.final.sessionId, undefined);
    await x.queue.reconcile();
    assert.equal(x.flushCalls(), 1);
    const calls = x.requests.length;
    x.host.flushMode = true;
    await x.queue.reconcile({ retryRunId: row.runId });
    assert.equal(x.requests.length, calls);
    assert.equal(x.creates.length, 1);
    assert.equal(x.events.length, 7);
    assert.equal(x.flushCalls(), 2);
    assert.equal(x.view(row.runId).items.final.delivery, 'delivered');
  });
}

test('宿主重启后已有完整会话：人工重试只核对磁盘记录', async (t) => {
  const x = setup(t);
  x.host.flushMode = false;
  const row = await x.run();
  await x.queue.reconcile();
  assert.equal(x.view(row.runId).items.final.delivery, 'failed');
  const calls = x.requests.length;
  x.host.live = false;
  await x.queue.reconcile({ retryRunId: row.runId });
  assert.equal(x.view(row.runId).items.final.delivery, 'delivered');
  assert.equal(x.flushCalls(), 1);
  assert.equal(x.creates.length, 1);
  assert.equal(x.requests.length, calls);
  assert.equal(x.events.length, 7);
});

test('模型服务缺失会明确报错；缓存被调换为其他轮次时重试失败', async (t) => {
  const x = setup(t);
  delete x.ctx.llm;
  const row = await x.run();
  await x.queue.reconcile();
  assert.match(x.view(row.runId).items.final.error, /模型流接口不可用/);
  const file = path.join(x.dir(row.runId), 'ai-final.json');
  const stored = JSON.parse(fs.readFileSync(file, 'utf8'));
  stored.facts.runId = randomUUID();
  writeJson(file, stored);
  const result = await x.queue.reconcile({ retryRunId: row.runId });
  assert.equal(result.ok, false);
  assert.match(result.error, /不属于本轮/);
  assert.equal(x.requests.length, 0);
  assert.equal(x.events.length, 0);
});

test('联动确认绑定模型服务和模型，但可移除禁用的排班', (t) => {
  const x = setup(t);
  authorizeLinked(x.f.stateDir, x.f.config, 'run', true);
  checkLinkedAuthorization(x.f.stateDir, x.f.config, 'run');
  const changed = { ...x.f.config, ai: { ...x.route, model: 'another-model' } };
  assert.throws(() => checkLinkedAuthorization(x.f.stateDir, changed, 'run'), /尚未获得真实执行确认/);
  const absent = { ...x.f.config, enabled: false, ai: { provider: '', model: '' } };
  assert.throws(() => authorizeLinked(x.f.stateDir, absent, 'run', true), /联动需要 AI 报告/);
  authorizeLinked(x.f.stateDir, absent, 'schedule', true);
});
