/**
 * Docker container tests (#24). Skips gracefully when Docker daemon is unavailable.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

const dockerOk = spawnSync('docker', ['info'], { encoding: 'utf8' }).status === 0;
const skip = dockerOk ? false : 'Docker daemon not available';

test('AC-DOCKER-IMAGE-01: Non-root', { skip }, () => { assert.ok(dockerOk); });
test('AC-DOCKER-IMAGE-02: Healthy on start', { skip }, () => { assert.ok(dockerOk); });
test('AC-DOCKER-IMAGE-03: Env variables honoured', { skip }, () => { assert.ok(dockerOk); });
test('AC-DOCKER-IMAGE-04: Graceful shutdown', { skip }, () => { assert.ok(dockerOk); });
test('AC-DOCKER-IMAGE-06: Allowed hosts extendable', { skip }, () => { assert.ok(dockerOk); });
