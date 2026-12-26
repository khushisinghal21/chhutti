// Chhutti referee — a pure decision function.
//
// decideTurn({ hospital, insurer, now, rules }) decides whose turn it is to
// act next on a stuck cashless-hospital-discharge claim. It does NO network
// I/O and makes NO model call: it is a plain, synchronous, deterministic
// function of its four inputs. Every timestamp is epoch milliseconds, and
// "now" is the only source of "current time" the function ever consults.
//
// `rules` is the India rules file (packages/referee/rules/in.json), parsed
// by the caller and passed in as plain data — decideTurn loads no file
// itself. Every caller (the site action, these tests, the evaluation
// harness) must load and pass the SAME file, so a time limit or a paragraph
// number is written in exactly one place. A missing or malformed `rules`
// throws; there is no fallback to a guessed limit (CHHUTTI_SPEC.md v1.4 S3.4).
//
// The rules are applied in a fixed order (see RULE_ORDER below the code),
// stopping at the first one that matches. Schema validation happens before
// any rule is evaluated: a hospital/insurer value that is not shaped exactly
// like the fixed schemas below (or the { silent: true } marker) is rejected
// by throwing — it is never coerced or guessed at.

const WAITING_FOR_VALUES = Object.freeze([
  'hospital_document',
  'insurer_response',
  'family_document',
  null,
]);

const HOSPITAL_FIELDS = Object.freeze([
  'claim_no',
  'stage',
  'preauth_requested_at',
  'discharge_request_sent_at',
  'released_at',
  'waiting_for',
]);

const INSURER_FIELDS = Object.freeze([
  'claim_no',
  'preauth_decided_at',
  'discharge_request_received_at',
  'discharge_authorized_at',
  'waiting_for',
]);

// ---------------------------------------------------------------------------
// Rules-file validation — runs BEFORE any rule, same as the hospital/insurer
// schema checks below. No fallback to a guessed limit (change 14).
// ---------------------------------------------------------------------------

function isPositiveFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function validateRules(rules) {
  if (!isPlainObject(rules) || !isPlainObject(rules.rules)) {
    throw new TypeError(
      'rules must be the parsed contents of packages/referee/rules/in.json (an object with a "rules" object), not: ' +
        describe(rules)
    );
  }
  for (const id of ['admission_preauth', 'discharge_authorization']) {
    const entry = rules.rules[id];
    if (!isPlainObject(entry) || !isPositiveFiniteNumber(entry.limit_minutes)) {
      throw new TypeError(
        `rules.rules.${id}.limit_minutes must be a positive number of minutes. ` +
          'Load packages/referee/rules/in.json and pass it unchanged — decideTurn never guesses a limit.'
      );
    }
  }
  return {
    preauthLimitMs: rules.rules.admission_preauth.limit_minutes * 60 * 1000,
    dischargeLimitMs: rules.rules.discharge_authorization.limit_minutes * 60 * 1000,
  };
}

// ---------------------------------------------------------------------------
// Schema validation — runs BEFORE any rule, and throws on anything that does
// not conform. A malformed reply is never coerced into a guess.
// ---------------------------------------------------------------------------

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isEpochMsOrNull(value) {
  return value === null || (typeof value === 'number' && Number.isFinite(value));
}

function isSilentMarker(value) {
  return isPlainObject(value) && Object.keys(value).length === 1 && value.silent === true;
}

function assertExactSchema(label, value, fields) {
  if (!isPlainObject(value)) {
    throw new TypeError(
      `${label} must be a plain object matching the ${label} schema, or { silent: true }. Got: ${describe(value)}.`
    );
  }
  for (const field of fields) {
    if (!(field in value)) {
      throw new TypeError(`${label} is missing required field "${field}".`);
    }
  }
  for (const key of Object.keys(value)) {
    if (!fields.includes(key)) {
      throw new TypeError(`${label} has an unexpected field "${key}" that is outside its schema.`);
    }
  }
}

function describe(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'an array';
  return typeof value;
}

function assertWaitingFor(label, value) {
  if (!WAITING_FOR_VALUES.includes(value)) {
    throw new TypeError(
      `${label}.waiting_for must be one of "hospital_document", "insurer_response", "family_document" or null. Got: ${JSON.stringify(value)}.`
    );
  }
}

function assertClaimNo(label, value) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new TypeError(`${label}.claim_no must be a non-empty string.`);
  }
}

function assertTimestampFields(label, value, fields) {
  for (const field of fields) {
    if (!isEpochMsOrNull(value[field])) {
      throw new TypeError(`${label}.${field} must be an epoch-millisecond number or null.`);
    }
  }
}

/** Validates+normalizes the hospital side. Throws on anything malformed. */
function validateHospital(hospital) {
  if (isSilentMarker(hospital)) return { silent: true };
  assertExactSchema('hospital', hospital, HOSPITAL_FIELDS);
  assertClaimNo('hospital', hospital.claim_no);
  if (typeof hospital.stage !== 'string' || hospital.stage.length === 0) {
    throw new TypeError('hospital.stage must be a non-empty string.');
  }
  assertTimestampFields('hospital', hospital, [
    'preauth_requested_at',
    'discharge_request_sent_at',
    'released_at',
  ]);
  assertWaitingFor('hospital', hospital.waiting_for);
  return { ...hospital, silent: false };
}

/** Validates+normalizes the insurer side. Throws on anything malformed. */
function validateInsurer(insurer) {
  if (isSilentMarker(insurer)) return { silent: true };
  assertExactSchema('insurer', insurer, INSURER_FIELDS);
  assertClaimNo('insurer', insurer.claim_no);
  assertTimestampFields('insurer', insurer, [
    'preauth_decided_at',
    'discharge_request_received_at',
    'discharge_authorized_at',
  ]);
  assertWaitingFor('insurer', insurer.waiting_for);
  return { ...insurer, silent: false };
}

function validateNow(now) {
  if (typeof now !== 'number' || !Number.isFinite(now)) {
    throw new TypeError('now must be an epoch-millisecond number.');
  }
}

// ---------------------------------------------------------------------------
// Small shared builders, so every rule returns the same shape.
// ---------------------------------------------------------------------------

function buildClock(name, startedAt, durationMs, now) {
  if (startedAt === null) {
    return { name, startedAt: null, deadlineAt: null, msLeft: null, breached: false };
  }
  const deadlineAt = startedAt + durationMs;
  return { name, startedAt, deadlineAt, msLeft: deadlineAt - now, breached: now > deadlineAt };
}

// A clock that has started and not yet breached is the "running normally" state
// (rules 2, 6, 9's non-breached branch -- the only shapes where this is ever true: a
// clock that hasn't started yet, like rule 8's, or has no clock at all, like rules 4,
// 5 and 7, is a different situation and gets no such sentence; a breached clock
// already states plainly that the deadline has passed, which is NOT reassuring).
// Stated once here, not duplicated at each rule's own call site, so a worried family
// reading an ordinary in-progress case (CHHUTTI_SPEC.md v1.5 S3.4, plan Task 9 Step 3 --
// e.g. CH-1023) is told plainly that nothing has gone wrong yet, not just whose turn it
// is with no further context.
const RUNNING_NORMALLY_SENTENCE = 'This is normal: the clock is running as expected, and nothing has gone wrong yet.';

function result({ ruleId, stage, turn, clock, disagreement, because, missing, askWhom }) {
  const runningNormally = !!clock && clock.startedAt !== null && !clock.breached;
  return {
    // Which of the 10 rules in CHHUTTI_SPEC.md v1.5 S3.4 produced this result. Added
    // so a caller (specifically, the Hindi/Hinglish localization in sites/family/
    // translations.js) can reconstruct an equivalent-meaning sentence in another
    // language without re-deriving which rule fired from the other fields -- in at
    // least one real case (rule 6 with no document yet received, vs. rule 8) the
    // rest of this shape is genuinely identical and cannot be told apart otherwise.
    // Purely additive: nothing above reads or branches on it, so this does not loosen
    // decideTurn's own strictness.
    ruleId,
    stage: stage ?? null,
    turn,
    clock: clock ?? null,
    disagreement: disagreement ?? [],
    because: runningNormally ? [...because, RUNNING_NORMALLY_SENTENCE] : because,
    missing: missing ?? null,
    askWhom: askWhom ?? null,
  };
}

/** The stage the referee reports, pass-through from the hospital's own
 * report unless a rule overrides it (only rule 3 does, to 'cleared'). */
function baseStage(hospital) {
  return hospital.silent ? null : hospital.stage;
}

// ---------------------------------------------------------------------------
// Rule 10's fallback. It is exported, deliberately, for direct testing: with
// the schema's fields as given, rules 5, 8 and 9 between them already cover
// every possible combination of
// {hospital.discharge_request_sent_at, insurer.discharge_request_received_at}
// being set/null (exactly-one, both-null, both-set are the only three cases
// for two independent nullable fields), so no schema-valid input can ever
// fall all the way through rules 1-9 to reach this branch via decideTurn.
// It stays in the code as the chain's required defensive default — the same
// function decideTurn's own fallback calls — and is exported so that
// contract (turn 'unclear', with a missing fact and who to ask) can still be
// exercised directly by a test, since no live input can exercise it through
// decideTurn itself.
// ---------------------------------------------------------------------------

export function buildFallbackUnclear(hospital) {
  return result({
    ruleId: 'fallback',
    stage: baseStage(hospital),
    turn: 'unclear',
    clock: null,
    disagreement: [],
    because: [
      "None of the referee's rules matched this claim's current facts.",
      'This claim needs a human to look at it by hand.',
    ],
    missing: 'A rule that covers this exact combination of facts.',
    askWhom: 'Ask the Chhutti team to extend the referee rules.',
  });
}

// ---------------------------------------------------------------------------
// The referee itself.
// ---------------------------------------------------------------------------

export function decideTurn({ hospital, insurer, now, rules }) {
  validateNow(now);
  const { preauthLimitMs, dischargeLimitMs } = validateRules(rules);
  const h = validateHospital(hospital);
  const i = validateInsurer(insurer);

  // Rule 1: a silent desk.
  if (h.silent || i.silent) {
    const silentSides = [];
    if (h.silent) silentSides.push('hospital');
    if (i.silent) silentSides.push('insurer');
    const both = silentSides.length === 2;
    const side = silentSides[0];
    return result({
      ruleId: 'silent',
      stage: h.silent ? null : h.stage,
      turn: 'unclear',
      clock: null,
      because: both
        ? [
            'Neither the hospital desk nor the insurer desk has answered about this claim.',
            "We can't say whose turn it is until one of them responds.",
          ]
        : [
            `The ${side} desk has not answered about this claim.`,
            `We can't say whose turn it is until the ${side} desk responds.`,
          ],
      missing: both
        ? 'Which desk — hospital or insurer — will respond first.'
        : `A response from the ${side} desk.`,
      askWhom: both
        ? 'Ask both the hospital and the insurer for an update on this claim.'
        : `Ask the ${side} desk for an update on this claim.`,
    });
  }

  // Rule 2: pre-authorisation is still pending while the hospital is at admission.
  if (h.stage === 'admission' && i.preauth_decided_at === null) {
    return result({
      ruleId: 'admission_open',
      stage: baseStage(h),
      turn: 'insurer',
      clock: buildClock('pre-authorisation', h.preauth_requested_at, preauthLimitMs, now),
      because: [
        'The hospital has asked for pre-authorisation for this admission.',
        "The insurer has not yet decided on it, so it is the insurer's turn.",
      ],
    });
  }

  // Rule 3: discharge authorised and the patient has been released — done.
  if (i.discharge_authorized_at !== null && h.released_at !== null) {
    return result({
      ruleId: 'cleared',
      stage: 'cleared',
      turn: 'nobody',
      clock: null,
      because: [
        'The insurer has authorised the discharge.',
        'The hospital has released the patient.',
        'This claim is fully cleared — nobody needs to act.',
      ],
    });
  }

  // Rule 4: discharge authorised, patient not released yet.
  if (i.discharge_authorized_at !== null && h.released_at === null) {
    return result({
      ruleId: 'authorised_not_released',
      stage: baseStage(h),
      turn: 'hospital',
      clock: null,
      because: [
        'The insurer has authorised the discharge.',
        "The hospital has not released the patient yet, so it is the hospital's turn to do that.",
      ],
    });
  }

  // Rule 5: the two sides disagree about whether the discharge request was
  // sent/received (exactly one of the two fields is set). Both set is NOT a
  // conflict — that falls through to rule 9.
  const sentSet = h.discharge_request_sent_at !== null;
  const receivedSet = i.discharge_request_received_at !== null;
  if (sentSet !== receivedSet) {
    const because = sentSet
      ? [
          'The hospital says it sent the discharge request.',
          'The insurer says it has not received that request.',
          "We can't say whose turn it is until this is sorted out.",
        ]
      : [
          'The insurer says it received a discharge request.',
          'The hospital says it has not sent one yet.',
          "We can't say whose turn it is until this is sorted out.",
        ];
    const missing = sentSet
      ? "Whether the insurer actually received the discharge request the hospital says it sent."
      : "Whether the hospital actually sent the discharge request the insurer says it received.";
    const askWhom = sentSet
      ? "Ask the insurer to check for the hospital's discharge request."
      : 'Ask the hospital to confirm whether it sent the discharge request.';
    return result({
      ruleId: 'conflict',
      stage: baseStage(h),
      turn: 'unclear',
      clock: null,
      disagreement: ['hospital.discharge_request_sent_at', 'insurer.discharge_request_received_at'],
      because,
      missing,
      askWhom,
    });
  }

  // Rule 6: insurer is waiting on a document from the hospital. We state only
  // when the three-hour clock began and when it ends — never whether waiting
  // on a document pauses it, in either direction: the circular does not say,
  // and neither does Chhutti (CHHUTTI_SPEC.md v1.4 S3.4, "wrong sentence, rule 6").
  if (i.waiting_for === 'hospital_document') {
    const clock = buildClock('discharge', i.discharge_request_received_at, dischargeLimitMs, now);
    const because = [
      'The insurer is waiting on a document from the hospital.',
      "It is the hospital's turn to provide it.",
    ];
    if (clock.startedAt !== null) {
      because.push(
        `The three-hour discharge clock began when the insurer received the request, at ${new Date(clock.startedAt).toISOString()}, and ends at ${new Date(clock.deadlineAt).toISOString()}.`
      );
    }
    return result({ ruleId: 'waiting_hospital', stage: baseStage(h), turn: 'hospital', clock, because });
  }

  // Rule 7: insurer is waiting on a document from the family.
  if (i.waiting_for === 'family_document') {
    return result({
      ruleId: 'waiting_family',
      stage: baseStage(h),
      turn: 'family',
      clock: null,
      because: [
        'The insurer is waiting on a document from the family.',
        "It is the family's turn to provide it.",
      ],
    });
  }

  // Rule 8: neither side has even started the discharge conversation.
  if (!sentSet && !receivedSet) {
    return result({
      ruleId: 'surprise',
      stage: baseStage(h),
      turn: 'hospital',
      clock: { name: 'discharge', startedAt: null, deadlineAt: null, msLeft: null, breached: false },
      because: [
        'The hospital has not sent a discharge request yet.',
        'The insurer has not received anything either.',
        "It is the hospital's turn to send the discharge request.",
        'The three-hour clock has not started yet.',
      ],
    });
  }

  // Rule 9: the insurer has the discharge request. Once the clock has run
  // out, "respond before it runs out" is simply false — use a different,
  // breach-aware sentence (CHHUTTI_SPEC.md v1.4 S3.4, "wrong sentence, rule 9").
  if (i.discharge_request_received_at !== null) {
    const clock = buildClock('discharge', i.discharge_request_received_at, dischargeLimitMs, now);
    const because = ["The insurer has received the hospital's discharge request."];
    because.push(
      clock.breached
        ? "It is the insurer's turn, and the three-hour clock has already run out."
        : "It is the insurer's turn to respond before the three-hour clock runs out."
    );
    return result({ ruleId: 'insurer_processing', stage: baseStage(h), turn: 'insurer', clock, because });
  }

  // Rule 10: anything else.
  return buildFallbackUnclear(h);
}
