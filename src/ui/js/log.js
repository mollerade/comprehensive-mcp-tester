/* ── Log ── */
var LOG_FULL_KEEP = 50;
var LOG_PREVIEW_CHARS = 65536;

function compactLogBody(entry) {
  if (!entry || entry.body == null) return;
  var s = typeof entry.body === 'string' ? entry.body : JSON.stringify(entry.body, null, 2);
  if (s && s.length > LOG_PREVIEW_CHARS) {
    entry.body = s.slice(0, LOG_PREVIEW_CHARS) + '\n... [truncated, ' + s.length + ' chars total]';
  }
}

function exchangeTiming(res) {
  var d = (res && res.diag) || {};
  return {
    ttfbMs: d.ttfbMs !== undefined ? d.ttfbMs : null,
    totalMs: d.totalMs !== undefined ? d.totalMs : null,
    clientMs: (res && res.clientMs !== undefined) ? res.clientMs : null,
  };
}

function recordExchange(reqCtx, res, parsed) {
  state.exchangeSeq = (state.exchangeSeq || 0) + 1;
  var ex = {
    seq: state.exchangeSeq,
    request: { method: reqCtx.method, url: reqCtx.url, headers: reqCtx.headers || {}, body: reqCtx.body },
    response: { status: res ? res.status : null, headers: (res && res.headers) || {}, messages: (parsed && parsed.messages) || [] },
    timing: exchangeTiming(res),
  };
  state.exchanges.push(ex);
  if (state.exchanges.length > LOG_MAX) state.exchanges.shift();
  return ex;
}

function addLog(dir, method, detail, httpStatus, respHeaders, res) {
  state.logSeq = (state.logSeq || 0) + 1;
  var entry = {
    seq: state.logSeq,
    dir: dir, method: method,
    body: detail.body, reqHeaders: detail.reqHeaders || null, sseEvents: detail.sseEvents || null,
    httpStatus: httpStatus, headers: respHeaders,
    diag: res ? res.diag : null,
    clientMs: res ? res.clientMs : null,
    overheadMs: res ? res.overheadMs : null,
    time: new Date()
  };
  state.log.unshift(entry);
  if (state.log.length > LOG_FULL_KEEP) compactLogBody(state.log[LOG_FULL_KEEP]);
  if (state.log.length > LOG_MAX) state.log.length = LOG_MAX;   // drop the oldest
  updateBadges();
  if (state.activeTab === 'log') insertLogEntry(entry);
}

function clearLog() {
  state.log = [];
  state.replayResults = {}; state.replayEditing = {};
  updateBadges();
  if (state.activeTab === 'log') renderTab();
}

function insertLogEntry(entry) {
  var list = document.getElementById('logList');
  if (!list || !list.insertAdjacentHTML) { renderTab(); return; }
  list.insertAdjacentHTML('afterbegin', renderLogEntry(entry));
  while (list.children.length > LOG_MAX && list.lastElementChild) list.lastElementChild.remove();
}

function findLogBySeq(seq) {
  for (var i = 0; i < state.log.length; i++) {
    if (state.log[i].seq === seq) return state.log[i];
  }
  return null;
}

function toggleLogEntry(seq, hdrEl) {
  var bodyEl = hdrEl && hdrEl.nextElementSibling;
  if (!bodyEl) return;
  bodyEl.hidden = !bodyEl.hidden;
  if (!bodyEl.hidden && !bodyEl.getAttribute('data-loaded')) {
    bodyEl.setAttribute('data-loaded', '1');
    var e = findLogBySeq(seq);
    if (e) bodyEl.insertAdjacentHTML('beforeend', renderLogDetails(e));
  }
}

function renderLogStatus(e) {
  if (e.httpStatus) return '<span class="http-status ' + statusClass(e.httpStatus) + '">' + e.httpStatus + '</span>';
  if (e.dir !== 'req') return '<span class="http-status snet">NET</span>';
  return '';
}

function renderLogHints(e) {
  var fail = e.dir === 'err' || (e.httpStatus && e.httpStatus >= 400) || (e.diag && e.diag.ok === false);
  if (!fail) return '';
  var hints = hintsFor(e, hintContext());
  return hints.length ? renderHintItems(hints) : '';
}

function renderLogEntry(e) {
  var label = e.dir === 'req' ? 'REQ' : e.dir === 'err' ? 'ERR' : e.dir === 'sse' ? 'SSE' : 'RES';
  var ts = fmtClock(e.time.getTime());
  var html = '<div class="log-entry" data-seq="' + e.seq + '"><div class="log-entry-header" data-action="toggleLogEntry" data-idx="' + e.seq + '">';
  html += '<span class="log-pill ' + e.dir + '">' + label + '</span>' + renderLogStatus(e);
  html += '<span class="log-method">' + esc(e.method) + '</span>';
  if (e.sseEvents) html += '<span style="font-size:10px;color:var(--info)">' + e.sseEvents + ' events</span>';
  if (e.diag && e.diag.totalMs != null) {
    html += '<span class="log-timing' + (e.diag.totalMs > diag.slowMs ? ' slow' : '') + '">' + fmtMs(e.diag.totalMs) + '</span>';
  }
  html += '<span class="log-time">' + ts + '</span></div>';
  html += '<div class="log-body" hidden>' + (e.diag ? renderLogTiming(e) : '') + '</div>' + renderLogHints(e) + '</div>';
  return html;
}

function renderLogDetails(e) {
  var html = '';
  if (e.reqHeaders) {
    html += '<div class="log-body-section"><div class="log-body-label">Request Headers</div>';
    html += '<div class="log-body-content" style="color:var(--ink-muted)">' + esc(JSON.stringify(e.reqHeaders, null, 2)) + '</div></div>';
  }
  if (e.headers) {
    html += '<div class="log-body-section"><div class="log-body-label">Response Headers</div>';
    html += '<div class="log-body-content" style="color:var(--ink-muted)">' + esc(JSON.stringify(e.headers, null, 2)) + '</div></div>';
  }
  var bodyStr = typeof e.body === 'string' ? e.body : JSON.stringify(e.body, null, 2);
  html += '<div class="log-body-section"><div class="log-body-label">Body</div>';
  html += '<div class="log-body-content">' + esc(bodyStr) + '</div></div>';
  return html + renderReplayActions(e);
}

function renderLog() {
  if (!state.log.length) return '<div class="empty-state">No requests yet \u2014 connect to a server to see traffic</div>';
  var parts = ['<div id="logList">'];
  for (var i = 0; i < state.log.length; i++) parts.push(renderLogEntry(state.log[i]));
  parts.push('</div>');
  return parts.join('');
}

function renderLogTiming(e) {
  var d = e.diag;
  var size = d.bodyBytes == null ? null : fmtBytes(d.bodyBytes) + (d.truncated ? ' (truncated at the proxy\'s cap)' : '');
  var rows = [
    ['time to first byte', timingOrNull(d.ttfbMs)],
    ['body transfer', timingOrNull(d.bodyMs)],
    ['origin total', timingOrNull(d.totalMs)],
    ['browser round trip', timingOrNull(e.clientMs)],
    ['proxy overhead', timingOrNull(e.overheadMs)],
    ['body size', size],
    ['attempts', d.attempts || null],
    ['retries', d.retriesSkipped || null],
    ['worker colo', d.colo || null],
    ['error type', d.errorType || null]
  ];
  var html = '<div class="log-body-section"><div class="log-body-label">Timing</div><div class="log-body-content" style="color:var(--ink-muted)">';
  for (var i = 0; i < rows.length; i++) {
    if (rows[i][1] != null) html += (rows[i][0] + ':' + '                    ').slice(0, 20) + rows[i][1] + '\n';
  }
  return html + '</div></div>';
}

function timingOrNull(v) {
  return v == null ? null : fmtMs(v);
}
