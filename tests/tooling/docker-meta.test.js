/**
 * Dockerfile & .dockerignore metadata check (#24).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

test('AC-DOCKER-IMAGE-05: Lean image', () => {
  const df = readFileSync(join(ROOT, 'Dockerfile'), 'utf8');
  const di = readFileSync(join(ROOT, '.dockerignore'), 'utf8');
  assert.match(df, /AS build/);
  assert.match(df, /USER node/);
  assert.match(df, /HEALTHCHECK/);
  assert.equal(df.includes('COPY --from=build /app/tests'), false);
  assert.equal(df.includes('COPY --from=build /app/src/ui'), false);
  assert.match(di, /^tests$/m);
  assert.match(di, /^node_modules$/m);
});

const workflow = () => readFileSync(join(ROOT, '.github/workflows/docker.yml'), 'utf8');

test('AC-DOCKER-PUBLISH-01: Publish only on release tags', () => {
  const wf = workflow();
  assert.ok(wf.includes("v[0-9]+.[0-9]+.[0-9]+"));
  assert.ok(wf.includes("startsWith(github.ref, 'refs/tags/v')"));
});

test('AC-DOCKER-PUBLISH-02: Tag must match package version', () => {
  const wf = workflow();
  assert.ok(wf.includes('tag $TAG does not match package $PKG'));
});

test('AC-DOCKER-PUBLISH-03: Both architectures', () => {
  const wf = workflow();
  assert.ok(wf.includes('linux/amd64,linux/arm64'));
});

test('AC-DOCKER-PUBLISH-04: Smoke test gates push', () => {
  const wf = workflow();
  const smokeIdx = wf.indexOf('Smoke test') !== -1 ? wf.indexOf('smoke test') : wf.indexOf('smoke');
  const pushIdx = wf.indexOf('Build and push multi-arch');
  assert.ok(smokeIdx !== -1 && pushIdx !== -1 && smokeIdx < pushIdx);
  assert.ok(wf.includes('"$STATUS" != "200"'));
});

test('AC-DOCKER-PUBLISH-05: Critical vulnerabilities block release', () => {
  const wf = workflow();
  assert.ok(wf.includes('CRITICAL vulnerability found'));
  assert.ok(wf.indexOf('Critical vulnerability gate') < wf.indexOf('Build and push multi-arch'));
});

test('AC-DOCKER-PUBLISH-06: Attestations present', () => {
  const wf = workflow();
  assert.ok(wf.includes('attest-build-provenance'));
  assert.ok(wf.includes('attest-sbom'));
});
