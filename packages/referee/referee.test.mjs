import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decideTurn, buildFallbackUnclear } from './referee.mjs';

const HOUR = 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 25, 10, 0, 0);

function hospital(overrides = {}) {
  return {
    claim_no: 'CLM-1',
    stage: 'discharge',
    preauth_requested_at: null,
    discharge_request_sent_at: null,
    released_at: null,
    waiting_for: null,
    ...overrides,
  };
}

function insurer(overrides = {}) {
  return {
    claim_no: 'CLM-1',
    preauth_decided_at: null,
    discharge_request_received_at: null,
    discharge_authorized_at: null,
    waiting_for: null,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Rule 1: a silent desk -> unclear, no clock.
// ---------------------------------------------------------------------------
test('rule 1: a silent desk means unclear, with no clock', () => {
  const silentHospital = decideTurn({ hospital: { silent: true }, insurer: insurer(), now: NOW });
  assert.equal(silentHospital.turn, 'unclear');
  assert.equal(silentHospital.clock, null);
  assert.ok(silentHospital.because.some((s) => s.includes('hospital')));
  assert.ok(silentHospital.missing);
  assert.ok(silentHospital.askWhom);
  assert.deepEqual(silentHospital.disagreement, []);

  const silentInsurer = decideTurn({ hospital: hospital(), insurer: { silent: true }, now: NOW });
  assert.equal(silentInsurer.turn, 'unclear');
  assert.equal(silentInsurer.clock, null);
  assert.ok(silentInsurer.because.some((s) => s.includes('insurer')));
  assert.ok(silentInsurer.missing);
  assert.ok(silentInsurer.askWhom);

  const bothSilent = decideTurn({ hospital: { silent: true }, insurer: { silent: true }, now: NOW });
  assert.equal(bothSilent.turn, 'unclear');
  assert.equal(bothSilent.stage, null);
  assert.ok(bothSilent.because.some((s) => s.toLowerCase().includes('neither')));
});

// ---------------------------------------------------------------------------
// Rule 2: admission stage, pre-auth not yet decided -> insurer, pre-auth clock.
// ---------------------------------------------------------------------------
test('rule 2: admission stage with preauth undecided -> insurer turn, pre-authorisation clock', () => {
  const requestedAt = NOW - 30 * 60 * 1000;
  const out = decideTurn({
    hospital: hospital({ stage: 'admission', preauth_requested_at: requestedAt }),
    insurer: insurer({ preauth_decided_at: null }),
    now: NOW,
  });
  assert.equal(out.turn, 'insurer');
  assert.equal(out.clock.name, 'pre-authorisation');
  assert.equal(out.clock.startedAt, requestedAt);
  assert.equal(out.clock.deadlineAt, requestedAt + HOUR);
  assert.equal(out.clock.msLeft, out.clock.deadlineAt - NOW);
  assert.equal(out.clock.breached, false);
  assert.ok(out.because.length > 0);

  // Past the one-hour deadline, the clock reports breached.
  const requestedLongAgo = NOW - 2 * HOUR;
  const breachedOut = decideTurn({
    hospital: hospital({ stage: 'admission', preauth_requested_at: requestedLongAgo }),
    insurer: insurer({ preauth_decided_at: null }),
    now: NOW,
  });
  assert.equal(breachedOut.clock.breached, true);
  assert.ok(breachedOut.clock.msLeft < 0);
});

// ---------------------------------------------------------------------------
// Rule 3: discharge authorised AND patient released -> cleared, nobody.
// ---------------------------------------------------------------------------
test('rule 3: discharge authorised and patient released -> stage cleared, turn nobody', () => {
  const out = decideTurn({
    hospital: hospital({ released_at: NOW - 1000 }),
    insurer: insurer({ discharge_authorized_at: NOW - 5000 }),
    now: NOW,
  });
  assert.equal(out.stage, 'cleared');
  assert.equal(out.turn, 'nobody');
  assert.equal(out.clock, null);
  assert.deepEqual(out.disagreement, []);
  assert.ok(out.because.length > 0);
});

// ---------------------------------------------------------------------------
// Rule 4: discharge authorised, patient NOT released -> hospital's turn.
// ---------------------------------------------------------------------------
test('rule 4: discharge authorised but patient not released -> hospital turn', () => {
  const out = decideTurn({
    hospital: hospital({ released_at: null }),
    insurer: insurer({ discharge_authorized_at: NOW - 5000 }),
    now: NOW,
  });
  assert.equal(out.turn, 'hospital');
  assert.equal(out.clock, null);
  assert.ok(out.because.length > 0);
});

// ---------------------------------------------------------------------------
// Rule 5: exactly one of the two discharge-request fields is set -> unclear,
// with a disagreement, naming neither side as at fault, in either direction.
// ---------------------------------------------------------------------------
test('rule 5: exactly one of sent/received set (either direction) -> unclear, disagreement', () => {
  const hospitalSentOnly = decideTurn({
    hospital: hospital({ discharge_request_sent_at: NOW - 1000 }),
    insurer: insurer({ discharge_request_received_at: null }),
    now: NOW,
  });
  assert.equal(hospitalSentOnly.turn, 'unclear');
  assert.deepEqual(hospitalSentOnly.disagreement, [
    'hospital.discharge_request_sent_at',
    'insurer.discharge_request_received_at',
  ]);
  assert.ok(hospitalSentOnly.missing);
  assert.ok(hospitalSentOnly.askWhom);
  assert.ok(hospitalSentOnly.because.length > 0);

  const insurerReceivedOnly = decideTurn({
    hospital: hospital({ discharge_request_sent_at: null }),
    insurer: insurer({ discharge_request_received_at: NOW - 1000 }),
    now: NOW,
  });
  assert.equal(insurerReceivedOnly.turn, 'unclear');
  assert.deepEqual(insurerReceivedOnly.disagreement, [
    'hospital.discharge_request_sent_at',
    'insurer.discharge_request_received_at',
  ]);
  assert.ok(insurerReceivedOnly.missing);
  assert.ok(insurerReceivedOnly.askWhom);
});

// ---------------------------------------------------------------------------
// Rule 6: insurer waiting on a hospital document -> hospital's turn, and the
// three-hour clock keeps being shown (never paused, never hidden).
// ---------------------------------------------------------------------------
test('rule 6: insurer waiting on hospital_document -> hospital turn, clock still runs', () => {
  const receivedAt = NOW - HOUR;
  const out = decideTurn({
    hospital: hospital({ discharge_request_sent_at: receivedAt - 5000 }),
    insurer: insurer({ discharge_request_received_at: receivedAt, waiting_for: 'hospital_document' }),
    now: NOW,
  });
  assert.equal(out.turn, 'hospital');
  assert.equal(out.clock.name, 'discharge');
  assert.equal(out.clock.startedAt, receivedAt);
  assert.equal(out.clock.deadlineAt, receivedAt + 3 * HOUR);
  assert.equal(out.clock.msLeft, out.clock.deadlineAt - NOW);
  assert.equal(out.clock.breached, false);
  assert.ok(out.because.some((s) => s.toLowerCase().includes('does not pause')));

  // If the insurer never actually received anything, the clock is still
  // shown (with nulls), it is just not started.
  const noReceivedAt = decideTurn({
    hospital: hospital({ discharge_request_sent_at: null }),
    insurer: insurer({ discharge_request_received_at: null, waiting_for: 'hospital_document' }),
    now: NOW,
  });
  assert.equal(noReceivedAt.turn, 'hospital');
  assert.deepEqual(noReceivedAt.clock, {
    name: 'discharge',
    startedAt: null,
    deadlineAt: null,
    msLeft: null,
    breached: false,
  });
});

// ---------------------------------------------------------------------------
// Rule 7: insurer waiting on a family document -> family's turn.
// ---------------------------------------------------------------------------
test('rule 7: insurer waiting on family_document -> family turn', () => {
  const out = decideTurn({
    hospital: hospital({
      discharge_request_sent_at: NOW - 2 * HOUR,
    }),
    insurer: insurer({
      discharge_request_received_at: NOW - HOUR,
      waiting_for: 'family_document',
    }),
    now: NOW,
  });
  assert.equal(out.turn, 'family');
  assert.equal(out.clock, null);
  assert.ok(out.because.length > 0);
});

// ---------------------------------------------------------------------------
// Rule 8: nothing sent, nothing received -> hospital's turn; the three-hour
// clock has not started (the product's "surprise" case).
// ---------------------------------------------------------------------------
test('rule 8: no discharge request sent or received yet -> hospital turn, clock not started', () => {
  const out = decideTurn({
    hospital: hospital({ discharge_request_sent_at: null }),
    insurer: insurer({ discharge_request_received_at: null, waiting_for: 'insurer_response' }),
    now: NOW,
  });
  assert.equal(out.turn, 'hospital');
  assert.deepEqual(out.clock, {
    name: 'discharge',
    startedAt: null,
    deadlineAt: null,
    msLeft: null,
    breached: false,
  });
  assert.ok(out.because.some((s) => s.toLowerCase().includes('has not started')));
});

// ---------------------------------------------------------------------------
// Rule 9: insurer has received the discharge request -> insurer's turn, with
// the running three-hour clock.
// ---------------------------------------------------------------------------
test('rule 9: insurer has received the discharge request -> insurer turn, 3h clock', () => {
  const receivedAt = NOW - HOUR;
  const out = decideTurn({
    hospital: hospital({ discharge_request_sent_at: receivedAt - 1000 }),
    insurer: insurer({ discharge_request_received_at: receivedAt, waiting_for: 'insurer_response' }),
    now: NOW,
  });
  assert.equal(out.turn, 'insurer');
  assert.equal(out.clock.name, 'discharge');
  assert.equal(out.clock.startedAt, receivedAt);
  assert.equal(out.clock.deadlineAt, receivedAt + 3 * HOUR);
  assert.equal(out.clock.msLeft, out.clock.deadlineAt - NOW);
  assert.equal(out.clock.breached, false);

  // Past the three-hour deadline, the clock reports breached.
  const longAgo = NOW - 4 * HOUR;
  const breachedOut = decideTurn({
    hospital: hospital({ discharge_request_sent_at: longAgo - 1000 }),
    insurer: insurer({ discharge_request_received_at: longAgo, waiting_for: 'insurer_response' }),
    now: NOW,
  });
  assert.equal(breachedOut.turn, 'insurer');
  assert.equal(breachedOut.clock.breached, true);
  assert.ok(breachedOut.clock.msLeft < 0);
});

// ---------------------------------------------------------------------------
// Rule 10: anything else -> unclear. With the schema's fields as given,
// rules 5, 8 and 9 are jointly exhaustive over every set/null combination of
// {hospital.discharge_request_sent_at, insurer.discharge_request_received_at}
// (exactly-one, both-null, both-set are the only three cases two nullable
// fields can be in), so no schema-valid (hospital, insurer) pair can ever
// fall through rules 1-9 to reach this default via decideTurn itself. It
// remains in the code as the rule chain's required defensive fallback, and
// decideTurn's own rule-10 branch calls exactly this function — so this test
// exercises rule 10's real implementation and its 'unclear' + missing/askWhom
// contract directly, since no live input can reach it through decideTurn.
// ---------------------------------------------------------------------------
test('rule 10: anything else -> unclear (defensive fallback)', () => {
  const out = buildFallbackUnclear(hospital({ stage: 'limbo' }));
  assert.equal(out.turn, 'unclear');
  assert.equal(out.stage, 'limbo');
  assert.equal(out.clock, null);
  assert.deepEqual(out.disagreement, []);
  assert.ok(out.missing);
  assert.ok(out.askWhom);
  assert.ok(out.because.length > 0);
});

// ---------------------------------------------------------------------------
// Midnight crossing: the clock must use epoch milliseconds throughout, so a
// deadline computed just before midnight lands correctly just after it.
// ---------------------------------------------------------------------------
test('midnight-crossing: msLeft stays correct and positive across the day boundary', () => {
  const receivedAt = Date.UTC(2026, 11, 24, 23, 40, 0);
  const now = Date.UTC(2026, 11, 25, 1, 10, 0);
  const out = decideTurn({
    hospital: hospital({ discharge_request_sent_at: receivedAt - 1000 }),
    insurer: insurer({ discharge_request_received_at: receivedAt, waiting_for: 'insurer_response' }),
    now,
  });
  assert.equal(out.turn, 'insurer');
  const expectedDeadline = receivedAt + 3 * HOUR; // Dec 25, 02:40 UTC
  assert.equal(out.clock.deadlineAt, expectedDeadline);
  assert.equal(out.clock.msLeft, 90 * 60 * 1000);
  assert.ok(out.clock.msLeft > 0);
  assert.equal(out.clock.breached, false);
});

// ---------------------------------------------------------------------------
// Malformed input: decideTurn throws rather than coercing a bad shape.
// ---------------------------------------------------------------------------
test('malformed input: decideTurn throws on a string, a missing field, and an extra field', () => {
  assert.throws(() => decideTurn({ hospital: 'nope', insurer: insurer(), now: NOW }), TypeError);

  const missingField = hospital();
  delete missingField.waiting_for;
  assert.throws(() => decideTurn({ hospital: missingField, insurer: insurer(), now: NOW }), TypeError);

  const extraField = { ...hospital(), extra_field: 'surprise' };
  assert.throws(() => decideTurn({ hospital: extraField, insurer: insurer(), now: NOW }), TypeError);

  const missingInsurerField = insurer();
  delete missingInsurerField.preauth_decided_at;
  assert.throws(() => decideTurn({ hospital: hospital(), insurer: missingInsurerField, now: NOW }), TypeError);

  const extraInsurerField = { ...insurer(), extra_field: 'surprise' };
  assert.throws(() => decideTurn({ hospital: hospital(), insurer: extraInsurerField, now: NOW }), TypeError);
});

// ---------------------------------------------------------------------------
// Both set, sent before received, is normal -- not a conflict. Rule 5 must
// NOT fire; the case falls through to rule 9.
// ---------------------------------------------------------------------------
test('sent earlier than received is normal, not a conflict -> falls through to rule 9', () => {
  const sentAt = NOW - 2 * HOUR;
  const receivedAt = NOW - HOUR;
  const out = decideTurn({
    hospital: hospital({ discharge_request_sent_at: sentAt }),
    insurer: insurer({ discharge_request_received_at: receivedAt, waiting_for: 'insurer_response' }),
    now: NOW,
  });
  assert.equal(out.turn, 'insurer');
  assert.deepEqual(out.disagreement, []);
  assert.equal(out.clock.startedAt, receivedAt);
});
