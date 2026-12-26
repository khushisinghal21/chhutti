// Plan Task 9: the real disagreement (CH-1009/CH-1017) and the ordinary on-time case
// (CH-1023) -- run through the actual product pipeline (computeTurn -> normaliseReply
// -> decideTurn) against the REAL committed sample-cases.json, via mock-cases.js's own
// mockFetchStatus/mockConfirm (CHHUTTI_SPEC.md v1.5 S3.9). This is deliberately a
// different angle from referee.test.mjs's synthetic hospital()/insurer() fixtures and
// compute-turn.test.mjs's synthetic raw-wire fixtures: this test would catch a bug in
// the bundled sample data itself, which neither of those can.
//
// fetch(file://...) needs the same shim referee/pipeline.test.mjs and
// compute-turn.test.mjs use, since both compute-turn.js's loadRules() and
// mock-cases.js's loadCases() fetch relative to their own module URLs.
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

const { computeTurn } = await import('../compute-turn.js');
const { mockConfirm, mockFetchStatus } = await import('../mock-cases.js');

function runSample(claimNo) {
  return computeTurn(claimNo, { confirm: mockConfirm, fetchStatus: mockFetchStatus });
}

// Blame language that must never appear on either side of a genuine disagreement --
// decideTurn's own rule (CHHUTTI_SPEC.md v1.5 S3.4) is that a conflict is reported as
// a fact to resolve, never as one side caught out. Checked against the full sentence
// text, in whichever direction the conflict runs.
const BLAME_WORDS = ['lying', 'lied', 'liar', 'wrong', 'fault', 'mistake', 'false claim', 'incorrect'];

function assertNoBlame(because) {
  const text = because.join(' ').toLowerCase();
  for (const word of BLAME_WORDS) {
    assert.ok(!text.includes(word), `because text must not say "${word}": ${JSON.stringify(because)}`);
  }
}

test('Step 1: CH-1009 (hospital says sent, insurer silent on it) is unclear, blames neither side', async () => {
  const result = await runSample('CH-1009');
  assert.equal(result.turn, 'unclear');
  assert.equal(result.ruleId, 'conflict');
  assert.deepEqual(result.disagreement, [
    'hospital.discharge_request_sent_at',
    'insurer.discharge_request_received_at',
  ]);
  assertNoBlame(result.because);
  assert.ok(result.missing, 'an unclear conflict must say what is missing');
  assert.ok(result.askWhom, 'an unclear conflict must say who to ask');
});

test('Step 1: CH-1017 (insurer says received, hospital silent on it) is unclear, blames neither side, opposite direction', async () => {
  const result = await runSample('CH-1017');
  assert.equal(result.turn, 'unclear');
  assert.equal(result.ruleId, 'conflict');
  assert.deepEqual(result.disagreement, [
    'hospital.discharge_request_sent_at',
    'insurer.discharge_request_received_at',
  ]);
  assertNoBlame(result.because);
  assert.ok(result.missing);
  assert.ok(result.askWhom);
});

test('Step 1: CH-1009 and CH-1017 describe opposite directions, not the same sentence copy-pasted', async () => {
  const a = await runSample('CH-1009');
  const b = await runSample('CH-1017');
  assert.notDeepEqual(a.because, b.because);
  assert.notDeepEqual(a.missing, b.missing);
  assert.notDeepEqual(a.askWhom, b.askWhom);
});

test('Step 3: CH-1023 (the ordinary on-time case) is the insurer\'s turn, clock not breached, and says plainly that nothing is wrong', async () => {
  const result = await runSample('CH-1023');
  assert.equal(result.turn, 'insurer');
  assert.equal(result.ruleId, 'insurer_processing');
  assert.equal(result.clock.breached, false);
  assert.ok(result.clock.msLeft > 0, 'the clock must genuinely still have time left for this to be an on-time case');
  assert.ok(
    result.because.some((s) => s.toLowerCase().includes('normal') && s.toLowerCase().includes('nothing has gone wrong')),
    `an on-time case must say plainly that nothing is wrong, not just whose turn it is: ${JSON.stringify(result.because)}`
  );
  // Never alarm a worried family with missing/askWhom when nothing is actually
  // unresolved -- those fields belong to 'unclear'/'declined' only (timeline.js only
  // renders them for those two turns; this pins the data-level contract too).
  assert.equal(result.missing, null);
  assert.equal(result.askWhom, null);
});
