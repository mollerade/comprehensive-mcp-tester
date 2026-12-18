/**
 * v0.0.12 Agent playground & eval unit tests (#30-#34).
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { jsOrder } from '../src/ui/assemble.js';

const UI_JS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'ui', 'js');

function loadClient(fetchFn) {
  const elements = new Map();
  const makeEl = (id) => ({
    id, value: '', checked: false, textContent: '', innerHTML: '', hidden: false, style: {}, title: '',
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
    addEventListener() {}, getAttribute() { return null; }, setAttribute() {}, removeAttribute() {},
    appendChild() {}, remove() {}, click() {}, select() {}, scrollIntoView() {},
    getBoundingClientRect: () => ({ width: 100, height: 50 }),
  });
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeEl(id));
    return elements.get(id);
  };
  const ctx = {
    document: { getElementById: getEl, querySelectorAll: () => [], createElement: () => makeEl(''), addEventListener() {}, execCommand() { return true; }, body: makeEl('body'), documentElement: makeEl('html') },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    window: { innerWidth: 1200, innerHeight: 800, addEventListener() {}, opener: null },
    location: { pathname: '/', search: '', origin: 'http://127.0.0.1:8787', protocol: 'http:', hostname: '127.0.0.1' },
    navigator: {}, crypto: globalThis.crypto, TextEncoder,
    setInterval: () => 0, clearInterval() {}, setTimeout: (fn) => { fn(); return 0; }, alert() {}, console,
    Blob: function (parts) { this.parts = parts; },
    fetch: fetchFn || (() => Promise.resolve({ status: 200, ok: true, json: () => Promise.resolve({ status: 200, headers: {}, body: '{"jsonrpc":"2.0","id":1,"result":{"ok":true}}', diag: { ok: true, totalMs: 5 } }) })),
    btoa: globalThis.btoa, URL,
  };
  ctx.globalThis = ctx;
  ctx.document.body.removeChild = () => {};
  vm.createContext(ctx);
  for (const f of jsOrder()) {
    const filename = join(UI_JS_DIR, f);
    new vm.Script(readFileSync(filename, 'utf8'), { filename }).runInContext(ctx);
  }
  return ctx;
}

const ECHO_TOOL = { name: 'echo', description: 'Echo', inputSchema: { type: 'object', required: ['text'], properties: { text: { type: 'string' } } } };
const RO_TOOL = { name: 'ro', annotations: { readOnlyHint: true }, inputSchema: { type: 'object', properties: {} } };
const DESTR_TOOL = { name: 'wipe', annotations: { readOnlyHint: true, destructiveHint: true }, inputSchema: { type: 'object', properties: {} } };

let c;
beforeEach(() => { c = loadClient(); c.state.serverUrl = 'http://127.0.0.1:8788/mcp'; c.state.tools = [ECHO_TOOL, RO_TOOL, DESTR_TOOL]; });

test('AC-AGENT-LLM-01: Ollama detected', async () => {
  const cli = loadClient(() => Promise.resolve({ json: () => Promise.resolve({ status: 200, body: JSON.stringify({ models: [{ name: 'llama3' }] }) }) }));
  const r = await cli.detectLocalLlm('http://127.0.0.1:11434');
  assert.equal(r.ok, true);
  assert.equal(r.provider, 'ollama');
});

test('AC-AGENT-LLM-02: LM Studio detected', async () => {
  const cli = loadClient(() => Promise.resolve({ json: () => Promise.resolve({ status: 200, body: JSON.stringify({ data: [{ id: 'qwen' }] }) }) }));
  const r = await cli.detectLocalLlm('http://127.0.0.1:1234');
  assert.equal(r.ok, true);
  assert.equal(r.provider, 'lmstudio');
});

test('AC-AGENT-LLM-03: Tool conversion', () => {
  const out = c.toProviderTools([ECHO_TOOL], 'openai');
  assert.equal(out[0].type, 'function');
  assert.equal(out[0].function.name, 'echo');
  assert.equal(c.toProviderTools([{ name: 'x' }], 'other')[0].type, 'tool');
});

test('AC-AGENT-LLM-04: Unreachable model explained', async () => {
  const cli = loadClient(() => Promise.resolve({ json: () => Promise.resolve({ status: 0, error: 'ECONNREFUSED' }) }));
  const r = await cli.detectLocalLlm();
  assert.equal(r.ok, false);
  assert.match(r.error, /ECONNREFUSED/);
});

test('AC-AGENT-RUN-01: Tool call executed and fed back', async () => {
  let turn = 0;
  const cli = loadClient((url) => {
    if (url === '/llm') {
      turn++;
      const msg = turn === 1
        ? { role: 'assistant', tool_calls: [{ function: { name: 'echo', arguments: '{"text":"hi"}' } }] }
        : { role: 'assistant', content: 'done' };
      return Promise.resolve({ json: () => Promise.resolve({ status: 200, body: JSON.stringify({ choices: [{ message: msg }] }) }) });
    }
    return Promise.resolve({ json: () => Promise.resolve({ status: 200, headers: {}, body: '{"jsonrpc":"2.0","id":1,"result":{"echo":"hi"}}', diag: { ok: true, totalMs: 5 } }) });
  });
  cli.state.serverUrl = 'http://127.0.0.1:8788/mcp';
  cli.state.tools = [ECHO_TOOL, { name: 'wrong', inputSchema: { type: 'object', properties: {} } }];
  const r = await cli.runAgentLoop('say hi', { endpoint: 'http://127.0.0.1:11434/v1/chat/completions', onApprove: () => ({ approved: true }) });
  assert.equal(r.executed.length, 1);
  assert.equal(r.steps, 2);
});

test('AC-AGENT-RUN-02: Invalid arguments not sent', async () => {
  let mcpCalls = 0;
  const cli = loadClient((url) => {
    if (url === '/llm') {
      const msg = mcpCalls === 0 ? { role: 'assistant', tool_calls: [{ function: { name: 'echo', arguments: '{}' } }] } : { role: 'assistant', content: 'ok' };
      mcpCalls++;
      return Promise.resolve({ json: () => Promise.resolve({ status: 200, body: JSON.stringify({ choices: [{ message: msg }] }) }) });
    }
    throw new Error('should not call /proxy');
  });
  cli.state.tools = [ECHO_TOOL, { name: 'wrong', inputSchema: { type: 'object', properties: {} } }];
  const r = await cli.runAgentLoop('bad', { endpoint: 'http://127.0.0.1:11434/v1/chat/completions' });
  assert.equal(r.executed.length, 0);
});

test('AC-AGENT-RUN-03: Hallucinated tool handled', async () => {
  let turn = 0;
  const cli = loadClient(() => {
    turn++;
    const msg = turn === 1 ? { role: 'assistant', tool_calls: [{ function: { name: 'does_not_exist', arguments: '{}' } }] } : { role: 'assistant', content: 'ok' };
    return Promise.resolve({ json: () => Promise.resolve({ status: 200, body: JSON.stringify({ choices: [{ message: msg }] }) }) });
  });
  cli.state.tools = [ECHO_TOOL, { name: 'wrong', inputSchema: { type: 'object', properties: {} } }];
  const r = await cli.runAgentLoop('hallucinate', { endpoint: 'http://127.0.0.1:11434/v1/chat/completions' });
  assert.match(r.messages[2].content, /Unknown tool/);
});

test('AC-AGENT-RUN-04: Step limit', async () => {
  const cli = loadClient((url) => {
    if (url === '/llm') {
      return Promise.resolve({ json: () => Promise.resolve({ status: 200, body: JSON.stringify({ choices: [{ message: { role: 'assistant', tool_calls: [{ function: { name: 'ro', arguments: {} } }] } }] }) }) });
    }
    return Promise.resolve({ json: () => Promise.resolve({ status: 200, headers: {}, body: '{"jsonrpc":"2.0","id":1,"result":{}}', diag: { ok: true, totalMs: 5 } }) });
  });
  cli.state.serverUrl = 'http://127.0.0.1:8788/mcp';
  cli.state.tools = [RO_TOOL];
  cli.state.agent.autoApprove.ro = true;
  const r = await cli.runAgentLoop('loop', { endpoint: 'http://127.0.0.1:11434/v1/chat/completions', maxSteps: 5 });
  assert.equal(r.steps, 5);
});

test('AC-AGENT-RUN-05: Abort', async () => {
  const cli = loadClient(() => {
    cli.stopAgentLoop();
    return Promise.resolve({ json: () => Promise.resolve({ status: 200, body: JSON.stringify({ choices: [{ message: { role: 'assistant', tool_calls: [{ function: { name: 'ro', arguments: {} } }] } }] }) }) });
  });
  cli.state.tools = [RO_TOOL];
  cli.state.agent.autoApprove.ro = true;
  const r = await cli.runAgentLoop('stop', { endpoint: 'http://127.0.0.1:11434/v1/chat/completions' });
  assert.equal(r.stopped, true);
});

test('AC-AGENT-RUN-06: Linked to the Log', async () => {
  let turn = 0;
  const cli = loadClient((url) => {
    if (url === '/llm') {
      turn++;
      const msg = turn === 1 ? { role: 'assistant', tool_calls: [{ function: { name: 'ro', arguments: {} } }] } : { role: 'assistant', content: 'done' };
      return Promise.resolve({ json: () => Promise.resolve({ status: 200, body: JSON.stringify({ choices: [{ message: msg }] }) }) });
    }
    return Promise.resolve({ json: () => Promise.resolve({ status: 200, headers: {}, body: '{"jsonrpc":"2.0","id":1,"result":{}}', diag: { ok: true, totalMs: 5 } }) });
  });
  cli.state.serverUrl = 'http://127.0.0.1:8788/mcp';
  cli.state.tools = [RO_TOOL];
  const r = await cli.runAgentLoop('log', { endpoint: 'http://127.0.0.1:11434/v1/chat/completions', onApprove: () => ({ approved: true }) });
  assert.ok(r.executed[0].logSeq >= 1);
});

test('AC-AGENT-SAFETY-01: Ask by default', () => {
  assert.equal(c.needsToolApproval(ECHO_TOOL), true);
  assert.equal(c.needsToolApproval(null), true);
});

test('AC-AGENT-SAFETY-02: Reject returns an error to the model', async () => {
  let turn = 0;
  const cli = loadClient(() => {
    turn++;
    const msg = turn === 1 ? { role: 'assistant', tool_calls: [{ function: { name: 'echo', arguments: '{"text":"hi"}' } }] } : { role: 'assistant', content: 'ok' };
    return Promise.resolve({ json: () => Promise.resolve({ status: 200, body: JSON.stringify({ choices: [{ message: msg }] }) }) });
  });
  cli.state.tools = [ECHO_TOOL, { name: 'wrong', inputSchema: { type: 'object', properties: {} } }];
  const r = await cli.runAgentLoop('rej', { endpoint: 'http://127.0.0.1:11434/v1/chat/completions', onApprove: () => ({ approved: false }) });
  assert.match(r.messages[2].content, /Rejected by user/);
});

test('AC-AGENT-SAFETY-03: Auto-approve only for read-only tools', () => {
  assert.equal(c.canAutoApproveTool(RO_TOOL), true);
  assert.equal(c.canAutoApproveTool(ECHO_TOOL), false);
});

test('AC-AGENT-SAFETY-04: Destructive always asks', () => {
  c.state.agent.autoApprove.wipe = true;
  assert.equal(c.needsToolApproval(DESTR_TOOL), true);
});

test('AC-AGENT-SAFETY-05: Edit before approving', async () => {
  let turn = 0;
  const cli = loadClient((url) => {
    if (url === '/llm') {
      turn++;
      const msg = turn === 1 ? { role: 'assistant', tool_calls: [{ function: { name: 'echo', arguments: '{"text":"hi"}' } }] } : { role: 'assistant', content: 'ok' };
      return Promise.resolve({ json: () => Promise.resolve({ status: 200, body: JSON.stringify({ choices: [{ message: msg }] }) }) });
    }
    return Promise.resolve({ json: () => Promise.resolve({ status: 200, headers: {}, body: '{"jsonrpc":"2.0","id":1,"result":{}}', diag: { ok: true, totalMs: 5 } }) });
  });
  cli.state.serverUrl = 'http://127.0.0.1:8788/mcp';
  cli.state.tools = [ECHO_TOOL, { name: 'wrong', inputSchema: { type: 'object', properties: {} } }];
  const r = await cli.runAgentLoop('edit', { endpoint: 'http://127.0.0.1:11434/v1/chat/completions', onApprove: () => ({ approved: true, args: { text: 'edited' } }) });
  assert.equal(r.executed[0].args.text, 'edited');
});

test('AC-AGENT-SAFETY-06: Settings reset on reload', () => {
  c.state.agent.autoApprove.ro = true;
  const reloaded = loadClient();
  reloaded.state.tools = [RO_TOOL];
  assert.equal(reloaded.needsToolApproval(RO_TOOL), true);
});

function makeEvalClient() {
  let idx = 0;
  const scripted = [
    { name: 'echo', arguments: '{"text":"1"}' },
    { name: 'echo', arguments: '{"text":"2"}' },
    { name: 'echo', arguments: '{"text":"3"}' },
    { name: 'echo', arguments: '{}' },
    { name: 'wrong', arguments: '{"text":"5"}' },
  ];
  const cli = loadClient(() => {
    const tc = scripted[idx++ % scripted.length];
    return Promise.resolve({ json: () => Promise.resolve({ status: 200, body: JSON.stringify({ choices: [{ message: { tool_calls: [{ function: tc }] } }] }) }) });
  });
  cli.state.tools = [ECHO_TOOL, { name: 'wrong', inputSchema: { type: 'object', properties: {} } }];
  return cli;
}
const EVAL_PROMPTS = [1, 2, 3, 4, 5].map((n) => ({ prompt: 'p' + n, expectedTool: 'echo' }));

test('AC-AGENT-EVAL-01: Selection accuracy', async () => {
  const res = await makeEvalClient().runAgentEval(EVAL_PROMPTS, { endpoint: 'http://127.0.0.1:11434/v1/chat/completions', repeat: 1 });
  assert.equal(res.summary.selectionAccuracy, 0.8);
});

test('AC-AGENT-EVAL-02: Argument validity', async () => {
  const res = await makeEvalClient().runAgentEval(EVAL_PROMPTS, { endpoint: 'http://127.0.0.1:11434/v1/chat/completions', repeat: 1 });
  assert.equal(res.summary.argumentValidity, 0.8);
});

test('AC-AGENT-EVAL-03: Dry run by default', async () => {
  const res = await makeEvalClient().runAgentEval(EVAL_PROMPTS, { endpoint: 'http://127.0.0.1:11434/v1/chat/completions' });
  assert.equal(res.dryRun, true);
});

test('AC-AGENT-EVAL-04: Repeat runs', async () => {
  const res = await makeEvalClient().runAgentEval(EVAL_PROMPTS, { endpoint: 'http://127.0.0.1:11434/v1/chat/completions', repeat: 3 });
  assert.equal(res.rows.length, 15);
});

test('AC-AGENT-EVAL-05: A/B comparison', async () => {
  const cli = makeEvalClient();
  const a = await cli.runAgentEval(EVAL_PROMPTS, { endpoint: 'http://127.0.0.1:11434/v1/chat/completions' });
  const b = await cli.runAgentEval(EVAL_PROMPTS, { endpoint: 'http://127.0.0.1:11434/v1/chat/completions', tools: [{ ...ECHO_TOOL, description: 'B' }] });
  assert.equal(cli.compareAgentEval(a, b).deltaSelection, 0);
});

test('AC-AGENT-EVAL-06: Export', async () => {
  const cli = makeEvalClient();
  const res = await cli.runAgentEval(EVAL_PROMPTS, { endpoint: 'http://127.0.0.1:11434/v1/chat/completions' });
  assert.ok(JSON.parse(cli.exportAgentEval(res)).summary);
  assert.equal(cli.summarizeEvalRows([]).selectionAccuracy, 0);
});
