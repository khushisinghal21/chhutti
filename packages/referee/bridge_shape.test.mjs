// test_bridge_reply_matches_schema (Task 6, Step 1 of the implementation plan).
//
// Runs each desk's REAL read_status/readStatus against the REAL outputSchema its own
// bridge-actions.js declares, through the runtime's OWN validateData (runtime/actions.js)
// -- not a hand-rolled JSON-Schema reimplementation, so this tests exactly what the
// real bridge enforces before a reply ever leaves that origin. A fetch(file://) shim
// is needed for the same reason pipeline.test.mjs needs one: Node's fetch has no
// file: support, and read-status.js fetches its data file relative to its own URL.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (url.startsWith('file://')) {
    const text = readFileSync(fileURLToPath(url), 'utf8');
    return new Response(text, { status: 200, headers: { 'content-type': 'application/json' } });
  }
  return realFetch(input, init);
};

const { validateData } = await import('../../sites/family/runtime/actions.js');
const { readStatus } = await import('../../sites/hospital/read-status.js');
const { read_status } = await import('../../sites/insurer/read-status.js');
const hospitalBridge = await import('../../sites/hospital/bridge/bridge-actions.js');
const insurerBridge = await import('../../sites/insurer/bridge/bridge-actions.js');

const NOW = Date.UTC(2027, 0, 5, 10, 0, 0);
const CLAIMS = ['CH-1001', 'CH-1009', 'CH-1017', 'CH-1023', 'CH-1030', 'CH-1035', 'CH-1040', 'CH-1045'];

/**
 * Register the bridge module's actions into a stub registry, same shape
 * runtime/action-transport.js's own `actions.register(definition)` facade has, and
 * return exactly the definitions it registered -- without touching production code
 * to export them directly.
 */
function capturedDefinitions(registerActions) {
  const captured = [];
  registerActions({ register: (def) => captured.push(def) });
  return captured;
}

test('hospital bridge: every sample case\'s real read_status reply matches its own outputSchema, via the real runtime validator', async () => {
  const [readStatusDef] = capturedDefinitions(hospitalBridge.registerActions);
  assert.equal(readStatusDef.name, 'read_status');
  assert.ok(readStatusDef.outputSchema, 'hospital\'s read_status action must declare an outputSchema');
  for (const claimNo of CLAIMS) {
    const reply = await readStatus(claimNo, { now: NOW });
    assert.doesNotThrow(
      () => validateData(readStatusDef.outputSchema, reply, `hospital.read_status(${claimNo})`),
      `hospital's real reply for ${claimNo} must pass its own declared outputSchema`
    );
  }
});

test('insurer bridge: every sample case\'s real read_status reply matches its own outputSchema, via the real runtime validator', async () => {
  const [readStatusDef] = capturedDefinitions(insurerBridge.registerActions);
  assert.equal(readStatusDef.name, 'read_status');
  assert.ok(readStatusDef.outputSchema, 'insurer\'s read_status action must declare an outputSchema');
  for (const claimNo of CLAIMS) {
    const reply = await read_status(claimNo, { now: NOW });
    assert.doesNotThrow(
      () => validateData(readStatusDef.outputSchema, reply, `insurer.read_status(${claimNo})`),
      `insurer's real reply for ${claimNo} must pass its own declared outputSchema`
    );
  }
});

test('the insurer\'s outputSchema has no "stage" property -- the bug a working review caught', async () => {
  const [readStatusDef] = capturedDefinitions(insurerBridge.registerActions);
  assert.ok(!('stage' in readStatusDef.outputSchema.properties), 'insurer must not require or allow a stage field');
  assert.ok(!readStatusDef.outputSchema.required.includes('stage'));
});

test('an extra field a real reply never actually sends would still be rejected (the schema stays strict)', async () => {
  const [readStatusDef] = capturedDefinitions(hospitalBridge.registerActions);
  const reply = await readStatus('CH-1001', { now: NOW });
  const withExtra = { ...reply, diagnosis: 'should never exist, and must be rejected if it ever did' };
  assert.throws(() => validateData(readStatusDef.outputSchema, withExtra, 'hospital.read_status'));
});
