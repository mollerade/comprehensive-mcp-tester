/**
 * Local LLM proxy route (/llm): loopback-only by default unless LLM_ALLOWED_HOSTS
 * lists the host. Platform-free (uses injected env.fetch).
 */
function isLoopbackLlmHost(h) {
  const host = String(h || '').toLowerCase();
  return host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]';
}

function llmAllowedHosts(env) {
  const raw = (env && env.llmAllowedHosts) || (typeof process !== 'undefined' && process.env && process.env.LLM_ALLOWED_HOSTS) || '';
  return String(raw).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
}

function parseLlmTarget(reqBody, env) {
  let u;
  try { u = new URL(String((reqBody && reqBody.url) || '')); } catch { return { error: { status: 400, body: { error: 'Invalid LLM URL' } } }; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return { error: { status: 400, body: { error: 'Unsupported protocol' } } };
  const allowed = llmAllowedHosts(env);
  if (!isLoopbackLlmHost(u.hostname) && !allowed.includes(u.hostname.toLowerCase())) {
    return { error: { status: 403, body: { error: 'LLM target must be loopback unless LLM_ALLOWED_HOSTS allows it' } } };
  }
  return { url: u.toString() };
}

export async function proxyLlm(reqBody, env = {}) {
  const target = parseLlmTarget(reqBody, env);
  if (target.error) return target.error;
  const doFetch = env.fetch || fetch;
  try {
    const r = await doFetch(target.url, {
      method: (reqBody && reqBody.method) || 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: reqBody && reqBody.payload != null ? JSON.stringify(reqBody.payload) : undefined,
    });
    const text = await r.text();
    return { status: 200, body: { status: r.status, body: text } };
  } catch (e) {
    return { status: 200, body: { status: 0, error: e.message } };
  }
}
