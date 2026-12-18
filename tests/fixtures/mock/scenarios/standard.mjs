/**
 * The mock's original behaviours, one scenario each. `alias` is the path they
 * have always been served on; /scenario/<name>/mcp serves the same behaviour.
 *
 * `raw: true` runs before the Accept check and before the call is recorded,
 * as /hang and /fail always have. `auth` puts the scenario behind the built-in
 * authorization server (see mock-mcp-server.mjs).
 */
import { serveLegacy, serveModern, modernVersionOf, reply, sleep, MODERN_VERSION, LEGACY_VERSION } from '../protocol.mjs';

const SLOW_LIST_TOOLS = [{ name: 'slow_list_tool', description: 'Only served by /slow-list', inputSchema: { type: 'object', properties: {} } }];
const SLOW_LIST_MS = 800;

const KEEPALIVE_MS = 250;
const KEEPALIVE_MAX_MS = 30000;

/** Streams a notification then `obj`, and keeps the stream open until the client goes or 30 s pass */
function holdOpen(res, obj, headers) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', ...headers });
  res.write('event: message\ndata: ' + JSON.stringify({ jsonrpc: '2.0', method: 'notifications/message', params: { level: 'info', data: 'working' } }) + '\n\n');
  res.write('event: message\ndata: ' + JSON.stringify(obj) + '\n\n');
  const tick = setInterval(() => res.write(': keepalive\n\n'), KEEPALIVE_MS);
  const stop = setTimeout(() => res.end(), KEEPALIVE_MAX_MS);
  res.on('close', () => { clearInterval(tick); clearTimeout(stop); });
}

function serveSseMulti(ctx) {
  return serveLegacy({
    ...ctx,
    reply: (status, obj, headers) => {
      if (status !== 200 || !obj || ctx.body.method !== 'tools/call') return ctx.reply(status, obj, headers);
      ctx.res.writeHead(200, { 'Content-Type': 'text/event-stream', ...headers });
      ctx.res.write('data:' + JSON.stringify({ jsonrpc: '2.0', method: 'notifications/progress', params: { progress: 1, total: 2 } }) + '\r\n\r\n');
      ctx.res.write('data: ' + JSON.stringify(obj) + '\r\n\r\n');
      ctx.res.write('data: ' + JSON.stringify({ jsonrpc: '2.0', method: 'notifications/message', params: { level: 'info', data: 'done' } }) + '\r\n\r\n');
      ctx.res.end();
    }
  });
}

const PAGED_TOOLS_1 = [{ name: 'page1_tool', description: 'First page tool', inputSchema: { type: 'object', properties: {} } }];
const PAGED_TOOLS_2 = [{ name: 'page2_tool', description: 'Second page tool', inputSchema: { type: 'object', properties: {} } }];

function servePagedTools(ctx) {
  if (ctx.body.method === 'tools/list') {
    const cursor = (ctx.body.params || {}).cursor;
    const result = cursor === 'p2'
      ? { tools: PAGED_TOOLS_2 }
      : { tools: PAGED_TOOLS_1, nextCursor: 'p2' };
    return serveLegacy({ ...ctx, reply: (s, o, h) => ctx.reply(s, o ? { jsonrpc: '2.0', id: ctx.body.id, result } : o, h) });
  }
  return serveLegacy(ctx);
}

function serveNoPrompts(ctx) {
  if (ctx.body.method === 'initialize') {
    return serveLegacy({
      ...ctx,
      reply: (s, obj, h) => {
        if (obj && obj.result) obj.result.capabilities = { tools: {}, resources: {} };
        return ctx.reply(s, obj, h);
      }
    });
  }
  return serveLegacy(ctx);
}

function serveSessionLoss(ctx) {
  const sid = ctx.req.headers['mcp-session-id'];
  if (ctx.body.method === 'tools/call' && sid && !ctx.sessions.has('recovered')) {
    ctx.sessions.delete(sid);
    ctx.sessions.add('recovered');
    return ctx.reply(404, { error: 'Session not found' });
  }
  return serveLegacy(ctx);
}

export const STANDARD = [
  { name: 'mcp', alias: '/mcp', protocol: 'legacy',
    description: 'Normal legacy server: initialize handshake, session required afterwards',
    handler: (ctx) => serveLegacy(ctx) },
  { name: 'slow', alias: '/slow', protocol: 'legacy',
    description: 'Normal, but every response is delayed 400ms',
    handler: async (ctx) => { await sleep(400); return serveLegacy(ctx); } },
  { name: 'hang', alias: '/hang', protocol: 'legacy', raw: true,
    description: 'Never responds (timeouts)',
    handler: () => {} },
  { name: 'fail', alias: '/fail', protocol: 'legacy', raw: true,
    description: 'HTTP 503 on everything',
    handler: (ctx) => reply(ctx.res, 503, { error: 'upstream unavailable' }) },
  { name: 'stream', alias: '/stream', protocol: 'legacy',
    description: 'tools/call answers as text/event-stream instead of JSON',
    handler: (ctx) => serveLegacy(ctx, { streamCalls: true }) },
  { name: 'sse-multi', protocol: 'legacy',
    description: 'tools/call answers as an SSE stream with a progress notification, the response, then a log message',
    handler: (ctx) => serveSseMulti(ctx) },
  { name: 'paged-tools', protocol: 'legacy',
    description: 'tools/list returns two pages linked by nextCursor',
    handler: (ctx) => servePagedTools(ctx) },
  { name: 'no-prompts', protocol: 'legacy',
    description: 'initialize omits prompts from capabilities',
    handler: (ctx) => serveNoPrompts(ctx) },
  { name: 'session-loss', protocol: 'legacy',
    description: 'drops the first session on tools/call with 404 so the client must re-initialise',
    handler: (ctx) => serveSessionLoss(ctx) },
  { name: 'hang-call', protocol: 'legacy',
    description: 'Normal, except that tools/call never answers (for cancelling a running call)',
    handler: (ctx) => (ctx.body.method === 'tools/call' ? undefined : serveLegacy(ctx)) },
  { name: 'sse-keepalive', protocol: 'legacy',
    description: 'Every answer is an SSE stream: a log notification, the response, then keepalive comments with the stream held open (the spec only says SHOULD close)',
    handler: (ctx) => serveLegacy({ ...ctx, reply: (status, obj, headers) => (status === 200 && obj !== undefined ? holdOpen(ctx.res, obj, headers) : ctx.reply(status, obj, headers)) }) },
  { name: 'slow-list', alias: '/slow-list', protocol: 'legacy',
    description: 'tools/list answers after 800ms with its own tool list, so a late answer is recognisable',
    handler: (ctx) => serveLegacy(ctx, { listTools: () => sleep(SLOW_LIST_MS).then(() => SLOW_LIST_TOOLS) }) },
  { name: 'modern', alias: '/modern', protocol: 'modern',
    description: '2026-07-28 only: _meta version and mirrored headers required, 404 -32601 for unknown methods, initialize rejected',
    handler: (ctx) => serveModern(ctx) },
  { name: 'dual', alias: '/dual', protocol: 'dual',
    description: 'Both eras: modern requests served statelessly, initialize gets a session',
    handler: (ctx) => (modernVersionOf(ctx.body)
      ? serveModern(ctx, { supported: [MODERN_VERSION, LEGACY_VERSION] })
      : serveLegacy(ctx)) },
  { name: 'secure', alias: '/secure', protocol: 'legacy', auth: { hint: true },
    description: '401 with WWW-Authenticate resource_metadata + scope; like /mcp once a valid token is presented',
    handler: (ctx) => serveLegacy(ctx) },
  { name: 'secure-nohint', alias: '/secure-nohint', protocol: 'legacy', auth: { hint: false },
    description: '401 without resource_metadata: clients must probe the well-known URLs',
    handler: (ctx) => serveLegacy(ctx) },
  { name: 'secure-mixup', alias: '/secure-mixup', protocol: 'legacy', auth: { hint: true, mixup: true },
    description: 'The authorization server redirects back with a wrong iss (mix-up attack)',
    handler: (ctx) => serveLegacy(ctx) },
  { name: 'paged', protocol: 'legacy',
    description: 'A correct server whose tools/list pages one tool at a time',
    handler: (ctx) => serveLegacy(ctx, { pageSize: 1 }) },
  { name: 'custom-credentials', protocol: 'legacy', auth: { hint: true, issuerPath: '/as-custom-credentials', tokenPath: '/token-custom' },
    description: 'Client credentials with non-standard field names: profileID / secret (bank-profile / bank-secret) at /token-custom',
    handler: (ctx) => serveLegacy(ctx) },
  { name: 'mrtr', protocol: 'modern',
    description: 'Modern server whose tools/call asks for input_required once and completes on retry with inputResponses',
    handler: (ctx) => {
      if (ctx.body.method === 'tools/call' && !(ctx.body.params && ctx.body.params.inputResponses)) {
        return ctx.reply(200, { jsonrpc: '2.0', id: ctx.body.id, result: { resultType: 'input_required', inputRequests: [{ id: 'confirm', prompt: 'Proceed?' }] } });
      }
      return serveModern(ctx);
    } },
  { name: 'listen', protocol: 'modern',
    description: 'Modern server that sends notifications/tools/list_changed on subscriptions/listen',
    handler: (ctx) => {
      if (ctx.body.method === 'subscriptions/listen') {
        ctx.res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        const ev1 = { jsonrpc: '2.0', method: 'notifications/tools/list_changed', params: { 'io.modelcontextprotocol/subscriptionId': 'sub-1' } };
        const ev2 = { jsonrpc: '2.0', id: ctx.body.id, result: { resultType: 'completed', subscriptionId: 'sub-1' } };
        return ctx.res.end('event: message\ndata: ' + JSON.stringify(ev1) + '\n\nevent: message\ndata: ' + JSON.stringify(ev2) + '\n\n');
      }
      return serveModern(ctx);
    } },
  { name: 'tasks', protocol: 'modern',
    description: 'Modern server whose tools/call returns a working task and progress, completing on tasks/get',
    handler: (ctx) => {
      if (ctx.body.method === 'tools/call') {
        const tok = ctx.body.params && ctx.body.params._meta && ctx.body.params._meta.progressToken;
        const taskRes = { jsonrpc: '2.0', id: ctx.body.id, result: { resultType: 'task', task: { taskId: 'task-1', status: 'working' } } };
        if (tok) {
          ctx.res.writeHead(200, { 'Content-Type': 'text/event-stream' });
          const prog = { jsonrpc: '2.0', method: 'notifications/progress', params: { progressToken: tok, progress: 50, total: 100 } };
          return ctx.res.end('event: message\ndata: ' + JSON.stringify(prog) + '\n\nevent: message\ndata: ' + JSON.stringify(taskRes) + '\n\n');
        }
        return ctx.reply(200, taskRes);
      }
      if (ctx.body.method === 'tasks/get') {
        return ctx.reply(200, { jsonrpc: '2.0', id: ctx.body.id, result: { resultType: 'completed', taskId: 'task-1', status: 'completed', result: { ok: true } } });
      }
      return serveModern(ctx);
    } },
];
