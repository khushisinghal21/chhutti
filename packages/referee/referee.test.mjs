import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { decideTurn, buildFallbackUnclear } from './referee.mjs';

// The India rules file, loaded once and passed unchanged to every call below
// -- decideTurn loads no file itself (CHHUTTI_SPEC.md v1.4 S3.4, change 14).
// Every other caller (the site action, the evaluation harness) must load and
// pass this exact same file, so a time limit or a paragraph number is
// written in one place only.
const RULES_PATH = fileURLToPath(new URL('./rules/in.json', import.meta.url));
const RULES = JSON.parse(readFileSync(RULES_PATH, 'utf8'));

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

function decide(hospitalArg, insurerArg, now, rulesArg = RULES) {
  return decideTurn({ hospital: hospitalArg, insurer: insurerArg, now, rules: rulesArg });
}

// ---------------------------------------------------------------------------
// Rule 1: a silent desk -> unclear, no clock.
// ---------------------------------------------------------------------------
test('rule 1: a silent desk means unclear, with no clock', () => {
  const silentHospital = decide({ silent: true }, insurer(), NOW);
  assert.equal(silentHospital.turn, 'unclear');
  assert.equal(silentHospital.ruleId, 'silent');
  assert.equal(silentHospital.clock, null);
  assert.ok(silentHospital.because.some((s) => s.includes('hospital')));
  assert.ok(silentHospital.missing);
  assert.ok(silentHospital.askWhom);
  assert.deepEqual(silentHospital.disagreement, []);

  const silentInsurer = decide(hospital(), { silent: true }, NOW);
  assert.equal(silentInsurer.turn, 'unclear');
  assert.equal(silentInsurer.ruleId, 'silent');
  assert.equal(silentInsurer.clock, null);
  assert.ok(silentInsurer.because.some((s) => s.includes('insurer')));
  assert.ok(silentInsurer.missing);
  assert.ok(silentInsurer.askWhom);

  const bothSilent = decide({ silent: true }, { silent: true }, NOW);
  assert.equal(bothSilent.turn, 'unclear');
  assert.equal(bothSilent.ruleId, 'silent');
  assert.equal(bothSilent.stage, null);
  assert.ok(bothSilent.because.some((s) => s.toLowerCase().includes('neither')));
});

// ---------------------------------------------------------------------------
// Rule 2: admission stage, pre-auth not yet decided -> insurer, pre-auth
// clock, with its limit read from rules.rules.admission_preauth.limit_minutes
// (60, in packages/referee/rules/in.json) -- not a hardcoded constant.
// ---------------------------------------------------------------------------
test('rule 2: admission stage with preauth undecided -> insurer turn, pre-authorisation clock', () => {
  const requestedAt = NOW - 30 * 60 * 1000;
  const out = decide(
    hospital({ stage: 'admission', preauth_requested_at: requestedAt }),
    insurer({ preauth_decided_at: null }),
    NOW
  );
  assert.equal(out.turn, 'insurer');
  assert.equal(out.ruleId, 'admission_open');
  assert.equal(out.clock.name, 'pre-authorisation');
  assert.equal(out.clock.startedAt, requestedAt);
  assert.equal(out.clock.deadlineAt, requestedAt + HOUR);
  assert.equal(out.clock.msLeft, out.clock.deadlineAt - NOW);
  assert.equal(out.clock.breached, false);
  assert.ok(out.because.length > 0);

  // Past the one-hour deadline, the clock reports breached.
  const requestedLongAgo = NOW - 2 * HOUR;
  const breachedOut = decide(
    hospital({ stage: 'admission', preauth_requested_at: requestedLongAgo }),
    insurer({ preauth_decided_at: null }),
    NOW
  );
  assert.equal(breachedOut.clock.breached, true);
  assert.ok(breachedOut.clock.msLeft < 0);
});

// ---------------------------------------------------------------------------
// Rule 3: discharge authorised AND patient released -> cleared, nobody.
// ---------------------------------------------------------------------------
test('rule 3: discharge authorised and patient released -> stage cleared, turn nobody', () => {
  const out = decide(
    hospital({ released_at: NOW - 1000 }),
    insurer({ discharge_authorized_at: NOW - 5000 }),
    NOW
  );
  assert.equal(out.stage, 'cleared');
  assert.equal(out.ruleId, 'cleared');
  assert.equal(out.turn, 'nobody');
  assert.equal(out.clock, null);
  assert.deepEqual(out.disagreement, []);
  assert.ok(out.because.length > 0);
});

// ---------------------------------------------------------------------------
// Rule 4: discharge authorised, patient NOT released -> hospital's turn.
// ---------------------------------------------------------------------------
test('rule 4: discharge authorised but patient not released -> hospital turn', () => {
  const out = decide(
    hospital({ released_at: null }),
    insurer({ discharge_authorized_at: NOW - 5000 }),
    NOW
  );
  assert.equal(out.turn, 'hospital');
  assert.equal(out.ruleId, 'authorised_not_released');
  assert.equal(out.clock, null);
  assert.ok(out.because.length > 0);
});

// ---------------------------------------------------------------------------
// Rule 5: exactly one of the two discharge-request fields is set -> unclear,
// with a disagreement, naming neither side as at fault, in either direction.
// ---------------------------------------------------------------------------
test('rule 5: exactly one of sent/received set (either direction) -> unclear, disagreement', () => {
  const hospitalSentOnly = decide(
    hospital({ discharge_request_sent_at: NOW - 1000 }),
    insurer({ discharge_request_received_at: null }),
    NOW
  );
  assert.equal(hospitalSentOnly.turn, 'unclear');
  assert.equal(hospitalSentOnly.ruleId, 'conflict');
  assert.deepEqual(hospitalSentOnly.disagreement, [
    'hospital.discharge_request_sent_at',
    'insurer.discharge_request_received_at',
  ]);
  assert.ok(hospitalSentOnly.missing);
  assert.ok(hospitalSentOnly.askWhom);
  assert.ok(hospitalSentOnly.because.length > 0);

  const insurerReceivedOnly = decide(
    hospital({ discharge_request_sent_at: null }),
    insurer({ discharge_request_received_at: NOW - 1000 }),
    NOW
  );
  assert.equal(insurerReceivedOnly.turn, 'unclear');
  assert.equal(insurerReceivedOnly.ruleId, 'conflict');
  assert.deepEqual(insurerReceivedOnly.disagreement, [
    'hospital.discharge_request_sent_at',
    'insurer.discharge_request_received_at',
  ]);
  assert.ok(insurerReceivedOnly.missing);
  assert.ok(insurerReceivedOnly.askWhom);
});

// ---------------------------------------------------------------------------
// Rule 6: insurer waiting on a hospital document -> hospital's turn. The
// three-hour clock is still shown, computed from rules.json's limit -- but
// `because` states only when it began and ends, never a pause claim in
// either direction (CHHUTTI_SPEC.md v1.4 S3.4, "unsupported sentence, rule 6").
// ---------------------------------------------------------------------------
test('rule 6: insurer waiting on hospital_document -> hospital turn, clock still shown, no pause claim', () => {
  const receivedAt = NOW - HOUR;
  const out = decide(
    hospital({ discharge_request_sent_at: receivedAt - 5000 }),
    insurer({ discharge_request_received_at: receivedAt, waiting_for: 'hospital_document' }),
    NOW
  );
  assert.equal(out.turn, 'hospital');
  assert.equal(out.ruleId, 'waiting_hospital');
  assert.equal(out.clock.name, 'discharge');
  assert.equal(out.clock.startedAt, receivedAt);
  assert.equal(out.clock.deadlineAt, receivedAt + 3 * HOUR);
  assert.equal(out.clock.msLeft, out.clock.deadlineAt - NOW);
  assert.equal(out.clock.breached, false);
  const text = out.because.join(' ').toLowerCase();
  assert.ok(!text.includes('does not pause'), 'must not claim the clock does not pause');
  assert.ok(!text.includes('pauses'), 'must not claim the clock pauses either');
  assert.ok(text.includes('began'));
  assert.ok(text.includes('ends'));

  // If the insurer never actually received anything, the clock is still
  // shown (with nulls), it is just not started -- and there is nothing to
  // say it "began" or "ends", so that sentence is correctly omitted.
  const noReceivedAt = decide(
    hospital({ discharge_request_sent_at: null }),
    insurer({ discharge_request_received_at: null, waiting_for: 'hospital_document' }),
    NOW
  );
  assert.equal(noReceivedAt.turn, 'hospital');
  assert.equal(noReceivedAt.ruleId, 'waiting_hospital');
  assert.deepEqual(noReceivedAt.clock, {
    name: 'discharge',
    startedAt: null,
    deadlineAt: null,
    msLeft: null,
    breached: false,
  });
  assert.ok(!noReceivedAt.because.join(' ').toLowerCase().includes('began'));
});

// ---------------------------------------------------------------------------
// Rule 7: insurer waiting on a family document -> family's turn.
// ---------------------------------------------------------------------------
test('rule 7: insurer waiting on family_document -> family turn', () => {
  const out = decide(
    hospital({ discharge_request_sent_at: NOW - 2 * HOUR }),
    insurer({ discharge_request_received_at: NOW - HOUR, waiting_for: 'family_document' }),
    NOW
  );
  assert.equal(out.turn, 'family');
  assert.equal(out.ruleId, 'waiting_family');
  assert.equal(out.clock, null);
  assert.ok(out.because.length > 0);
});

// ---------------------------------------------------------------------------
// Rule 8: nothing sent, nothing received -> hospital's turn; the three-hour
// clock has not started (the product's "surprise" case).
// ---------------------------------------------------------------------------
test('rule 8: no discharge request sent or received yet -> hospital turn, clock not started', () => {
  const out = decide(
    hospital({ discharge_request_sent_at: null }),
    insurer({ discharge_request_received_at: null, waiting_for: 'insurer_response' }),
    NOW
  );
  assert.equal(out.turn, 'hospital');
  assert.equal(out.ruleId, 'surprise');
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
// the running three-hour clock, and a sentence that is honest about whether
// the clock has already run out (CHHUTTI_SPEC.md v1.4 S3.4, "wrong sentence,
// rule 9").
// ---------------------------------------------------------------------------
test('rule 9: insurer has received the discharge request -> insurer turn, 3h clock, breach-aware sentence', () => {
  const receivedAt = NOW - HOUR;
  const out = decide(
    hospital({ discharge_request_sent_at: receivedAt - 1000 }),
    insurer({ discharge_request_received_at: receivedAt, waiting_for: 'insurer_response' }),
    NOW
  );
  assert.equal(out.turn, 'insurer');
  assert.equal(out.ruleId, 'insurer_processing');
  assert.equal(out.clock.name, 'discharge');
  assert.equal(out.clock.startedAt, receivedAt);
  assert.equal(out.clock.deadlineAt, receivedAt + 3 * HOUR);
  assert.equal(out.clock.msLeft, out.clock.deadlineAt - NOW);
  assert.equal(out.clock.breached, false);
  assert.ok(out.because.some((s) => s.toLowerCase().includes('before the three-hour clock runs out')));

  // Past the three-hour deadline, the clock reports breached, and the
  // sentence must no longer say "before it runs out" -- that would now be
  // false, since it already has.
  const longAgo = NOW - 4 * HOUR;
  const breachedOut = decide(
    hospital({ discharge_request_sent_at: longAgo - 1000 }),
    insurer({ discharge_request_received_at: longAgo, waiting_for: 'insurer_response' }),
    NOW
  );
  assert.equal(breachedOut.turn, 'insurer');
  assert.equal(breachedOut.ruleId, 'insurer_processing');
  assert.equal(breachedOut.clock.breached, true);
  assert.ok(breachedOut.clock.msLeft < 0);
  const breachedText = breachedOut.because.join(' ').toLowerCase();
  assert.ok(!breachedText.includes('before the three-hour clock runs out'), 'must not claim the clock has not run out when it has');
  assert.ok(breachedText.includes('already run out'));
});

// ---------------------------------------------------------------------------
// Rule 10: anything else -> unclear. With the schema's fields as given,
// rules 5, 8 and 9 are jointly exhaustive over every set/null combination of
// {hospital.discharge_request_sent_at, insurer.discharge_request_received_at}
// (exactly-one, both-null, both-set are the only three cases two nullable
// fields can be in), so no schema-valid (hospital, insurer) pair can ever
// fall through rules 1-9 to reach this default via decideTurn itself. It
// remains in the code as the rule chain's required defensive fallback, and
// decideTurn's own rule-10 branch calls exactly this function -- so this test
// exercises rule 10's real implementation and its 'unclear' + missing/askWhom
// contract directly, since no live input can reach it through decideTurn.
// ---------------------------------------------------------------------------
test('rule 10: anything else -> unclear (defensive fallback)', () => {
  const out = buildFallbackUnclear(hospital({ stage: 'limbo' }));
  assert.equal(out.turn, 'unclear');
  assert.equal(out.ruleId, 'fallback');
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
  const out = decide(
    hospital({ discharge_request_sent_at: receivedAt - 1000 }),
    insurer({ discharge_request_received_at: receivedAt, waiting_for: 'insurer_response' }),
    now
  );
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
  assert.throws(() => decide('nope', insurer(), NOW), TypeError);

  const missingField = hospital();
  delete missingField.waiting_for;
  assert.throws(() => decide(missingField, insurer(), NOW), TypeError);

  const extraField = { ...hospital(), extra_field: 'surprise' };
  assert.throws(() => decide(extraField, insurer(), NOW), TypeError);

  const missingInsurerField = insurer();
  delete missingInsurerField.preauth_decided_at;
  assert.throws(() => decide(hospital(), missingInsurerField, NOW), TypeError);

  const extraInsurerField = { ...insurer(), extra_field: 'surprise' };
  assert.throws(() => decide(hospital(), extraInsurerField, NOW), TypeError);
});

// ---------------------------------------------------------------------------
// Both set, sent before received, is normal -- not a conflict. Rule 5 must
// NOT fire; the case falls through to rule 9.
// ---------------------------------------------------------------------------
test('sent earlier than received is normal, not a conflict -> falls through to rule 9', () => {
  const sentAt = NOW - 2 * HOUR;
  const receivedAt = NOW - HOUR;
  const out = decide(
    hospital({ discharge_request_sent_at: sentAt }),
    insurer({ discharge_request_received_at: receivedAt, waiting_for: 'insurer_response' }),
    NOW
  );
  assert.equal(out.turn, 'insurer');
  assert.deepEqual(out.disagreement, []);
  assert.equal(out.clock.startedAt, receivedAt);
});

// ---------------------------------------------------------------------------
// Change 14: the limits are read from the rules file, not hardcoded. A test
// copy with a different limit_minutes must move the deadline by exactly that
// much -- proving decideTurn truly reads the number, rather than having its
// own constant that happens to match packages/referee/rules/in.json's.
// ---------------------------------------------------------------------------
test('change 14: changing limit_minutes in a test copy of the rules moves the deadline', () => {
  const receivedAt = NOW - HOUR;
  const base = insurer({ discharge_request_received_at: receivedAt, waiting_for: 'insurer_response' });
  const h = hospital({ discharge_request_sent_at: receivedAt - 1000 });

  const withRealRules = decide(h, base, NOW, RULES);
  assert.equal(withRealRules.clock.deadlineAt, receivedAt + 3 * HOUR);

  const customRules = JSON.parse(JSON.stringify(RULES));
  customRules.rules.discharge_authorization.limit_minutes = 45; // not 180
  const withCustomRules = decide(h, base, NOW, customRules);
  assert.equal(withCustomRules.clock.deadlineAt, receivedAt + 45 * 60 * 1000);
  assert.notEqual(withCustomRules.clock.deadlineAt, withRealRules.clock.deadlineAt);

  // The same proof for the one-hour pre-authorisation clock.
  const admissionHospital = hospital({ stage: 'admission', preauth_requested_at: NOW - 10 * 60 * 1000 });
  const admissionInsurer = insurer({ preauth_decided_at: null });
  const preauthReal = decide(admissionHospital, admissionInsurer, NOW, RULES);
  customRules.rules.admission_preauth.limit_minutes = 15; // not 60
  const preauthCustom = decide(admissionHospital, admissionInsurer, NOW, customRules);
  assert.notEqual(preauthCustom.clock.deadlineAt, preauthReal.clock.deadlineAt);
  assert.equal(preauthCustom.clock.deadlineAt, admissionHospital.preauth_requested_at + 15 * 60 * 1000);
});

// ---------------------------------------------------------------------------
// Change 14: a missing or invalid rules object throws -- there is no
// fallback to a guessed limit, ever.
// ---------------------------------------------------------------------------
test('change 14: a missing or invalid rules object throws, never falls back to a guess', () => {
  assert.throws(() => decideTurn({ hospital: hospital(), insurer: insurer(), now: NOW }), TypeError, 'rules key omitted entirely');
  // decide()'s rulesArg default (= RULES) would silently substitute a valid
  // rules object for an explicit `undefined` fourth argument, since that is
  // exactly when a JS default parameter applies -- so this case is tested
  // through decideTurn directly, not through the decide() helper, the same
  // way the line above is.
  assert.throws(() => decideTurn({ hospital: hospital(), insurer: insurer(), now: NOW, rules: undefined }), TypeError, 'rules explicitly undefined');
  assert.throws(() => decide(hospital(), insurer(), NOW, {}), TypeError, 'rules with no "rules" key');
  assert.throws(() => decide(hospital(), insurer(), NOW, { rules: {} }), TypeError, 'rules missing both entries');

  const missingDischarge = JSON.parse(JSON.stringify(RULES));
  delete missingDischarge.rules.discharge_authorization;
  assert.throws(() => decide(hospital(), insurer(), NOW, missingDischarge), TypeError, 'rules missing discharge_authorization');

  const nonNumericLimit = JSON.parse(JSON.stringify(RULES));
  nonNumericLimit.rules.admission_preauth.limit_minutes = 'sixty';
  assert.throws(() => decide(hospital(), insurer(), NOW, nonNumericLimit), TypeError, 'limit_minutes must be a number');

  const zeroLimit = JSON.parse(JSON.stringify(RULES));
  zeroLimit.rules.discharge_authorization.limit_minutes = 0;
  assert.throws(() => decide(hospital(), insurer(), NOW, zeroLimit), TypeError, 'limit_minutes must be positive');
});
