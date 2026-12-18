/**
 * Shared route table for both the Node server and the Cloudflare Worker.
 */
import { proxyMcp } from './proxy.js';
import { proxyLlm } from './llm.js';
import { runComplianceCheck } from './compliance/run.js';
import { CALLBACK_PATH, CLIENT_METADATA_PATH } from './oauth-client.js';

export const HEALTHZ_PATH = '/healthz';

export const POST_ROUTE_TABLE = {
  '/proxy': proxyMcp,
  '/compliance': runComplianceCheck,
  '/llm': proxyLlm,
};

const GET_ROUTE_KINDS = {
  '/': 'ui',
  '': 'ui',
  [CALLBACK_PATH]: 'ui',
  [HEALTHZ_PATH]: 'healthz',
  [CLIENT_METADATA_PATH]: 'cimd',
};

export function matchRoute(method, pathname) {
  if (method === 'GET' && Object.prototype.hasOwnProperty.call(GET_ROUTE_KINDS, pathname)) {
    return { kind: GET_ROUTE_KINDS[pathname] };
  }
  if (method === 'POST' && Object.prototype.hasOwnProperty.call(POST_ROUTE_TABLE, pathname)) {
    return { kind: 'post', path: pathname, run: POST_ROUTE_TABLE[pathname] };
  }
  if (method === 'OPTIONS') return { kind: 'options' };
  return { kind: 'not_found' };
}
