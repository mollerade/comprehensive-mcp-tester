/* ── Copy request as cURL or PowerShell, redacted by default (#18) ── */

function shQuote(s) {
  return "'" + String(s == null ? '' : s).replace(/'/g, "'\\''") + "'";
}

function redactedAuthValue(rawHeader, includeSecrets, envName) {
  if (includeSecrets) return rawHeader;
  return String(rawHeader || '').indexOf('Bearer ') === 0 ? 'Bearer ' + envName : envName;
}

function applySnippetHeader(out, k, val, includeSecrets, envToken, envKey) {
  var lower = k.toLowerCase();
  if (lower === 'authorization') out[k] = redactedAuthValue(val, includeSecrets, envToken);
  else if (lower === 'x-api-key' || lower === 'api-key') out[k] = includeSecrets ? val : envKey;
  else out[k] = val;
}

function buildSnippetHeaders(entry, includeSecrets, shell) {
  var envToken = shell === 'ps' ? '$env:MCP_TOKEN' : '$MCP_TOKEN';
  var envKey = shell === 'ps' ? '$env:MCP_API_KEY' : '$MCP_API_KEY';
  var out = {
    'Accept': 'application/json, text/event-stream',
    'Content-Type': 'application/json'
  };
  if (state.protocolVersion) out['MCP-Protocol-Version'] = state.protocolVersion;
  if (state.sessionId) out['Mcp-Session-Id'] = state.sessionId;
  var src = (entry && entry.reqHeaders) || {};
  for (var k in src) {
    if (Object.prototype.hasOwnProperty.call(src, k)) {
      applySnippetHeader(out, k, src[k], includeSecrets, envToken, envKey);
    }
  }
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

function copyLogCurl(seq) {
  var e = findLogBySeq(seq);
  if (!e) return '';
  var include = !!state.includeSecretsOnce;
  state.includeSecretsOnce = false;
  var cmd = toCurl(e, { includeSecrets: include });
  copyText(cmd);
  return cmd;
}

function copyLogPowerShell(seq) {
  var e = findLogBySeq(seq);
  if (!e) return '';
  var include = !!state.includeSecretsOnce;
  state.includeSecretsOnce = false;
  var cmd = toPowerShell(e, { includeSecrets: include });
  copyText(cmd);
  return cmd;
}
