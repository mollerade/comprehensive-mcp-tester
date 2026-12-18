/* ── Variables & environments with in-memory secrets (#20) ── */
var VARS_STORAGE_KEY = 'mcp_tester_vars_v1';

function loadVarsStore() {
  var saved;
  try { saved = JSON.parse(localStorage.getItem(VARS_STORAGE_KEY) || 'null'); } catch (e) { saved = null; }
  if (!saved || !Array.isArray(saved.environments) || !saved.environments.length) {
    saved = { activeEnv: 'default', environments: [{ name: 'default', vars: [] }] };
  }
  state.vars = {
    activeEnv: saved.activeEnv || saved.environments[0].name,
    environments: saved.environments,
    secrets: {}
  };
  return state.vars;
}

function saveVarsStore() {
  var envs = (state.vars && state.vars.environments) || [];
  var clean = [];
  for (var i = 0; i < envs.length; i++) {
    var list = [], src = envs[i].vars || [];
    for (var j = 0; j < src.length; j++) {
      list.push({ key: src[j].key, value: src[j].secret ? '' : (src[j].value || ''), secret: !!src[j].secret });
    }
    clean.push({ name: envs[i].name, vars: list });
  }
  try { localStorage.setItem(VARS_STORAGE_KEY, JSON.stringify({ activeEnv: state.vars.activeEnv, environments: clean })); } catch (e) {}
}

function activeEnvObj() {
  var envs = (state.vars && state.vars.environments) || [];
  for (var i = 0; i < envs.length; i++) {
    if (envs[i].name === state.vars.activeEnv) return envs[i];
  }
  return envs[0] || { name: 'default', vars: [] };
}

function ensureEnv(envName) {
  var envs = state.vars.environments;
  for (var i = 0; i < envs.length; i++) { if (envs[i].name === envName) return envs[i]; }
  var created = { name: envName, vars: [] };
  envs.push(created);
  return created;
}

function ensureVarRow(env, key, isSecret) {
  for (var j = 0; j < env.vars.length; j++) { if (env.vars[j].key === key) return env.vars[j]; }
  var row = { key: key, value: '', secret: !!isSecret };
  env.vars.push(row);
  return row;
}

function setVariable(envName, key, value, isSecret) {
  var env = ensureEnv(envName), row = ensureVarRow(env, key, isSecret);
  row.secret = !!isSecret;
  var text = String(value == null ? '' : value);
  if (row.secret) {
    state.vars.secrets[envName] = state.vars.secrets[envName] || {};
    state.vars.secrets[envName][key] = text;
    row.value = '';
  } else {
    row.value = text;
  }
  saveVarsStore();
}

function getVarValue(key) {
  var env = activeEnvObj(), sec = (state.vars && state.vars.secrets && state.vars.secrets[env.name]) || {};
  for (var i = 0; i < env.vars.length; i++) {
    var row = env.vars[i];
    if (row.key !== key) continue;
    return row.secret ? (sec[key] !== undefined ? sec[key] : '') : (row.value || '');
  }
  return undefined;
}

function switchEnvironment(envName) {
  state.vars.activeEnv = envName;
  saveVarsStore();
  updateEnvStatusPill();
  if (state.activeTab === 'collections') renderTab();
}

function updateEnvStatusPill() {
  var el = document.getElementById('envPill');
  if (el) el.textContent = (state.vars && state.vars.activeEnv) || 'default';
}

function makeUuidV4() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return '00000000-0000-4000-8000-000000000000';
}

function resolveBuiltinVar(name) {
  if (name === '$uuid') return makeUuidV4();
  if (name === '$timestamp') return new Date().toISOString();
  return undefined;
}

function resolveVarString(str) {
  var missing = [];
  var out = String(str).replace(/\\(\{\{[^}]*\}\})|\{\{([^}]+)\}\}/g, function(m, escaped, name) {
    if (escaped) return escaped;
    var b = resolveBuiltinVar(name);
    if (b !== undefined) return b;
    var v = getVarValue(name);
    if (v === undefined) { if (missing.indexOf(name) === -1) missing.push(name); return m; }
    return v;
  });
  return { value: out, missing: missing };
}

function collectMissingInValue(val, out) {
  if (typeof val === 'string') {
    var r = resolveVarString(val);
    for (var i = 0; i < r.missing.length; i++) { if (out.indexOf(r.missing[i]) === -1) out.push(r.missing[i]); }
    return;
  }
  if (!val || typeof val !== 'object') return;
  if (Array.isArray(val)) { for (var j = 0; j < val.length; j++) collectMissingInValue(val[j], out); return; }
  for (var k in val) { if (Object.prototype.hasOwnProperty.call(val, k)) collectMissingInValue(val[k], out); }
}

function resolveJsonVars(val) {
  if (typeof val === 'string') return resolveVarString(val).value;
  if (!val || typeof val !== 'object') return val;
  if (Array.isArray(val)) {
    var arr = [];
    for (var i = 0; i < val.length; i++) arr.push(resolveJsonVars(val[i]));
    return arr;
  }
  var obj = {};
  for (var k in val) { if (Object.prototype.hasOwnProperty.call(val, k)) obj[k] = resolveJsonVars(val[k]); }
  return obj;
}

function resolveHeadersVars(hdrs) {
  var out = {}, src = hdrs || {};
  for (var k in src) { if (Object.prototype.hasOwnProperty.call(src, k)) out[k] = resolveVarString(src[k]).value; }
  return out;
}

function activeSecretPairs() {
  var env = activeEnvObj(), sec = (state.vars && state.vars.secrets && state.vars.secrets[env.name]) || {}, pairs = [];
  for (var i = 0; i < env.vars.length; i++) {
    var row = env.vars[i];
    if (row.secret && sec[row.key]) pairs.push({ key: row.key, val: sec[row.key] });
  }
  return pairs;
}

function redactSecretVarString(str) {
  var s = String(str == null ? '' : str), pairs = activeSecretPairs();
  for (var i = 0; i < pairs.length; i++) {
    s = s.split(pairs[i].val).join('{{' + pairs[i].key + '}}');
  }
  return s;
}

function findMissingSendVars(body) {
  var missing = [];
  collectMissingInValue(state.serverUrl, missing);
  collectMissingInValue(state.headers, missing);
  collectMissingInValue(body, missing);
  return missing;
}

function redactSecretVarDeep(val) {
  if (typeof val === 'string') return redactSecretVarString(val);
  if (!val || typeof val !== 'object') return val;
  if (Array.isArray(val)) {
    var arr = [];
    for (var i = 0; i < val.length; i++) arr.push(redactSecretVarDeep(val[i]));
    return arr;
  }
  var obj = {};
  for (var k in val) { if (Object.prototype.hasOwnProperty.call(val, k)) obj[k] = redactSecretVarDeep(val[k]); }
  return obj;
}
