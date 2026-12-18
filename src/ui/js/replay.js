/* ── Request replay, edit, and diff (#17) ──
   Replay resends a logged request with a new id and the current credentials, then
   compares what came back with what the original got: HTTP status, time and the
   response itself. Edit & replay does the same with a body you change first. */

function isAuthLogEntry(entry) {
  if (!entry) return false;
  if (entry.dir === 'oauth') return true;
  var m = String(entry.method || '').toLowerCase();
  return m.indexOf('token request') !== -1 || m.indexOf('authorization request') !== -1;
}

function replayBodyFrom(entry) {
  var body = entry && entry.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch(e) { return null; }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  var copy = JSON.parse(JSON.stringify(body));
  if (copy.id !== undefined) copy.id = ++state.rpcId;
  return copy;
}

function entryTotalMs(entry) {
  return entry && entry.diag && entry.diag.totalMs != null ? entry.diag.totalMs : null;
}

function durationDelta(origMs, nextMs) {
  return (origMs != null && nextMs != null) ? Math.round(nextMs - origMs) : null;
}

/* The exchange that carried a logged request, matched by its JSON-RPC id */
function exchangeForEntry(entry) {
  var b = entry && entry.body;
  var id = b && typeof b === 'object' ? b.id : undefined;
  if (id === undefined || !state.exchanges) return null;
  for (var i = state.exchanges.length - 1; i >= 0; i--) {
    var rb = state.exchanges[i].request.body;
    if (rb && rb.id === id) return state.exchanges[i];
  }
  return null;
}

function messageForId(messages, id) {
  for (var i = 0; i < messages.length; i++) {
    if (messages[i] && messages[i].id === id) return messages[i];
  }
  return messages.length ? messages[0] : null;
}

/* What the original request got back: from its recorded exchange, else the entry itself */
function replayBaseline(entry) {
  var ex = exchangeForEntry(entry);
  if (!ex) return entry;
  return { httpStatus: ex.response.status, diag: { totalMs: ex.timing.totalMs }, body: messageForId(ex.response.messages, entry.body.id) };
}

/* A replay gets a new id, so the id is not a difference */
function withoutRpcId(msg) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg) || msg.id === undefined) return msg;
  var out = {};
  for (var k in msg) {
    if (Object.prototype.hasOwnProperty.call(msg, k) && k !== 'id') out[k] = msg[k];
  }
  return out;
}

function replayDiff(orig, next) {
  var before = withoutRpcId(orig ? orig.body : null);
  var after = withoutRpcId(next ? next.data : null);
  var origStatus = (orig && orig.httpStatus) || null;
  var nextStatus = (next && next.status) || null;
  return {
    statusChanged: origStatus !== nextStatus,
    origStatus: origStatus,
    nextStatus: nextStatus,
    durationDeltaMs: durationDelta(entryTotalMs(orig), entryTotalMs(next)),
    bodyChanged: JSON.stringify(before) !== JSON.stringify(after),
    before: before,
    after: after
  };
}

function replayLogEntry(seq, editedBody) {
  var orig = findLogBySeq(seq);
  if (!orig || isAuthLogEntry(orig)) return Promise.resolve({ blocked: true });
  var body = editedBody || replayBodyFrom(orig);
  if (!body) return Promise.resolve({ error: 'Not a JSON-RPC request' });
  var baseline = replayBaseline(orig);
  var sessionBefore = state.sessionId;
  var label = (orig.method || 'request') + ' (' + (editedBody ? 'edited replay' : 'replay') + ' of #' + orig.seq + ')';
  state.replayResults[seq] = { pending: true };
  updateReplayPanel(seq);
  return sendBody(body, 'replay', undefined, label).then(function(res) {
    var out = {
      replayOf: orig.seq, edited: !!editedBody, diff: replayDiff(baseline, res), res: res,
      newSession: !!(sessionBefore && state.sessionId && state.sessionId !== sessionBefore)
    };
    state.replayResults[seq] = out;
    updateReplayPanel(seq);
    return out;
  });
}

/* ── Edit & replay ── */
function editReplay(seq) {
  var body = replayBodyFrom(findLogBySeq(seq));
  if (!body) return;
  state.replayEditing[seq] = { text: JSON.stringify(body, null, 2), error: null };
  renderReplayPanel(seq);
}

function cancelEditReplay(seq) {
  delete state.replayEditing[seq];
  updateReplayPanel(seq);
}

function parseEditedReplay(text) {
  var body;
  try { body = JSON.parse(text); } catch(e) { return { error: 'Not valid JSON: ' + e.message }; }
  if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.method !== 'string') {
    return { error: 'The body must be a JSON-RPC object with a method' };
  }
  if (body.id !== undefined) body.id = ++state.rpcId;
  return { body: body };
}

function sendEditedReplay(seq) {
  var ed = state.replayEditing[seq];
  var el = document.getElementById('replayEditor-' + seq);
  if (!ed) return Promise.resolve(null);
  if (el) ed.text = el.value;
  var parsed = parseEditedReplay(ed.text);
  if (parsed.error) { ed.error = parsed.error; updateReplayPanel(seq); return Promise.resolve(null); }
  delete state.replayEditing[seq];
  return replayLogEntry(seq, parsed.body);
}

/* ── Rendering, inside the opened Log entry ── */
function renderReplayActions(entry) {
  if (!entry || (entry.dir !== 'req' && !isAuthLogEntry(entry))) return '';
  if (isAuthLogEntry(entry)) {
    return '<div class="log-actions"><button class="btn btn-ghost btn-sm" disabled title="OAuth token and authorization requests cannot be replayed for safety">Replay</button></div>';
  }
  return '<div class="replay-panel" id="replayPanel-' + entry.seq + '">' + renderReplayPanelInner(entry.seq) + '</div>';
}

function renderReplayPanelInner(seq) {
  var armed = !!state.includeSecretsOnce;
  var h = '<div class="log-actions">' +
    '<button class="btn btn-ghost btn-sm" data-action="replayLogEntry" data-idx="' + seq + '">Replay</button>' +
    '<button class="btn btn-ghost btn-sm" data-action="editReplay" data-idx="' + seq + '">Edit &amp; replay</button>' +
    '<button class="btn btn-ghost btn-sm" data-action="copyLogCurl" data-idx="' + seq + '">Copy cURL</button>' +
    '<button class="btn btn-ghost btn-sm" data-action="copyLogPowerShell" data-idx="' + seq + '">Copy PowerShell</button>' +
    '<button class="btn btn-ghost btn-sm' + (armed ? ' armed' : '') + '" data-action="toggleSecretsOnce" data-idx="' + seq + '" aria-pressed="' + armed + '">' +
      (armed ? 'Secrets on for the next copy' : 'Include secrets in the next copy') + '</button>' +
    '</div>';
  if (armed) h += '<div class="auth-note warn">The next Copy puts your live credentials in the clipboard in plain text. It switches off again after that one copy.</div>';
  return h + renderReplayEditor(seq) + renderReplayResult(state.replayResults[seq]);
}

function renderReplayEditor(seq) {
  var ed = state.replayEditing[seq];
  if (!ed) return '';
  return '<div class="replay-edit"><div class="log-body-label">Edit the request, then send it</div>' +
    '<textarea class="replay-editor" id="replayEditor-' + seq + '" rows="10" spellcheck="false">' + esc(ed.text) + '</textarea>' +
    (ed.error ? '<div class="auth-note warn">' + esc(ed.error) + '</div>' : '') +
    '<div class="log-actions"><button class="btn btn-primary btn-sm" data-action="sendEditedReplay" data-idx="' + seq + '">Send</button>' +
    '<button class="btn btn-ghost btn-sm" data-action="cancelEditReplay" data-idx="' + seq + '">Cancel</button></div></div>';
}

function replaySummaryParts(r) {
  var d = r.diff, parts = [];
  parts.push(d.statusChanged ? 'HTTP ' + (d.origStatus || '?') + ' \u2192 ' + (d.nextStatus || '?') : 'same HTTP status (' + (d.nextStatus || '?') + ')');
  if (d.durationDeltaMs) parts.push(Math.abs(d.durationDeltaMs) + ' ms ' + (d.durationDeltaMs > 0 ? 'slower' : 'faster'));
  else if (d.durationDeltaMs === 0) parts.push('same time');
  parts.push(d.bodyChanged ? 'response changed' : 'same response');
  if (r.newSession) parts.push('on a new session, as the old one had expired');
  return parts;
}

function renderReplayResult(r) {
  if (!r) return '';
  if (r.pending) return '<div class="replay-result">Replaying\u2026</div>';
  var cls = r.diff.statusChanged || r.diff.bodyChanged ? ' changed' : '';
  var h = '<div class="replay-result' + cls + '" data-replay-of="' + r.replayOf + '"><b>' + (r.edited ? 'Edited replay' : 'Replay') + ':</b> ' +
          esc(replaySummaryParts(r).join(' \u00b7 ')) + '</div>';
  if (r.diff.bodyChanged) h += renderReplayCompare(r.diff);
  return h;
}

/* Before and after, with the lines that only one side has marked */
function renderReplayCompare(d) {
  var before = JSON.stringify(d.before, null, 2) || 'null';
  var after = JSON.stringify(d.after, null, 2) || 'null';
  return '<details class="replay-compare" open><summary>Compare responses</summary><div class="replay-cols">' +
    '<div><div class="log-body-label">Original</div><pre class="log-body-content">' + markUniqueLines(before, after, 'del') + '</pre></div>' +
    '<div><div class="log-body-label">Replay</div><pre class="log-body-content">' + markUniqueLines(after, before, 'ins') + '</pre></div>' +
    '</div></details>';
}

function markUniqueLines(text, other, cls) {
  var seen = {}, otherLines = other.split('\n'), lines = text.split('\n'), out = [];
  for (var i = 0; i < otherLines.length; i++) seen[otherLines[i]] = true;
  for (var j = 0; j < lines.length; j++) {
    out.push(seen[lines[j]] ? esc(lines[j]) : '<span class="replay-' + cls + '">' + esc(lines[j]) + '</span>');
  }
  return out.join('\n');
}

/* Re-renders one entry's panel, keeping what was typed in its editor */
function updateReplayPanel(seq) {
  var ed = state.replayEditing[seq];
  var area = document.getElementById('replayEditor-' + seq);
  if (ed && area) ed.text = area.value;
  renderReplayPanel(seq);
}

function renderReplayPanel(seq) {
  var el = document.getElementById('replayPanel-' + seq);
  if (!el) return;
  el.innerHTML = renderReplayPanelInner(seq);
  // The Log body scrolls at a fixed height; an editor or a comparison needs the room
  var body = el.closest ? el.closest('.log-body') : null;
  var r = state.replayResults[seq];
  if (body) body.classList.toggle('log-body-tall', !!(state.replayEditing[seq] || (r && r.diff && r.diff.bodyChanged)));
}

/* The secrets switch is shared, so every open panel shows its state */
function updateAllReplayPanels() {
  var panels = document.querySelectorAll ? document.querySelectorAll('.replay-panel') : [];
  for (var i = 0; i < panels.length; i++) updateReplayPanel(parseInt(panels[i].id.replace('replayPanel-', ''), 10));
}
