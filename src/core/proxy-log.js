/**
 * Structured proxy access log formatter — platform-free.
 * Emits one JSON line per /proxy call with timing and outcome metadata only;
 * request/response headers and bodies are never logged.
 */
function targetOriginOf(rawUrl) {
  try { return new URL(rawUrl).origin; }
  catch { return null; }
}

function bodyMethodOf(body) {
  if (typeof body !== 'string') return null;
  try {
    var parsed = JSON.parse(body);
    return parsed && typeof parsed.method === 'string' ? parsed.method : null;
  } catch {
    return null;
  }
}

function orNull(v) {
  return v === undefined ? null : v;
}

function logStatusOf(result) {
  var envStatus = result && result.json && result.json.status;
  if (typeof envStatus === 'number') return envStatus;
  return result ? orNull(result.status) : null;
}

function targetAndMethod(payload) {
  if (!payload) return { targetOrigin: null, method: null };
  return {
    targetOrigin: payload.url ? targetOriginOf(payload.url) : null,
    method: bodyMethodOf(payload.body) || payload.method || 'POST',
  };
}

export function buildProxyLogEntry(payload, result, reqId) {
  var diag = (result && result.json && result.json.diag) || {};
  var tm = targetAndMethod(payload);
  return {
    ts: new Date().toISOString(),
    reqId: reqId || null,
    targetOrigin: tm.targetOrigin,
    method: tm.method,
    status: logStatusOf(result),
    errorType: diag.errorType || null,
    ttfbMs: orNull(diag.ttfbMs),
    totalMs: orNull(diag.totalMs),
    attempts: orNull(diag.attempts),
    colo: diag.colo || null,
  };
}

export function logProxyCall(payload, result, reqId, logFn) {
  var entry = buildProxyLogEntry(payload, result, reqId);
  (logFn || console.log)(JSON.stringify(entry));
  return entry;
}
