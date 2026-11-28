import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { apply as hostApply } from '../index.js';
import { defaultState } from '../lib/state.mjs';
import { checkLinkedAuthorization, linkedDigest } from '../lib/linked-host.mjs';
import { normalizeLinkedConfig } from '../lib/linked-config.mjs';
import { writeJson } from '../lib/report.mjs';
import { fixture } from './fixtures/linked.mjs';

function uiFixture(view) {
  let module, panelElement, states = [], cursor = 0;
  const requests = [];
  const React = {
    createElement(type, props, ...children) { return { type, props: props || {}, children: children.flat(5) }; },
    useState(initial) { const index = cursor++; if (!(index in states)) states[index] = initial; return [states[index], (value) => { states[index] = typeof value === 'function' ? value(states[index]) : value; }]; },
    useRef(value) { return { current: value }; }, useEffect() {},
  };
  const sandbox = {
    window: { confirm: () => false, __ModuleLoader__: { load(value) { module = value.factory(() => React); } } },
    document: { createElement: () => ({ setAttribute() {} }), head: { appendChild() {} } },
    fetch: async (url, options) => { requests.push({ url, body: JSON.parse(options?.body || '{}') }); return { ok: true, text: async () => '{"ok":true}' }; },
    setInterval, clearInterval, setTimeout, clearTimeout, console,
  };
  vm.runInNewContext(fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8'), sandbox);
  const ctx = { effect() {}, locale: { bind: () => (key) => key }, slots: { inject(name, fn) { fn(); }, register(options, render) { panelElement = render(); } } };
  module.apply(ctx);
  states[0] = { games: [{ id: 'sr', title: '星铁', mode: 'real', schedule: { time: '08:00', weekdays: 'daily', catchUp: true }, timeoutMin: 60 }], ui: {}, linked: view };
  cursor = 0;
  const panel = panelElement.type(panelElement.props);
  function find(tree, predicate) { if (!tree || typeof tree !== 'object') return null; if (predicate(tree)) return tree; for (const child of tree.children || []) { const value = find(child, predicate); if (value) return value; } return null; }
  const linked = find(panel, (node) => node.props?.view === view);
  states = []; cursor = 0;
  return { requests, sandbox, find, render() { cursor = 0; return linked.type(linked.props); } };
}
const viewOf = (config, status = 'success') => ({ config, digest: linkedDigest(config), conflicts: [], task: { taskName: 'isolated-linked' }, latest: { runId: 'test-run', status, phase: 'done', stages: [{ game: 'sr', status, phase: 'done', cleanup: { ok: status === 'success' } }] } });

for (const status of ['running', 'success', 'partial', 'unknown', 'failed', 'timeout', 'aborted']) test(`GUI 显示联动阶段：${status}`, () => {
  const f = fixture(); try { const ui = uiFixture(viewOf(f.config, status)); const tree = ui.render(); assert.match(JSON.stringify(tree), new RegExp(status)); assert.match(JSON.stringify(tree), /525/); assert.ok(ui.find(tree, (node) => node.type === 'input' && node.props.max === 1440)); } finally { f.dispose(); }
});
test('GUI 修改超时可保存 210/270，保存不会隐式注册', async () => {
  const f = fixture(); try {
    const ui = uiFixture(viewOf(f.config)); let tree = ui.render();
    const input = ui.find(tree, (node) => node.type === 'input' && node.props.max === 1440);
    input.props.onChange({ target: { value: '211' } }); tree = ui.render();
    await ui.find(tree, (node) => node.type === 'button' && node.children.includes('linkedSave')).props.onClick();
    assert.equal(ui.requests.filter((row) => row.url.includes('/linked/')).length, 1); assert.equal(ui.requests[0].url, '/api/game-daily/linked/save'); assert.equal(ui.requests[0].body.config.timeouts.sr, 211); assert.equal(ui.requests[0].body.config.timeouts.genshin, 270);
  } finally { f.dispose(); }
});
test('GUI 真实运行与排班确认取消时不调用接口', async () => {
  const f = fixture(); try { const ui = uiFixture(viewOf(f.config)); const tree = ui.render(); for (const label of ['linkedRun', 'linkedRegister']) await ui.find(tree, (node) => node.type === 'button' && node.children.includes(label)).props.onClick(); assert.equal(ui.requests.length, 0); } finally { f.dispose(); }
});
test('GUI 在实际运行和启用排班确认中展示容器回收说明，并提供中断核对步骤', async () => {
  const f = fixture();
  try {
    const ui = uiFixture(viewOf(f.config));
    const prompts = [];
    ui.sandbox.window.confirm = (prompt) => { prompts.push(prompt); return false; };
    const tree = ui.render();
    const help = ui.find(tree, (node) => node.type === 'details' && node.children.some((item) => item?.children?.includes('linkedProcessHelp')));
    assert.ok(help);
    assert.ok(ui.find(help, (node) => node.children?.includes('linkedIdentityReview')));
    for (const label of ['linkedRun', 'linkedRegister']) {
      await ui.find(tree, (node) => node.type === 'button' && node.children.includes(label)).props.onClick();
    }
    assert.equal(prompts.length, 2);
    for (const prompt of prompts) {
      assert.match(prompt, /linkedJobClose/);
      assert.match(prompt, /linkedAiConsent/);
      assert.match(prompt, /fixture-provider/);
    }
    assert.equal(ui.requests.length, 0);
  } finally { f.dispose(); }
});
test('GUI 分别显示控制器、AI 生成与投递失败，重试只发送报告编号及阶段', async (t) => {
  const f = fixture();
  t.after(f.dispose);
  const view = viewOf(f.config);
  view.aiReport = { route: f.config.ai, items: { final: { generation: 'ready', delivery: 'failed', error: '模拟会话不可写入', text: '模型生成的联动评述' } } };
  const ui = uiFixture(view);
  const tree = ui.render();
  for (const value of ['linkedResult', 'linkedAiReady', 'linkedAiFailed', 'linkedAiDelivery', '模拟会话不可写入', '模型生成的联动评述']) {
    assert.match(JSON.stringify(tree), new RegExp(value));
  }
  await ui.find(tree, (node) => node.type === 'button' && node.children.includes('linkedAiRetry')).props.onClick();
  assert.deepEqual(ui.requests.filter((item) => item.url.includes('/linked/')), [
    { url: '/api/game-daily/linked/retry-ai', body: { runId: 'test-run', checkpoint: 'final' } },
  ]);
});
test('旧版未包含容器回收说明的授权需要重新确认', () => {
  const f = fixture();
  try {
    const oldDigest = createHash('sha256').update(JSON.stringify(normalizeLinkedConfig(f.config))).digest('hex');
    writeJson(path.join(f.stateDir, 'linked', 'authorization.json'), { digest: oldDigest, scopes: ['run', 'schedule'] });
    for (const action of ['run', 'schedule']) assert.throws(() => checkLinkedAuthorization(f.stateDir, f.config, action), /尚未获得真实执行确认/);
  } finally { f.dispose(); }
});
test('Host 保存保留旧单游戏配置，排班预览为 525，未经确认不启动', async () => {
  const f = fixture();
  const priorDir = process.env.DSH_GAME_DAILY_STATE_DIR;
  const priorPrefix = process.env.DSH_GAME_DAILY_TASK_PREFIX;
  try {
    process.env.DSH_GAME_DAILY_STATE_DIR = f.stateDir; process.env.DSH_GAME_DAILY_TASK_PREFIX = 'isolated-test-';
    const old = defaultState(); old.games.sr.timeoutMin = 123;
    fs.writeFileSync(path.join(f.stateDir, 'state.json'), JSON.stringify(old));
    let handler;
    hostApply({ effect(fn, label) { if (label.includes('路由')) fn(); }, webServer: { register(value) { handler = value.handler; } }, logger: () => ({ info() {}, warn() {}, error() {} }) });
    async function request(route, body) {
      const req = Readable.from([Buffer.from(JSON.stringify(body))]); req.method = 'POST'; req.url = `/api/game-daily${route}`;
      let statusCode, data;
      await handler(req, { writeHead(code) { statusCode = code; }, end(text) { data = JSON.parse(text); } });
      return { statusCode, data };
    }
    const saved = await request('/linked/save', { config: f.config });
    assert.equal(saved.statusCode, 200);
    const state = JSON.parse(fs.readFileSync(path.join(f.stateDir, 'state.json')));
    assert.equal(state.games.sr.timeoutMin, 123); assert.equal(state.linked.timeouts.sr, 210);
    const preview = await request('/linked/register', { digest: linkedDigest(f.config), preview: true });
    assert.equal(preview.statusCode, 200); assert.equal(preview.data.plan.games[0].timeoutMin, 525);
    assert.equal((await request('/linked/run', { digest: linkedDigest(f.config), confirmed: false })).statusCode, 500);
    assert.equal((await request('/linked/run', { digest: 'stale', confirmed: true })).statusCode, 400);
    assert.ok(!fs.existsSync(path.join(f.stateDir, 'linked', 'authorization.json')));
    assert.ok(!fs.existsSync(path.join(f.stateDir, 'automation', 'linked-tasks.json')));
    fs.mkdirSync(path.join(f.stateDir, 'linked'), { recursive: true });
    fs.writeFileSync(path.join(f.stateDir, 'linked', 'latest.json'), JSON.stringify({ runId: 'active-linked', status: 'running', stages: [{ game: 'sr', phase: 'running' }] }));
    assert.equal((await request('/stop', { game: 'sr' })).statusCode, 200);
    assert.ok(fs.existsSync(path.join(f.stateDir, 'linked', 'active-linked.stop.json')));
  } finally {
    if (priorDir === undefined) delete process.env.DSH_GAME_DAILY_STATE_DIR; else process.env.DSH_GAME_DAILY_STATE_DIR = priorDir;
    if (priorPrefix === undefined) delete process.env.DSH_GAME_DAILY_TASK_PREFIX; else process.env.DSH_GAME_DAILY_TASK_PREFIX = priorPrefix;
    f.dispose();
  }
});
