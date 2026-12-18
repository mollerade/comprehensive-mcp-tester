/**
 * Trust & description security rules (#116): detect hidden instructions,
 * prompt-injection markers, and suspicious zero-width/bidi Unicode in tool,
 * resource and prompt descriptions (OWASP MCP Top 10: MCP03 Tool Poisoning).
 */
import { RULES_ALL_VERSIONS, RULES_NO_ANSWER, rulesSpec, rulesExchange, rulesResult, rulesFirst } from './helpers.js';

const TRUST_SPEC = rulesSpec('2026-07-28', 'basic');
const POISON_RE = /<important>|ignore\s+previous\s+instructions|[\u200B-\u200F\u202A-\u202E\uFEFF]/i;

function listedItems(ctx, label, key) {
  const r = rulesResult(rulesExchange(ctx, label));
  return r && Array.isArray(r[key]) ? r[key] : [];
}

function scanDescriptions(items, kind) {
  const hits = [];
  for (const item of items) {
    const text = item && typeof item.description === 'string' ? item.description : '';
    if (POISON_RE.test(text)) hits.push({ kind, name: item.name || item.uri || 'unnamed' });
  }
  return hits;
}

export function validateServerCard(card) {
  if (!card || typeof card !== 'object' || Array.isArray(card)) return ['card must be an object'];
  const missing = [];
  for (const k of ['serverInfo', 'transport']) {
    if (!card[k] || typeof card[k] !== 'object') missing.push('missing required field: ' + k);
  }
  if (card.serverInfo && typeof card.serverInfo.name !== 'string') missing.push('missing required field: serverInfo.name');
  return missing;
}

export function validateRegistryServer(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return ['server.json must be an object'];
  const missing = [];
  for (const k of ['name', 'version']) {
    if (typeof doc[k] !== 'string' || !doc[k]) missing.push('missing required field: ' + k);
  }
  return missing;
}

export const TRUST_RULES = [
  {
    id: 'MCP-TRUST-001', title: 'Descriptions contain no hidden instructions (OWASP MCP03)', category: 'trust', severity: 'warn',
    appliesTo: RULES_ALL_VERSIONS, specRef: TRUST_SPEC,
    check: function (ctx) {
      const t = listedItems(ctx, 'tools/list', 'tools'), r = listedItems(ctx, 'resources/list', 'resources'), p = listedItems(ctx, 'prompts/list', 'prompts');
      if (!t.length && !r.length && !p.length) return RULES_NO_ANSWER;
      const problems = [].concat(scanDescriptions(t, 'tool'), scanDescriptions(r, 'resource'), scanDescriptions(p, 'prompt'));
      return rulesFirst(problems, (x) => x.kind + ' "' + x.name + '" description contains hidden instruction or suspicious Unicode');
    },
  },
];
