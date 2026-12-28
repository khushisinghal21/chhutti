// Tests compute-turn.js's ORCHESTRATION logic -- the decline short-circuit, the
// silent/unreadable distinction, and decideTurn integration -- using the dependency
// injection computeTurn's own options provide (confirm, fetchStatus). This is
// deliberately NOT a test of ActionBridgeClient's real iframe/postMessage mechanics:
// Node has no DOM, so that part (a hanging bridge, a dead path, the real consent
// card) stays a documented manual browser check -- see compute-turn.manual-check.md.
//
// fetch(file://...) still needs the same shim referee/pipeline.test.mjs uses, since
// loadRules() fetches referee/rules/in.json relative to compute-turn.js's own URL.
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

const { computeTurn, HOSPITAL_ORIGIN, INSURER_ORIGIN } = await import('../compute-turn.js');

const NOW = Date.UTC(2027, 0, 5, 10, 0, 0);
const CLAIM = 'CH-TEST';

function rawHospital(overrides = {}) {
  return {
    claim_no: CLAIM,
    stage: 'discharge-pending',
    preauth_requested_at: '',
    discharge_request_sent_at: '',
    released_at: '',
    waiting_for: 'none',
    ...overrides,
  };
}

function rawInsurer(overrides = {}) {
  return {
    claim_no: CLAIM,
    preauth_decided_at: '',
    discharge_request_received_at: '',
    discharge_authorized_at: '',
    waiting_for: 'none',
    ...overrides,
  };
}

function stubFetchStatus(byOrigin) {
  return async (origin) => byOrigin[origin];
}

test('declining consent returns turn "declined" and never calls fetchStatus for either desk', async () => {
  let calls = 0;
  const fetchStatus = async () => {
    calls += 1;
    return { kind: 'raw', value: rawHospital() };
  };
  const result = await computeTurn(CLAIM, { now: NOW, confirm: async () => false, fetchStatus });
  assert.equal(result.turn, 'declined');
  assert.equal(calls, 0, 'neither desk may be contacted after a "No" -- not "the one not yet reached," neither');
  assert.equal(result.hospitalSilent, null);
  assert.equal(result.insurerSilent, null);
  assert.deepEqual(result.sources, []);
});

test('a timed-out desk is reported as decideTurn\'s own silence, the other side\'s real data still used', async () => {
  const fetchStatus = stubFetchStatus({
    [HOSPITAL_ORIGIN]: { kind: 'timeout' },
    [INSURER_ORIGIN]: { kind: 'raw', value: rawInsurer({ discharge_request_received_at: '' }) },
  });
  const result = await computeTurn(CLAIM, { now: NOW, confirm: async () => true, fetchStatus });
  assert.equal(result.turn, 'unclear');
  assert.equal(result.hospitalSilent, true);
  assert.equal(result.insurerSilent, false);
  assert.ok(result.because.some((s) => s.toLowerCase().includes('hospital')));
});

test('both desks timing out is reported as decideTurn\'s own silence for both', async () => {
  const fetchStatus = stubFetchStatus({
    [HOSPITAL_ORIGIN]: { kind: 'timeout' },
    [INSURER_ORIGIN]: { kind: 'timeout' },
  });
  const result = await computeTurn(CLAIM, { now: NOW, confirm: async () => true, fetchStatus });
  assert.equal(result.turn, 'unclear');
  assert.equal(result.hospitalSilent, true);
  assert.equal(result.insurerSilent, true);
});

test('a desk replying with something unreadable short-circuits to its own result, never reaching decideTurn', async () => {
  const fetchStatus = stubFetchStatus({
    // Missing required fields, and an extra one -- normaliseReply must reject this.
    [HOSPITAL_ORIGIN]: { kind: 'raw', value: { claim_no: CLAIM, something_unexpected: true } },
    [INSURER_ORIGIN]: { kind: 'raw', value: rawInsurer() },
  });
  const result = await computeTurn(CLAIM, { now: NOW, confirm: async () => true, fetchStatus });
  assert.equal(result.turn, 'unclear');
  assert.ok(result.because.join(' ').includes('could not read'));
  assert.ok(result.because.join(' ').includes('hospital'));
  // Deliberately distinct from the silence case: not a timeout, so not "silent".
  assert.equal(result.hospitalSilent, false);
});

test('a claim_no mismatch from a desk is also "unreadable", not silently accepted', async () => {
  const fetchStatus = stubFetchStatus({
    [HOSPITAL_ORIGIN]: { kind: 'raw', value: rawHospital({ claim_no: 'WRONG-CLAIM' }) },
    [INSURER_ORIGIN]: { kind: 'raw', value: rawInsurer() },
  });
  const result = await computeTurn(CLAIM, { now: NOW, confirm: async () => true, fetchStatus });
  assert.equal(result.turn, 'unclear');
  assert.ok(result.because.join(' ').includes('could not read'));
});

test('both desks answering cleanly reaches decideTurn and produces the surprise case', async () => {
  const fetchStatus = stubFetchStatus({
    [HOSPITAL_ORIGIN]: { kind: 'raw', value: rawHospital({ discharge_request_sent_at: '' }) },
    [INSURER_ORIGIN]: { kind: 'raw', value: rawInsurer({ discharge_request_received_at: '' }) },
  });
  const result = await computeTurn(CLAIM, { now: NOW, confirm: async () => true, fetchStatus });
  assert.equal(result.turn, 'hospital');
  assert.equal(result.clock.startedAt, null);
  assert.equal(result.hospitalSilent, false);
  assert.equal(result.insurerSilent, false);
});

test('sources names who said what and when it was asked, for both desks', async () => {
  const hospitalRaw = rawHospital({ discharge_request_sent_at: '2027-01-05T09:00:00+05:30' });
  const insurerRaw = rawInsurer({ discharge_request_received_at: '2027-01-05T09:05:00+05:30' });
  const fetchStatus = stubFetchStatus({
    [HOSPITAL_ORIGIN]: { kind: 'raw', value: hospitalRaw },
    [INSURER_ORIGIN]: { kind: 'raw', value: insurerRaw },
  });
  const result = await computeTurn(CLAIM, { now: NOW, confirm: async () => true, fetchStatus });
  assert.equal(result.sources.length, 2);
  const hospitalSource = result.sources.find((s) => s.who === 'hospital');
  const insurerSource = result.sources.find((s) => s.who === 'insurer');
  assert.deepEqual(hospitalSource.said, hospitalRaw);
  assert.deepEqual(insurerSource.said, insurerRaw);
  assert.equal(hospitalSource.askedAt, new Date(NOW).toISOString());
  assert.equal(insurerSource.askedAt, new Date(NOW).toISOString());
});

test('a disagreement between the two desks is never blamed on either side', async () => {
  const fetchStatus = stubFetchStatus({
    [HOSPITAL_ORIGIN]: { kind: 'raw', value: rawHospital({ discharge_request_sent_at: '2027-01-05T09:00:00+05:30' }) },
    [INSURER_ORIGIN]: { kind: 'raw', value: rawInsurer({ discharge_request_received_at: '' }) },
  });
  const result = await computeTurn(CLAIM, { now: NOW, confirm: async () => true, fetchStatus });
  assert.equal(result.turn, 'unclear');
  assert.ok(result.disagreement.length > 0);
  assert.equal(result.hospitalSilent, false);
  assert.equal(result.insurerSilent, false);
});

test('the consent step is told which claim number will be sent', async () => {
  let shown;
  await computeTurn(CLAIM, { now: NOW, confirm: async (claimNo) => { shown = claimNo; return false; } });
  assert.equal(shown, CLAIM);
});

test('every item in the consent prompt says what is sent, so it never prints "undefined"', () => {
  const source = readFileSync(new URL('../compute-turn.js', import.meta.url), 'utf8');
  const prompt = source.slice(source.indexOf('export function confirmContact'), source.indexOf('function declinedResult'));
  const items = prompt.match(/action: "/g).length;
  assert.equal(prompt.match(/arguments: \{ claim_no: claimNo \}/g).length, items);
});
