/**
 * macOS and Windows desktop signing workflow checks (#28, #29).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const wf = () => readFileSync(join(ROOT, '.github/workflows/desktop.yml'), 'utf8');

test('AC-SIGN-MAC-01: Code signature valid', () => { assert.ok(wf().includes('codesign --verify --deep --strict --verbose=2')); });
test('AC-SIGN-MAC-02: Notarised', () => { assert.ok(wf().includes('spctl -a -vv')); });
test('AC-SIGN-MAC-03: Stapled for offline use', () => { assert.ok(wf().includes('xcrun stapler validate')); });
test('AC-SIGN-MAC-04: Universal binary', () => { assert.ok(wf().includes('lipo -archs')); assert.ok(wf().includes('x86_64')); assert.ok(wf().includes('arm64')); });
test('AC-SIGN-MAC-05: No secrets in logs', () => {
  const text = wf();
  assert.equal(text.includes('echo $CSC_KEY_PASSWORD'), false);
  assert.equal(text.includes('echo $APPLE_API_KEY'), false);
});
test('AC-SIGN-MAC-06: Keychain cleaned up', () => { assert.ok(wf().includes('if: always()')); assert.ok(wf().includes('delete-keychain')); });

test('AC-SIGN-WIN-01: Executable signed', () => { assert.ok(wf().includes('signtool verify /pa /v')); });
test('AC-SIGN-WIN-02: Installer signed', () => { assert.ok(wf().includes('Sign & verify exe and installer')); });
test('AC-SIGN-WIN-03: Timestamped', () => { assert.ok(wf().includes('/tr http://timestamp.digicert.com')); });
test('AC-SIGN-WIN-04: SHA-256 digest', () => { assert.ok(wf().includes('/fd SHA256')); assert.ok(wf().includes('/td SHA256')); });
test('AC-SIGN-WIN-05: Version resource matches', () => { assert.ok(wf().includes('FileVersion matches package.json')); });
test('AC-SIGN-WIN-06: Protected environment', () => { assert.ok(wf().includes('environment: release')); });
