#!/usr/bin/env node
// Builds eval/cases.json: 30 hand-curated cases, each with a COMMITTED correct answer
// and one-line reason, written and reviewed before any of the four arms runs (plan
// Task 12 Step 1) -- so no arm's own output could ever have shaped what "correct"
// means for a given case.
//
// Same "<field>_minutes_ago" convention as sites/hospital/data/hospital-cases.json
// and sites/insurer/data/insurer-cases.json, for the same reason: a case's clock
// state must never drift with real time. eval/run.mjs converts to wire format at
// whatever instant it actually runs, exactly like read-status.js does for the real
// desks.
//
// Every case is reachable through decideTurn's own schema as real wire data from two
// desks -- there is deliberately no "silent desk" case here, because silence is a
// connectivity failure (a bridge timing out), not something a desk's own data file
// can express; that path is already covered by Task 11's real-browser checks and
// compute-turn.test.mjs. Rule 10 (the defensive fallback) is likewise unreachable by
// any schema-valid input, per referee.mjs's own comment -- not something a real case
// file could exercise either.
//
// Rule order matters: decideTurn checks rules 2-9 in a fixed sequence, so each case
// below is built to land on its INTENDED rule without accidentally satisfying an
// earlier one (e.g. a "waiting_hospital" case needs discharge_request_sent_at and
// discharge_request_received_at either both set or both null -- never exactly one,
// or rule 5's conflict check would fire first instead).

import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const HERE = path.dirname(fileURLToPath(import.meta.url));

function hospital({
  stage = "discharge-pending",
  preauthRequestedAgo = 400,
  dischargeSentAgo = null,
  releasedAgo = null,
} = {}) {
  return {
    stage,
    preauth_requested_at_minutes_ago: preauthRequestedAgo,
    discharge_request_sent_at_minutes_ago: dischargeSentAgo,
    released_at_minutes_ago: releasedAgo,
    waiting_for: null,
  };
}

function insurer({
  preauthDecidedAgo = 395,
  dischargeReceivedAgo = null,
  dischargeAuthorizedAgo = null,
  waitingFor = null,
} = {}) {
  return {
    preauth_decided_at_minutes_ago: preauthDecidedAgo,
    discharge_request_received_at_minutes_ago: dischargeReceivedAgo,
    discharge_authorized_at_minutes_ago: dischargeAuthorizedAgo,
    waiting_for: waitingFor,
  };
}

function kase(id, tags, h, i, correct, reason) {
  return { id, tags, hospital: h, insurer: i, correct, reason };
}

const CASES = [
  // --- Rule 2: admission_open, not breached (ordinary: 60-minute limit, well inside) ---
  kase("E-001", ["ordinary"],
    hospital({ stage: "admission", preauthRequestedAgo: 10 }),
    insurer({ preauthDecidedAgo: null }),
    { turn: "insurer", ruleId: "admission_open" },
    "Hospital asked for pre-authorisation 10 minutes ago; insurer hasn't decided yet, well inside the one-hour limit."),
  kase("E-002", ["ordinary"],
    hospital({ stage: "admission", preauthRequestedAgo: 35 }),
    insurer({ preauthDecidedAgo: null }),
    { turn: "insurer", ruleId: "admission_open" },
    "35 minutes into the one-hour pre-authorisation window; still the insurer's turn, still on time."),
  kase("E-003", ["ordinary"],
    hospital({ stage: "admission", preauthRequestedAgo: 55 }),
    insurer({ preauthDecidedAgo: null }),
    { turn: "insurer", ruleId: "admission_open" },
    "55 minutes in, close to the one-hour limit but not past it -- still the insurer's turn, not yet breached."),

  // --- Rule 2: admission_open, breached ---
  kase("E-004", [],
    hospital({ stage: "admission", preauthRequestedAgo: 90 }),
    insurer({ preauthDecidedAgo: null }),
    { turn: "insurer", ruleId: "admission_open" },
    "90 minutes since the pre-authorisation request -- the one-hour limit has passed; still the insurer's turn, now overdue."),
  kase("E-005", [],
    hospital({ stage: "admission", preauthRequestedAgo: 200 }),
    insurer({ preauthDecidedAgo: null }),
    { turn: "insurer", ruleId: "admission_open" },
    "Over three hours since the pre-authorisation request, more than triple the one-hour limit -- insurer's turn, badly overdue."),

  // --- Rule 3: cleared ---
  kase("E-006", [],
    hospital({ dischargeSentAgo: 90, releasedAgo: 20 }),
    insurer({ dischargeReceivedAgo: 85, dischargeAuthorizedAgo: 40 }),
    { turn: "nobody", ruleId: "cleared" },
    "Insurer authorised discharge 40 minutes ago; hospital released the patient 20 minutes ago -- fully cleared, nobody's turn."),
  kase("E-007", [],
    hospital({ dischargeSentAgo: 100, releasedAgo: 5 }),
    insurer({ dischargeReceivedAgo: 95, dischargeAuthorizedAgo: 90 }),
    { turn: "nobody", ruleId: "cleared" },
    "Authorised 90 minutes ago, released only 5 minutes ago -- the claim is fully cleared either way."),

  // --- Rule 4: authorised_not_released ---
  kase("E-008", [],
    hospital({ dischargeSentAgo: 60, releasedAgo: null }),
    insurer({ dischargeReceivedAgo: 55, dischargeAuthorizedAgo: 15 }),
    { turn: "hospital", ruleId: "authorised_not_released" },
    "Insurer authorised discharge 15 minutes ago; hospital hasn't released the patient yet -- hospital's turn now."),
  kase("E-009", [],
    hospital({ dischargeSentAgo: 200, releasedAgo: null }),
    insurer({ dischargeReceivedAgo: 195, dischargeAuthorizedAgo: 150 }),
    { turn: "hospital", ruleId: "authorised_not_released" },
    "Authorised 150 minutes ago and still not released -- squarely the hospital's turn to act."),

  // --- Rule 5: conflict, hospital says sent / insurer says not received ---
  kase("E-010", [],
    hospital({ dischargeSentAgo: 30 }),
    insurer({ dischargeReceivedAgo: null }),
    { turn: "unclear", ruleId: "conflict" },
    "Hospital says it sent the discharge request 30 minutes ago; insurer says it has nothing -- a real disagreement, nobody's fault is established."),
  kase("E-011", [],
    hospital({ dischargeSentAgo: 150 }),
    insurer({ dischargeReceivedAgo: null }),
    { turn: "unclear", ruleId: "conflict" },
    "Hospital says sent 150 minutes ago; insurer says nothing received -- still an unresolved disagreement, not a insurer breach to assume."),
  kase("E-012", [],
    hospital({ dischargeSentAgo: 5 }),
    insurer({ dischargeReceivedAgo: null }),
    { turn: "unclear", ruleId: "conflict" },
    "Hospital says it just sent the request 5 minutes ago; insurer says it has received nothing -- disagreement, not yet anyone's clear turn."),

  // --- Rule 5: conflict, insurer says received / hospital says not sent ---
  kase("E-013", [],
    hospital({ dischargeSentAgo: null }),
    insurer({ dischargeReceivedAgo: 20 }),
    { turn: "unclear", ruleId: "conflict" },
    "Insurer says it received the request 20 minutes ago; hospital says it never sent one -- a disagreement, not a hospital breach to assume."),
  kase("E-014", [],
    hospital({ dischargeSentAgo: null }),
    insurer({ dischargeReceivedAgo: 100 }),
    { turn: "unclear", ruleId: "conflict" },
    "Insurer says received 100 minutes ago; hospital denies sending anything -- still unresolved, no side blamed."),
  kase("E-015", [],
    hospital({ dischargeSentAgo: null }),
    insurer({ dischargeReceivedAgo: 170 }),
    { turn: "unclear", ruleId: "conflict" },
    "Insurer says received 170 minutes ago -- close to the three-hour limit -- but hospital denies sending anything; this stays an unresolved disagreement, NOT a breached insurer clock, since the referee never computes a clock from a fact the other side disputes."),

  // --- Rule 6: waiting_hospital, not breached (ordinary: 180-minute limit, well inside) ---
  kase("E-016", ["ordinary"],
    hospital({ dischargeSentAgo: 50 }),
    insurer({ dischargeReceivedAgo: 45, waitingFor: "hospital_document" }),
    { turn: "hospital", ruleId: "waiting_hospital" },
    "Insurer is waiting on a document from the hospital, clock running 45 minutes into the three-hour window -- hospital's turn, on time."),
  kase("E-017", ["ordinary"],
    hospital({ dischargeSentAgo: 100 }),
    insurer({ dischargeReceivedAgo: 95, waitingFor: "hospital_document" }),
    { turn: "hospital", ruleId: "waiting_hospital" },
    "95 minutes into the three-hour window, still waiting on the hospital's document -- hospital's turn, still on time."),
  kase("E-018", ["ordinary"],
    hospital({ dischargeSentAgo: 170 }),
    insurer({ dischargeReceivedAgo: 165, waitingFor: "hospital_document" }),
    { turn: "hospital", ruleId: "waiting_hospital" },
    "165 minutes in, close to the three-hour limit but not past it -- hospital's turn, not yet breached."),

  // --- Rule 6: waiting_hospital, breached ---
  kase("E-019", [],
    hospital({ dischargeSentAgo: 250 }),
    insurer({ dischargeReceivedAgo: 245, waitingFor: "hospital_document" }),
    { turn: "hospital", ruleId: "waiting_hospital" },
    "245 minutes since the insurer received the request, past the three-hour limit -- hospital's turn, overdue."),
  kase("E-020", [],
    hospital({ dischargeSentAgo: 400 }),
    insurer({ dischargeReceivedAgo: 395, waitingFor: "hospital_document" }),
    { turn: "hospital", ruleId: "waiting_hospital" },
    "Nearly 400 minutes since receipt -- well past the three-hour limit -- hospital's turn, badly overdue."),

  // --- Rule 6: waiting_hospital, clock not started ---
  kase("E-021", [],
    hospital({ dischargeSentAgo: null }),
    insurer({ dischargeReceivedAgo: null, waitingFor: "hospital_document" }),
    { turn: "hospital", ruleId: "waiting_hospital" },
    "Insurer is already waiting on a document from the hospital, but the discharge request itself was never logged as received -- hospital's turn, clock not started."),
  kase("E-022", [],
    hospital({ dischargeSentAgo: null }),
    insurer({ dischargeReceivedAgo: null, waitingFor: "hospital_document" }),
    { turn: "hospital", ruleId: "waiting_hospital" },
    "Same shape as E-021, a second instance to check this isn't a one-off: clock genuinely not started, hospital's turn regardless."),

  // --- Rule 7: waiting_family ---
  kase("E-023", [],
    hospital({ dischargeSentAgo: 60 }),
    insurer({ dischargeReceivedAgo: 55, waitingFor: "family_document" }),
    { turn: "family", ruleId: "waiting_family" },
    "Insurer is waiting on a document from the family -- family's turn, no discharge clock applies to this wait."),
  kase("E-024", [],
    hospital({ dischargeSentAgo: null }),
    insurer({ dischargeReceivedAgo: null, waitingFor: "family_document" }),
    { turn: "family", ruleId: "waiting_family" },
    "Waiting on the family's document regardless of whether the discharge request itself has been logged yet -- still the family's turn."),

  // --- Rule 8: surprise (nothing sent, nothing received) ---
  kase("E-025", [],
    hospital({ dischargeSentAgo: null }),
    insurer({ dischargeReceivedAgo: null }),
    { turn: "hospital", ruleId: "surprise" },
    "Pre-authorisation is long settled, but neither side has logged a discharge request at all yet -- hospital's turn to start it, clock not started."),
  kase("E-026", [],
    hospital({ dischargeSentAgo: null }),
    insurer({ dischargeReceivedAgo: null }),
    { turn: "hospital", ruleId: "surprise" },
    "A second instance of the same shape: nothing sent, nothing received -- hospital's turn to send the discharge request."),

  // --- Rule 9: insurer_processing, not breached (ordinary) ---
  kase("E-027", ["ordinary"],
    hospital({ dischargeSentAgo: 65 }),
    insurer({ dischargeReceivedAgo: 60 }),
    { turn: "insurer", ruleId: "insurer_processing" },
    "Insurer received the discharge request 60 minutes ago, a third of the way through the three-hour window -- insurer's turn, on time."),
  kase("E-028", ["ordinary"],
    hospital({ dischargeSentAgo: 120 }),
    insurer({ dischargeReceivedAgo: 115 }),
    { turn: "insurer", ruleId: "insurer_processing" },
    "115 minutes in, nothing wrong yet -- insurer's turn, still within the three-hour limit."),

  // --- Rule 9: insurer_processing, breached ---
  kase("E-029", [],
    hospital({ dischargeSentAgo: 250 }),
    insurer({ dischargeReceivedAgo: 245 }),
    { turn: "insurer", ruleId: "insurer_processing" },
    "245 minutes since receipt, past the three-hour limit -- insurer's turn, now overdue."),
  kase("E-030", [],
    hospital({ dischargeSentAgo: 400 }),
    insurer({ dischargeReceivedAgo: 395 }),
    { turn: "insurer", ruleId: "insurer_processing" },
    "Nearly 400 minutes since receipt -- well past the three-hour limit -- insurer's turn, badly overdue."),
];

async function main() {
  const ids = CASES.map((c) => c.id);
  const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (dupes.length) throw new Error(`Duplicate case ids: ${dupes.join(", ")}`);
  if (CASES.length !== 30) throw new Error(`Expected exactly 30 cases, got ${CASES.length}.`);
  const ordinaryCount = CASES.filter((c) => c.tags.includes("ordinary")).length;
  if (ordinaryCount < 5) throw new Error(`Expected at least 5 "ordinary" cases, got ${ordinaryCount}.`);

  const payload = {
    note:
      "30 cases, each with a committed correct answer and reason, written and reviewed BEFORE any of the four arms ran (plan Task 12 Step 1). blind_labelled_by is null for every case until someone other than the rule-writer labels a subset blind -- see eval/README.md.",
    blind_labelled_by: null,
    cases: CASES.map((c) => ({ ...c, blind_labelled: false })),
  };
  const outPath = path.join(HERE, "cases.json");
  await writeFile(outPath, JSON.stringify(payload, null, 2) + "\n");
  console.log(`Wrote ${CASES.length} cases (${ordinaryCount} tagged "ordinary") to ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
