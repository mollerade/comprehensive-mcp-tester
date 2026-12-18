/* ── Collection runner with assertions & JUnit export (#22) ── */

function readDotPath(obj, dotPath) {
  var parts = String(dotPath || '').split('.'), cur = obj;
  for (var i = 0; i < parts.length; i++) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = cur[parts[i]];
  }
  return cur;
}

var ASSERTION_EVALS = {
  status: function(a, o) { return o.status === a.value ? null : ('expected status ' + a.value + ', got ' + o.status); },
  kind: function(a, o) {
    var kind = (o.data && o.data.error) ? 'error' : 'result';
    return kind === a.value ? null : ('expected ' + a.value + ', got ' + kind);
  },
  duration_lt: function(a, o) {
    return (o.durationMs != null && o.durationMs < a.value) ? null : ('duration ' + o.durationMs + ' ms >= ' + a.value + ' ms');
  },
  path_equals: function(a, o) {
    var actual = readDotPath(o.data, a.path);
    return actual === a.value ? null : ('expected ' + a.value + ', got ' + actual);
  },
  path_contains: function(a, o) {
    var actual = readDotPath(o.data, a.path);
    return String(actual == null ? '' : actual).indexOf(String(a.value)) !== -1 ? null : ('expected ' + a.path + ' to contain ' + a.value);
  }
};

function evalSingleAssertion(a, outcome) {
  var fn = ASSERTION_EVALS[a.type];
  return fn ? fn(a, outcome) : ('unknown assertion type: ' + a.type);
}

function evaluateAssertions(assertions, outcome) {
  var list = assertions || [], failures = [];
  for (var i = 0; i < list.length; i++) {
    var err = evalSingleAssertion(list[i], outcome);
    if (err) failures.push(err);
  }
  return failures;
}

function runnerResultStatus(outcome, failures) {
  if (outcome.cancelled) return 'stopped';
  if (failures.length) return 'failed';
  return outcome.isErr ? 'failed' : 'passed';
}

function runSingleCollectionReq(req, signal) {
  var body = buildBody(req.method, req.params || {});
  var started = Date.now();
  return sendBody(body, 'runner', signal, req.name || req.method).then(function(r) {
    var ms = (r.diag && r.diag.totalMs != null) ? r.diag.totalMs : (r.clientMs != null ? r.clientMs : (Date.now() - started));
    var outcome = { status: r.status, data: r.data, durationMs: ms, isErr: !!r.isErr, cancelled: !!r.cancelled };
    var failures = outcome.cancelled ? ['Cancelled'] : evaluateAssertions(req.assertions, outcome);
    var status = runnerResultStatus(outcome, failures);
    return { name: req.name, method: req.method, status: status, durationMs: ms, failures: failures };
  });
}

function runnerSummaryCounts(results) {
  var passed = 0, failed = 0, notRun = 0;
  for (var i = 0; i < results.length; i++) {
    if (results[i].status === 'passed') passed++;
    else if (results[i].status === 'not run') notRun++;
    else failed++;
  }
  return { total: results.length, passed: passed, failed: failed, notRun: notRun };
}

function markRemainingNotRun(requests, startIdx, results) {
  for (var i = startIdx; i < requests.length; i++) {
    results.push({ name: requests[i].name, method: requests[i].method, status: 'not run', durationMs: 0, failures: [] });
  }
}

function stopCollectionRun() {
  var run = state.runner;
  if (!run || !run.running) return false;
  run.stopped = true;
  if (run.controller) run.controller.abort();
  return true;
}

function runCollection(colIdx, opts) {
  var col = state.collections && state.collections[colIdx];
  if (!col) return Promise.resolve(null);
  var stopOnFail = !!(opts && opts.stopOnFailure);
  var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  var run = { running: true, stopped: false, controller: ctrl, collectionName: col.name, results: [], status: 'running' };
  state.runner = run;
  var idx = 0;
  function step() {
    if (idx >= col.requests.length) {
      run.running = false; run.status = 'done';
      run.summary = runnerSummaryCounts(run.results);
      return Promise.resolve(run);
    }
    var req = col.requests[idx++];
    return runSingleCollectionReq(req, ctrl ? ctrl.signal : undefined).then(function(res) {
      run.results.push(res);
      if (res.status === 'stopped' || run.stopped) {
        markRemainingNotRun(col.requests, idx, run.results);
        run.running = false; run.status = 'stopped';
        run.summary = runnerSummaryCounts(run.results);
        return run;
      }
      if (stopOnFail && res.status === 'failed') {
        markRemainingNotRun(col.requests, idx, run.results);
        run.running = false; run.status = 'done';
        run.summary = runnerSummaryCounts(run.results);
        return run;
      }
      return step();
    });
  }
  return step();
}

function xmlEscape(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function junitTestCase(r) {
  var secs = ((r.durationMs || 0) / 1000).toFixed(3);
  if (r.status === 'passed') return '    <testcase name="' + xmlEscape(r.name) + '" time="' + secs + '"/>';
  var msg = (r.failures && r.failures[0]) || r.status;
  return '    <testcase name="' + xmlEscape(r.name) + '" time="' + secs + '"><failure message="' + xmlEscape(msg) + '"/></testcase>';
}

function exportRunnerJunit(run) {
  var results = (run && run.results) || [], failures = 0, lines = ['<?xml version="1.0" encoding="UTF-8"?>', '<testsuites>'];
  for (var i = 0; i < results.length; i++) { if (results[i].status !== 'passed') failures++; }
  lines.push('  <testsuite name="' + xmlEscape((run && run.collectionName) || 'collection') + '" tests="' + results.length + '" failures="' + failures + '">');
  for (var j = 0; j < results.length; j++) lines.push(junitTestCase(results[j]));
  lines.push('  </testsuite>', '</testsuites>');
  return lines.join('\n');
}

function renderCollectionsTab() {
  var env = activeEnvObj(), cols = state.collections || [];
  var envOpts = '';
  for (var i = 0; i < state.vars.environments.length; i++) {
    var en = state.vars.environments[i].name;
    envOpts += '<option value="' + esc(en) + '"' + (en === env.name ? ' selected' : '') + '>' + esc(en) + '</option>';
  }
  var html = '<div class="collections-panel">';
  html += '<div class="panel-section"><h3>Environment &amp; Variables</h3>';
  html += '<label>Environment <select id="envSelect" data-change="switchEnvironment">' + envOpts + '</select></label>';
  html += '<div class="var-count">' + env.vars.length + ' variable(s)</div></div>';
  html += '<div class="panel-section"><h3>Collections (' + cols.length + ')</h3>';
  for (var c = 0; c < cols.length; c++) {
    html += '<div class="collection-card" data-col-idx="' + c + '"><strong>' + esc(cols[c].name) + '</strong> (' + cols[c].requests.length + ' requests) ';
    html += '<button class="btn btn-ghost btn-sm" data-action="runCollectionIdx" data-idx="' + c + '">Run all</button></div>';
  }
  html += '</div></div>';
  return html;
}
