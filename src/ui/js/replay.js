/* ── Request replay, edit, and diff (#17) ── */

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

function replayDiff(orig, next) {
  var origStatus = (orig && orig.httpStatus) || null;
  var nextStatus = (next && next.status) || null;
  var origBody = JSON.stringify(orig ? orig.body : null);
  var nextBody = JSON.stringify(next ? next.data : null);
  return {
    statusChanged: origStatus !== nextStatus,
    origStatus: origStatus,
    nextStatus: nextStatus,
    durationDeltaMs: durationDelta(entryTotalMs(orig), entryTotalMs(next)),
    bodyChanged: origBody !== nextBody
  };
}

function replayLogEntry(seq) {
  var orig = findLogBySeq(seq);
  if (!orig || isAuthLogEntry(orig)) return Promise.resolve({ blocked: true });
  var body = replayBodyFrom(orig);
  if (!body) return Promise.resolve({ error: 'Not a JSON-RPC request' });
  addLog('req', (orig.method || 'request') + ' (replay of #' + orig.seq + ')', { body: body }, null, null, null);
  return sendBody(body, 'replay').then(function(res) {
    return { replayOf: orig.seq, diff: replayDiff(orig, res), res: res };
  });
}

function renderReplayActions(entry) {
  if (!entry || (entry.dir !== 'req' && !isAuthLogEntry(entry))) return '';
  if (isAuthLogEntry(entry)) {
    return '<div class="log-actions"><button class="btn btn-ghost btn-sm" disabled title="OAuth token and authorization requests cannot be replayed for safety">Replay</button></div>';
  }
  return '<div class="log-actions">' +
    '<button class="btn btn-ghost btn-sm" data-action="replayLogEntry" data-idx="' + entry.seq + '">Replay</button>' +
    '<button class="btn btn-ghost btn-sm" data-action="copyLogCurl" data-idx="' + entry.seq + '">Copy cURL</button>' +
    '<button class="btn btn-ghost btn-sm" data-action="copyLogPowerShell" data-idx="' + entry.seq + '">Copy PowerShell</button>' +
    '</div>';
}
