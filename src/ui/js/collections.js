/* ── Collections of saved requests with import/export (#21) ── */
var COLLECTIONS_STORAGE_KEY = 'mcp_tester_collections_v1';
var COLLECTION_SCHEMA_VERSION = 1;

function nextCollItemId() {
  return 'req-' + Date.now() + '-' + Math.floor(Math.random() * 100000);
}

function loadCollections() {
  var list;
  try { list = JSON.parse(localStorage.getItem(COLLECTIONS_STORAGE_KEY) || '[]'); } catch (e) { list = []; }
  state.collections = Array.isArray(list) ? list : [];
  return state.collections;
}

function saveCollections() {
  try { localStorage.setItem(COLLECTIONS_STORAGE_KEY, JSON.stringify(state.collections || [])); } catch (e) {}
}

function ensureCollection(colName) {
  var list = state.collections || loadCollections();
  for (var i = 0; i < list.length; i++) { if (list[i].name === colName) return list[i]; }
  var created = { schemaVersion: COLLECTION_SCHEMA_VERSION, name: colName, requests: [] };
  list.push(created);
  return created;
}

function cloneObj(val, fallback) {
  return JSON.parse(JSON.stringify(val || fallback));
}

function buildCollectionEntry(req) {
  return {
    id: nextCollItemId(),
    name: (req && (req.name || req.method)) || 'Request',
    method: req.method,
    params: cloneObj(req.params, {}),
    headers: cloneObj(req.headers, {}),
    assertions: cloneObj(req.assertions, [])
  };
}

function saveToCollection(colName, req) {
  var entry = buildCollectionEntry(req);
  ensureCollection(colName).requests.push(entry);
  saveCollections();
  return entry;
}

function moveCollectionItem(colIdx, reqIdx, delta) {
  var col = state.collections && state.collections[colIdx];
  if (!col || !col.requests) return false;
  var nextIdx = reqIdx + delta;
  if (reqIdx < 0 || nextIdx < 0 || nextIdx >= col.requests.length) return false;
  var item = col.requests.splice(reqIdx, 1)[0];
  col.requests.splice(nextIdx, 0, item);
  saveCollections();
  return true;
}

function moveCollectionByTarget(el, delta) {
  if (!el || !el.getAttribute) return false;
  var col = parseInt(el.getAttribute('data-col'), 10), req = parseInt(el.getAttribute('data-req'), 10);
  if (isNaN(col) || isNaN(req)) return false;
  return moveCollectionItem(col, req, delta);
}

function exportCollection(colIdx) {
  var col = state.collections && state.collections[colIdx];
  if (!col) return null;
  var out = { schemaVersion: COLLECTION_SCHEMA_VERSION, name: col.name, requests: [] };
  for (var i = 0; i < col.requests.length; i++) {
    var r = col.requests[i];
    out.requests.push({
      name: r.name,
      method: r.method,
      params: redactSecretVarDeep(r.params || {}),
      headers: redactSecretVarDeep(r.headers || {}),
      assertions: JSON.parse(JSON.stringify(r.assertions || []))
    });
  }
  return out;
}

function validateCollectionRequests(reqs) {
  if (!Array.isArray(reqs)) return 'requests must be an array';
  for (var i = 0; i < reqs.length; i++) {
    var r = reqs[i];
    if (!r || typeof r !== 'object') return 'requests[' + i + '] must be an object';
    if (typeof r.name !== 'string' || !r.name) return 'requests[' + i + '].name is required';
    if (typeof r.method !== 'string' || !r.method) return 'requests[' + i + '].method is required';
  }
  return null;
}

function isValidSchemaVer(v) {
  return typeof v === 'number' && v >= 1 && v % 1 === 0;
}

function validateCollectionSchema(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, error: 'root must be a JSON object' };
  if (!isValidSchemaVer(data.schemaVersion)) return { ok: false, error: 'schemaVersion must be an integer >= 1' };
  if (typeof data.name !== 'string' || !data.name) return { ok: false, error: 'name must be a non-empty string' };
  var reqErr = validateCollectionRequests(data.requests);
  if (reqErr) return { ok: false, error: reqErr };
  return { ok: true, warnNewer: data.schemaVersion > COLLECTION_SCHEMA_VERSION, schemaVersion: data.schemaVersion };
}

function parseCollectionJson(jsonText) {
  if (typeof jsonText !== 'string') return { ok: true, data: jsonText };
  try { return { ok: true, data: JSON.parse(jsonText) }; } catch (e) { return { ok: false, error: 'Invalid JSON: ' + e.message }; }
}

function importCollection(jsonText, confirmNewer) {
  var parsed = parseCollectionJson(jsonText);
  if (!parsed.ok) return parsed;
  var data = parsed.data, check = validateCollectionSchema(data);
  if (!check.ok) return { ok: false, error: check.error };
  if (check.warnNewer && !confirmNewer) {
    return { ok: false, needsConfirm: true, warning: 'Collection uses newer schemaVersion ' + check.schemaVersion + ' (supported: ' + COLLECTION_SCHEMA_VERSION + '). Continue?' };
  }
  var col = { schemaVersion: COLLECTION_SCHEMA_VERSION, name: data.name, requests: [] };
  for (var i = 0; i < data.requests.length; i++) col.requests.push(buildCollectionEntry(data.requests[i]));
  state.collections = state.collections || loadCollections();
  state.collections.push(col);
  saveCollections();
  return { ok: true, collection: col };
}
