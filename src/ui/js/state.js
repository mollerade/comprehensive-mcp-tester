var state = {
  sessionId: null, serverUrl: '', headers: {}, transport: 'streamable',
  era: null, protocolVersion: null,
  connected: false, connecting: false, rpcId: 0,
  generation: 0,        // bumped on every connect/disconnect; stale responses are dropped
  tools: [], resources: [], prompts: [], log: [], exchanges: [], exchangeSeq: 0,
  activeTab: 'tools', expandedItem: null,
  servers: [], activeServerId: null, serverInfo: null,
  drafts: {}, filters: { tools: '', resources: '', prompts: '' },
  dismissedHints: {},
  // Log replays, by the seq of the entry replayed: the last result and an open editor's text
  replayResults: {}, replayEditing: {}, includeSecretsOnce: false,
  vars: { activeEnv: 'default', environments: [{ name: 'default', vars: [] }], secrets: {} },
  collections: [], runner: null,
  pendingInputRequest: null, notifications: [], tasks: {}, progress: {}, consoleLast: null, rugPullWarnings: [],
  agent: { autoApprove: {}, stopped: false },
  running: {},         // draft key → { controller, body, btn, label } while a call is in flight
  // Compliance tab: the last report ({ summary, report, markdown, target, at }) and the run in flight
  compliance: { running: false, controller: null, target: null, startedAt: null, result: null, error: null, showQuiet: false }
};

var diag = {
  probes: [], maxProbes: 500,
  monitorTimer: null, intervalMs: 0,
  slowMs: 2000, probeMethod: 'auto',
  running: false, startedAt: null
};

/* Authentication. In memory only, by design: a reload forgets every credential.
   boundTo is the server the credentials were set up for; they are never sent elsewhere. */
var auth = {
  mode: 'none', boundTo: null,
  bearer: '', apiKeyName: 'X-API-Key', apiKeyValue: '',
  clientId: '', clientSecret: '', scope: '', tokenEndpoint: '',
  preIssuer: null,        // issuer a pre-registered client ID was first used with
  registrations: {},      // issuer → { client_id, client_secret, how }  (spec: key by issuer)
  token: null,            // { access_token, token_type, expires_at, refresh_token, scope, issuer, renew }
                          //   renew: how to get the next one (refresh_token or client_credentials grant), see auth-refresh.js
  challenge: null,        // last 401/403 { status, header, params, at }
  pending: null,          // in-flight authorization request (state, PKCE verifier, expected issuer)
  refreshing: null,       // the renewal in flight, shared by every request that needs it
  allowIssuerMismatch: false,   // testing switch: continue past an AS metadata issuer mismatch (RFC 8414 \u00a73.3), with a warning
  // Client credentials with non-standard field names (e.g. profileID / secret), for servers that need them
  ccStyle: 'standard', ccIdField: 'profileID', ccSecretField: 'secret', ccBodyFormat: 'form', ccStandardParams: true,
  trace: [], busy: false
};

var AUTH_MODES = [
  ['none', 'None'], ['oauth', 'OAuth sign-in'], ['bearer', 'Bearer token'],
  ['apikey', 'API key header'], ['client_credentials', 'Client credentials']
];
var REDACT_KEYS = ['access_token', 'refresh_token', 'id_token', 'client_secret', 'code_verifier',
                   'password', 'assertion', 'client_assertion', 'registration_access_token'];

var STRIP_MAX = 120;
var LOG_MAX = 1000;       // newest request log entries kept; a monitor left running must not grow it without bound

/* Protocol eras (spec 2026-07-28, "Versioning and Compatibility"):
   modern = stateless, version + identity in every request's _meta, mirrored into headers;
   legacy = initialize handshake, optional Mcp-Session-Id (2025-11-25 and earlier). */
var MODERN_VERSIONS = ['2026-07-28'];
var LEGACY_VERSION = '2025-11-25';
var MODERN_ERROR_CODES = [-32020, -32021, -32022];   // HeaderMismatch, MissingRequiredClientCapability, UnsupportedProtocolVersion
var MCP_META = 'io.modelcontextprotocol/';
var CLIENT_INFO = { name: 'MCP Tester', version: '0.0.12' };
var THEMES = ['system', 'light', 'dark'];
var editingServerIdx = -1;

/* ── Connection state store (#108): the only place connection fields are written ── */
var connectionListeners = [];
function notifyConnection() {
  for (var i = 0; i < connectionListeners.length; i++) connectionListeners[i](state);
}
function onConnectionChange(fn) { connectionListeners.push(fn); }
function serverUrlSet(url) { state.serverUrl = url; }
function eraSet(era, version) { state.era = era; state.protocolVersion = version !== undefined ? version : state.protocolVersion; }
function sessionSet(sid) { state.sessionId = sid; }
function connectStart(url) {
  state.serverUrl = url;
  state.transport = 'streamable';
  state.connecting = true;
  state.era = null; state.protocolVersion = null; state.sessionId = null;
  state.generation++;
  notifyConnection();
  return state.generation;
}
function connectFail() {
  state.connecting = false;
  state.era = null; state.protocolVersion = null;
  notifyConnection();
}
function connected(info) {
  state.serverInfo = info;
  state.connected = true;
  state.connecting = false;
  notifyConnection();
}
function disconnectState() {
  state.generation++;
  state.connected = false; state.connecting = false;
  state.sessionId = null; state.reinitializing = false;
  state.era = null; state.protocolVersion = null;
  state.tools = []; state.resources = []; state.prompts = [];
  state.serverInfo = null; state.drafts = {};
  notifyConnection();
}

