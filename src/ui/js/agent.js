/* ── Agent playground & tool-description evaluation (#30-#34) ── */

function toProviderTools(tools, provider) {
  var list = Array.isArray(tools) ? tools : [], out = [];
  for (var i = 0; i < list.length; i++) {
    var t = list[i];
    out.push({
      type: provider === 'openai' ? 'function' : 'tool',
      function: { name: t.name, description: t.description || '', parameters: t.inputSchema || { type: 'object', properties: {} } }
    });
  }
  return out;
}

function llmRequest(url, method, payload) {
  return fetch('/llm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: url, method: method || 'POST', payload: payload })
  }).then(function(r) { return r.json(); });
}

function safeJson(text, fallback) {
  if (!text) return fallback;
  try { return JSON.parse(text); } catch (e) { return fallback; }
}

function detectLocalLlm(baseUrl) {
  var base = String(baseUrl || 'http://127.0.0.1:11434').replace(/\/+$/, '');
  var isOllama = base.indexOf('11434') !== -1;
  var path = isOllama ? '/api/tags' : '/v1/models';
  return llmRequest(base + path, 'GET', null).then(function(res) {
    if (!res || !res.status || res.status >= 400) {
      return { ok: false, provider: isOllama ? 'ollama' : 'lmstudio', error: (res && res.error) || ('Unreachable local model at ' + base) };
    }
    var data = safeJson(res.body, {});
    return { ok: true, provider: isOllama ? 'ollama' : 'lmstudio', models: data.models || data.data || [] };
  });
}

function canAutoApproveTool(tool) {
  var ann = (tool && tool.annotations) || {};
  return !ann.destructiveHint && ann.readOnlyHint === true;
}

function needsToolApproval(tool) {
  if (!tool) return true;
  if (!canAutoApproveTool(tool)) return true;
  return !((state.agent && state.agent.autoApprove && state.agent.autoApprove[tool.name]) === true);
}

function findMcpTool(name, toolsList) {
  var list = toolsList || state.tools || [];
  for (var i = 0; i < list.length; i++) { if (list[i].name === name) return list[i]; }
  return null;
}

function validateToolArgs(tool, args) {
  var req = (tool && tool.inputSchema && tool.inputSchema.required) || [];
  var a = args && typeof args === 'object' ? args : {};
  for (var i = 0; i < req.length; i++) {
    if (a[req[i]] === undefined) return 'Missing required argument: ' + req[i];
  }
  return null;
}

function stopAgentLoop() {
  if (state.agent) state.agent.stopped = true;
}

function execApprovedTool(name, args) {
  var body = buildBody('tools/call', { name: name, arguments: args });
  return sendBody(body, 'agent').then(function(r) {
    var seq = (state.log[0] && state.log[0].seq) || null;
    return { ok: !r.isErr, logSeq: seq, output: r.data };
  });
}

function handleSingleToolCall(tc, opts) {
  var name = tc.function && tc.function.name;
  var args = {};
  try { args = typeof tc.function.arguments === 'string' ? JSON.parse(tc.function.arguments || '{}') : (tc.function.arguments || {}); } catch (e) { args = {}; }
  var tool = findMcpTool(name, opts.tools);
  if (!tool) return Promise.resolve({ role: 'tool', name: name, content: JSON.stringify({ error: 'Unknown tool: ' + name }) });
  var argErr = validateToolArgs(tool, args);
  if (argErr) return Promise.resolve({ role: 'tool', name: name, content: JSON.stringify({ error: argErr }) });
  var approveP = needsToolApproval(tool) && opts.onApprove ? Promise.resolve(opts.onApprove(tool, args)) : Promise.resolve({ approved: true, args: args });
  return approveP.then(function(dec) {
    if (!dec || !dec.approved) return { role: 'tool', name: name, content: JSON.stringify({ error: 'Rejected by user' }) };
    return execApprovedTool(name, dec.args || args).then(function(res) {
      opts.executed.push({ name: name, args: dec.args || args, logSeq: res.logSeq });
      return { role: 'tool', name: name, logSeq: res.logSeq, content: JSON.stringify(res.output) };
    });
  });
}

function parseAssistantMsg(res) {
  var parsed = safeJson(res && res.body, {});
  var choice = parsed.choices && parsed.choices[0];
  return (choice && choice.message) || { role: 'assistant', content: '' };
}

function runAgentLoop(prompt, opts) {
  var o = Object.assign({ maxSteps: 5, tools: state.tools, executed: [] }, opts || {});
  state.agent = state.agent || { autoApprove: {}, stopped: false };
  state.agent.stopped = false;
  var messages = [{ role: 'user', content: prompt }], steps = 0;
  function next() {
    if (state.agent.stopped || steps >= o.maxSteps) return Promise.resolve({ steps: steps, stopped: !!state.agent.stopped, messages: messages, executed: o.executed });
    steps++;
    return llmRequest(o.endpoint, 'POST', { model: o.model || 'llama3', messages: messages, tools: toProviderTools(o.tools, 'openai') }).then(function(res) {
      var msg = parseAssistantMsg(res);
      messages.push(msg);
      var calls = msg.tool_calls || [];
      if (!calls.length) return { steps: steps, stopped: false, messages: messages, executed: o.executed };
      return handleSingleToolCall(calls[0], o).then(function(toolMsg) {
        messages.push(toolMsg);
        return next();
      });
    });
  }
  return next();
}

function evalSinglePrompt(item, o) {
  var tools = o.tools || state.tools || [];
  return llmRequest(o.endpoint, 'POST', { model: o.model || 'llama3', messages: [{ role: 'user', content: item.prompt }], tools: toProviderTools(tools, 'openai') }).then(function(res) {
    var msg = parseAssistantMsg(res), tc = (msg.tool_calls && msg.tool_calls[0]) || null;
    var fn = tc && tc.function, picked = (fn && fn.name) || null;
    var args = safeJson(fn && fn.arguments, {}), tool = findMcpTool(picked, tools);
    return { prompt: item.prompt, expected: item.expectedTool, picked: picked, selectedOk: picked === item.expectedTool, validArgs: !!(tool && !validateToolArgs(tool, args)) };
  });
}

function summarizeEvalRows(rows) {
  var sel = 0, valid = 0;
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].selectedOk) sel++;
    if (rows[i].validArgs) valid++;
  }
  return { total: rows.length, selectionAccuracy: rows.length ? sel / rows.length : 0, argumentValidity: rows.length ? valid / rows.length : 0 };
}

function runAgentEval(prompts, opts) {
  var o = opts || {}, repeat = o.repeat || 1, rows = [], idx = 0, r = 0;
  function step() {
    if (idx >= prompts.length) { r++; idx = 0; }
    if (r >= repeat) return Promise.resolve({ dryRun: !o.execute, repeat: repeat, summary: summarizeEvalRows(rows), rows: rows });
    return evalSinglePrompt(prompts[idx++], o).then(function(row) { rows.push(row); return step(); });
  }
  return step();
}

function compareAgentEval(resA, resB) {
  return {
    a: resA.summary,
    b: resB.summary,
    deltaSelection: resB.summary.selectionAccuracy - resA.summary.selectionAccuracy,
    deltaValidity: resB.summary.argumentValidity - resA.summary.argumentValidity
  };
}

function exportAgentEval(res) {
  return JSON.stringify(res, null, 2);
}
