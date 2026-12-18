/* ── Copy request as cURL or PowerShell, redacted by default (#18) ── */

function shQuote(s) {
  return "'" + String(s == null ? '' : s).replace(/'/g, "'\\''") + "'";
}

function redactedAuthValue(rawHeader, includeSecrets, envName) {
  if (includeSecrets) return rawHeader;
  return String(rawHeader || '').indexOf('Bearer ') === 0 ? 'Bearer ' + envName : envName;
}

/* The value the tester would send now for a header, from Auth and the Headers dialog */
function liveHeaderValue(name) {
  var live = copyHeaders(copyHeaders({}, state.headers), authHeaders());
  var n = String(name).toLowerCase();
  for (var k in live) {
    if (Object.prototype.hasOwnProperty.call(live, k) && k.toLowerCase() === n) return live[k];
  }
  return null;
}

/* With secrets: the live credential, or the logged value if it was never hidden; else null */
function revealedHeaderValue(k, val) {
  var live = liveHeaderValue(k);
  if (live !== null) return live;
  return isRedactedHeaderValue(val) ? null : val;
}

function applySnippetHeader(out, k, val, o) {
  if (!isSecretHeader(k)) {
    setSnippetHeader(out, k, o.includeSecrets ? val : redactSecretVarString(val));
    return;
  }
  var shown = o.includeSecrets ? revealedHeaderValue(k, val) : null;
  if (shown !== null) setSnippetHeader(out, k, shown);
  else setSnippetHeader(out, k, k.toLowerCase() === 'authorization' ? redactedAuthValue(val, false, o.envToken) : o.envKey);
}

/* Header names are case-insensitive: a second spelling would send the header twice */
function setSnippetHeader(out, name, value) {
  var n = name.toLowerCase();
  for (var k in out) {
    if (Object.prototype.hasOwnProperty.call(out, k) && k.toLowerCase() === n) delete out[k];
  }
  out[name] = value;
}

function buildSnippetHeaders(entry, includeSecrets, shell) {
  var o = {
    includeSecrets: includeSecrets,
    envToken: shell === 'ps' ? '$env:MCP_TOKEN' : '$MCP_TOKEN',
    envKey: shell === 'ps' ? '$env:MCP_API_KEY' : '$MCP_API_KEY'
  };
  var out = {
    'Accept': 'application/json, text/event-stream',
    'Content-Type': 'application/json'
  };
  var src = (entry && entry.reqHeaders) || {};
  for (var k in src) {
    if (Object.prototype.hasOwnProperty.call(src, k)) {
      applySnippetHeader(out, k, src[k], o);
    }
  }
  // The live protocol version and session, not the logged ones: an old session is gone
  if (state.protocolVersion) setSnippetHeader(out, 'MCP-Protocol-Version', state.protocolVersion);
  if (state.sessionId) setSnippetHeader(out, 'Mcp-Session-Id', state.sessionId);
  return out;
}

function snippetBodyText(entry) {
  if (!entry || entry.body == null) return '{}';
  return typeof entry.body === 'string' ? entry.body : JSON.stringify(entry.body);
}

function toCurl(entry, opts) {
  var o = opts || {};
  var url = o.url || state.serverUrl || 'http://127.0.0.1:8788/mcp';
  var headers = buildSnippetHeaders(entry, !!o.includeSecrets, 'sh');
  var parts = ['curl -sS -X POST ' + shQuote(url)];
  for (var k in headers) {
    if (Object.prototype.hasOwnProperty.call(headers, k)) parts.push('-H ' + shQuote(k + ': ' + headers[k]));
  }
  parts.push('--data-raw ' + shQuote(snippetBodyText(entry)));
  return parts.join(' \\\n  ');
}

function toPowerShell(entry, opts) {
  var o = opts || {};
  var url = o.url || state.serverUrl || 'http://127.0.0.1:8788/mcp';
  var headers = buildSnippetHeaders(entry, !!o.includeSecrets, 'ps');
  var hLines = [];
  for (var k in headers) {
    if (Object.prototype.hasOwnProperty.call(headers, k)) {
      var val = String(headers[k]).replace(/"/g, '`"');
      hLines.push('  "' + k + '" = "' + val + '"');
    }
  }
  var body = snippetBodyText(entry);
  return '$headers = @{\n' + hLines.join('\n') + '\n}\n' +
         '$body = @\'\n' + body + '\n\'@\n' +
         'Invoke-RestMethod -Method Post -Uri "' + url + '" -Headers $headers -Body $body';
}

/* Secrets go into one copy only: the switch turns itself off after it */
function copyLogSnippet(seq, build) {
  var e = findLogBySeq(seq);
  if (!e) return '';
  var include = !!state.includeSecretsOnce;
  state.includeSecretsOnce = false;
  var cmd = build(e, { includeSecrets: include });
  copyText(cmd);
  if (include) {
    showToast('Copied with your live credentials: treat it like a password');
    updateAllReplayPanels();
  }
  return cmd;
}

function copyLogCurl(seq) { return copyLogSnippet(seq, toCurl); }

function copyLogPowerShell(seq) { return copyLogSnippet(seq, toPowerShell); }

function toggleSecretsOnce() {
  state.includeSecretsOnce = !state.includeSecretsOnce;
  updateAllReplayPanels();
}
