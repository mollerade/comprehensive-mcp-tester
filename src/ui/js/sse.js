/* ── SSE parsing & JSON-RPC id matching ── */
function parseSseJson(lines) {
  var joined = lines.join('\n');
  try { return JSON.parse(joined); } catch(e) { return { raw: joined }; }
}

function parseSSE(text) {
  var events = [], data = [];
  var lines = String(text || '').split(/\r\n|\r|\n/);
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i];
    if (line === '') {
      if (data.length) { events.push(parseSseJson(data)); data = []; }
      continue;
    }
    if (line.charAt(0) === ':') continue;
    var colon = line.indexOf(':');
    var field = colon < 0 ? line : line.slice(0, colon);
    var value = colon < 0 ? '' : line.slice(colon + 1).replace(/^ /, '');
    if (field === 'data') data.push(value);
  }
  if (data.length) events.push(parseSseJson(data));
  return events;
}

function isRpcResponseForId(msg, requestId) {
  if (!msg || typeof msg !== 'object' || msg.id !== requestId) return false;
  return Object.prototype.hasOwnProperty.call(msg, 'result') || Object.prototype.hasOwnProperty.call(msg, 'error');
}

function pickSSEResponse(messages, requestId) {
  if (!messages.length) return { response: {}, others: [] };
  if (requestId !== undefined && requestId !== null) {
    for (var i = 0; i < messages.length; i++) {
      if (isRpcResponseForId(messages[i], requestId)) {
        return {
          response: messages[i],
          others: messages.slice(0, i).concat(messages.slice(i + 1))
        };
      }
    }
  }
  return { response: messages[messages.length - 1], others: messages.slice(0, -1) };
}
