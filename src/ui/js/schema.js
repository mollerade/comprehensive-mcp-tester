/* ── Suggested requests ──
   Build a sample value from a JSON schema node, the way MCP Inspector
   suggests a starting request the user can edit. */
var STRING_FORMATS = {
  'date-time': function() { return new Date().toISOString(); },
  date: function() { return new Date().toISOString().slice(0, 10); },
  email: function() { return 'user@example.com'; },
  uri: function() { return 'https://example.com'; },
  url: function() { return 'https://example.com'; }
};

function hintValue(s) {
  if (s.default !== undefined) return { found: true, value: s.default };
  if (s.examples && s.examples.length) return { found: true, value: s.examples[0] };
  if (s.enum && s.enum.length) return { found: true, value: s.enum[0] };
  if (s.const !== undefined) return { found: true, value: s.const };
  return { found: false, value: null };
}

function resolveSchemaRef(ref, root) {
  if (typeof ref !== 'string' || ref.indexOf('#/') !== 0 || !root) return null;
  var parts = ref.slice(2).split('/'), node = root;
  for (var i = 0; i < parts.length; i++) {
    var seg = parts[i].replace(/~1/g, '/').replace(/~0/g, '~');
    if (!node || typeof node !== 'object' || !Object.prototype.hasOwnProperty.call(node, seg)) return null;
    node = node[seg];
  }
  return node;
}

function suggestNumber(s, isInt) {
  if (s.minimum !== undefined) return s.minimum;
  if (s.exclusiveMinimum !== undefined) return isInt ? Math.floor(s.exclusiveMinimum) + 1 : s.exclusiveMinimum + 1;
  return 1;
}

function suggestString(s) {
  if (s.format && STRING_FORMATS[s.format]) return STRING_FORMATS[s.format]();
  return s.pattern ? '' : 'text';
}

function suggestObject(s, depth, root) {
  var out = {}, props = s.properties || {};
  var req = s.required || [];
  var keys = req.length ? req : Object.keys(props);
  for (var i = 0; i < keys.length; i++) {
    if (props[keys[i]]) out[keys[i]] = suggestValue(props[keys[i]], depth + 1, root);
  }
  return out;
}

var SUGGEST_BY_TYPE = {
  string: function(s) { return suggestString(s); },
  number: function(s) { return suggestNumber(s, false); },
  integer: function(s) { return suggestNumber(s, true); },
  boolean: function() { return false; },
  array: function(s, depth, root) {
    var iv = suggestValue(s.items, depth + 1, root);
    return iv === null ? [] : [iv];
  },
  object: function(s, depth, root) { return suggestObject(s, depth, root); }
};

function firstNonNullBranch(branches, depth, root) {
  for (var i = 0; i < branches.length; i++) {
    var br = branches[i];
    if (br && br.type === 'null') continue;
    var v = suggestValue(br, depth + 1, root);
    if (v !== null) return v;
  }
  return null;
}

function suggestAllOf(branches, depth, root) {
  var merged = {};
  for (var i = 0; i < branches.length; i++) {
    var v = suggestValue(branches[i], depth + 1, root);
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      for (var k in v) {
        if (Object.prototype.hasOwnProperty.call(v, k)) merged[k] = v[k];
      }
    } else if (v !== null) {
      return v;
    }
  }
  return Object.keys(merged).length ? merged : null;
}

function suggestComposite(s, depth, root) {
  if (s.$ref) return suggestValue(resolveSchemaRef(s.$ref, root), depth + 1, root);
  if (Array.isArray(s.anyOf) && s.anyOf.length) return firstNonNullBranch(s.anyOf, depth, root);
  if (Array.isArray(s.oneOf) && s.oneOf.length) return firstNonNullBranch(s.oneOf, depth, root);
  if (Array.isArray(s.allOf) && s.allOf.length) return suggestAllOf(s.allOf, depth, root);
  return undefined;
}

function suggestByType(s, depth, root) {
  var t = Array.isArray(s.type) ? s.type[0] : s.type;
  if (!t && s.properties) t = 'object';
  var fn = t ? SUGGEST_BY_TYPE[t] : null;
  return fn ? fn(s, depth, root) : null;
}

function suggestValue(s, depth, root) {
  depth = depth || 0;
  if (!s || depth > 4) return null;
  var hint = hintValue(s);
  if (hint.found) return hint.value;
  var resolvedRoot = root || s;
  var comp = suggestComposite(s, depth, resolvedRoot);
  return comp !== undefined ? comp : suggestByType(s, depth, resolvedRoot);
}

/* Suggested arguments for a tool: all required params, plus optionals that
   declare a default / enum / example (so placeholder junk is never sent). */
function suggestArgs(schema) {
  var out = {}, props = (schema && schema.properties) || {};
  var req = (schema && schema.required) || [];
  var keys = Object.keys(props);
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i], p = props[k];
    var isReq = req.indexOf(k) !== -1;
    var hasHint = hintValue(p).found;
    if (isReq || hasHint) out[k] = suggestValue(p, 0, schema);
  }
  return out;
}

function checkOutputType(val, type) {
  if (!type) return true;
  if (type === 'array') return Array.isArray(val);
  if (type === 'integer') return typeof val === 'number' && val % 1 === 0;
  if (type === 'null') return val === null;
  if (type === 'object') return !!val && typeof val === 'object' && !Array.isArray(val);
  return typeof val === type;
}

function checkOutputProperties(val, schema, path) {
  var errs = [];
  var req = schema.required || [];
  for (var i = 0; i < req.length; i++) {
    if (!Object.prototype.hasOwnProperty.call(val, req[i])) errs.push((path ? path + '.' : '') + req[i] + ': missing required property');
  }
  var props = schema.properties || {};
  for (var k in props) {
    if (!Object.prototype.hasOwnProperty.call(props, k) || !Object.prototype.hasOwnProperty.call(val, k)) continue;
    errs = errs.concat(checkOutputSchema(val[k], props[k], (path ? path + '.' : '') + k));
  }
  return errs;
}

function checkOutputSchema(val, schema, path) {
  if (!schema || typeof schema !== 'object') return [];
  var at = path || 'structuredContent';
  if (schema.type && !checkOutputType(val, schema.type)) return [at + ': expected ' + schema.type];
  if (!val || typeof val !== 'object' || Array.isArray(val)) return [];
  return checkOutputProperties(val, schema, path);
}

/* ── Drafts: per-item editing state that survives re-renders ── */
function getDraft(key) {
  if (!state.drafts[key]) state.drafts[key] = { mode: 'form', formVals: null, jsonText: null, jsonDirty: false, lastReq: null, lastRes: undefined, lastMeta: null };
  return state.drafts[key];
}

