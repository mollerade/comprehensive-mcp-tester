/**
 * Structured proxy access log formatter — platform-free.
 * Emits one JSON line per /proxy call with timing and outcome metadata only;
 * request/response headers and bodies are never logged.
 */
function targetOriginOf(rawUrl) {
  try { return new URL(rawUrl).origin; }
  catch { return null; }
}

function parsedBodyOf(body) {
  if (typeof body !== 'string') return null;
  try { return JSON.parse(body); }
  catch { return null; }
}

function bodyMethodOf(body) {
  var parsed = parsedBodyOf(body);
  return parsed && typeof parsed.method === 'string' ? parsed.method : null;
}

function traceIdOf(body) {
  var parsed = parsedBodyOf(body);
  var tp = parsed && parsed.params && parsed.params._meta && parsed.params._meta.traceparent;
  if (typeof tp !== 'string') return null;
  var m = /^00-([0-9a-f]{32})-[0-9a-f]{16}-[0-9a-f]{2}$/.exec(tp);
  return m ? m[1] : null;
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
  if (!payload) return { targetOrigin: null, method: null, traceId: null };
  return {
    targetOrigin: payload.url ? targetOriginOf(payload.url) : null,
    method: bodyMethodOf(payload.body) || payload.method || 'POST',
    traceId: traceIdOf(payload.body),
  };
}

export function buildProxyLogEntry(payload, result, reqId) {
  var diag = (result && result.json && result.json.diag) || {};
  var tm = targetAndMethod(payload);
  return {
    ts: new Date().toISOString(),
    reqId: reqId || null,
    traceId: tm.traceId,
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
