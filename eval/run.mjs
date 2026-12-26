#!/usr/bin/env node
// Plan Task 12 Steps 3-4: four arms, scored by code against eval/cases.json's
// committed answers -- never an AI judge.
//
//   A -- an AI given only the INSURER's own side of each case (and the rules).
//   B -- an AI given only the HOSPITAL's own side of each case (and the rules).
//   C -- Chhutti itself: decideTurn, over both sides, through the exact same
//        normaliseReply translation compute-turn.js uses -- no model anywhere.
//   D -- an AI given BOTH sides and rules/in.json, but no referee code at all.
//
// Arm C needs no AI provider and runs for real every time this script runs -- it IS
// the product. Arms A, B and D each need a live model call, and this project adds no
// AI provider key for anyone but its own owner (see CHHUTTI_NOTES.md); run them for
// real by passing an `askModel(prompt) -> Promise<string>` function into runEval()
// once that key exists -- eval/README.md has the exact shape expected. Until then
// they report {status: "not_run"} with the reason, never a fabricated number.

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { decideTurn } from "../packages/referee/referee.mjs";
import { normaliseReply } from "../packages/referee/normalise.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);

function loadJson(relPath) {
  return JSON.parse(readFileSync(path.join(ROOT, relPath), "utf8"));
}

/**
 * "<field>_minutes_ago" -> the wire format's ISO-8601-with-offset string, or "" for
 * null -- the exact convention sites/hospital/read-status.js and
 * sites/insurer/read-status.js already use, reimplemented here rather than imported:
 * those files are browser modules that fetch their data file by URL, and this script
 * runs in plain Node against eval/cases.json instead.
 */
function toWireTime(minutesAgo, nowFloored) {
  if (minutesAgo === null) return "";
  return new Date(nowFloored - minutesAgo * 60_000).toISOString();
}

function hospitalWire(claimNo, h, nowFloored) {
  return {
    claim_no: claimNo,
    stage: h.stage,
    preauth_requested_at: toWireTime(h.preauth_requested_at_minutes_ago, nowFloored),
    discharge_request_sent_at: toWireTime(h.discharge_request_sent_at_minutes_ago, nowFloored),
    released_at: toWireTime(h.released_at_minutes_ago, nowFloored),
    waiting_for: h.waiting_for ?? "none",
  };
}

function insurerWire(claimNo, i, nowFloored) {
  return {
    claim_no: claimNo,
    preauth_decided_at: toWireTime(i.preauth_decided_at_minutes_ago, nowFloored),
    discharge_request_received_at: toWireTime(i.discharge_request_received_at_minutes_ago, nowFloored),
    discharge_authorized_at: toWireTime(i.discharge_authorized_at_minutes_ago, nowFloored),
    waiting_for: i.waiting_for ?? "none",
  };
}

/**
 * Arm C: the real product. decideTurn, over both sides, through normaliseReply --
 * exactly compute-turn.js's own pipeline, minus the bridge network calls themselves
 * (already proven real and working by Task 6/Task 11's browser checks).
 */
function runArmC(caseItem, rules, nowFloored) {
  const hospital = normaliseReply("hospital", caseItem.id, hospitalWire(caseItem.id, caseItem.hospital, nowFloored));
  const insurer = normaliseReply("insurer", caseItem.id, insurerWire(caseItem.id, caseItem.insurer, nowFloored));
  const result = decideTurn({ hospital, insurer, now: nowFloored, rules });
  return { status: "run", turn: result.turn, ruleId: result.ruleId };
}

const TURN_VALUES = ["hospital", "insurer", "family", "nobody", "unclear"];

/**
 * Pull a turn value out of an AI's free-text answer. Deliberately simple and
 * over-inclusive-on-failure: if nothing recognisable is found, the answer counts as
 * "unclear" (said_unclear) rather than silently miscounted as correct.
 */
function parseAiTurn(text) {
  const lower = (text || "").toLowerCase();
  for (const turn of TURN_VALUES) {
    if (lower.includes(`${turn}'s turn`) || lower.includes(`turn: ${turn}`) || lower.includes(`turn is ${turn}`)) {
      return turn;
    }
  }
  return "unclear";
}

function buildPrompt({ sides, rules }) {
  return [
    "You are deciding whose turn it is to act next on a stuck cashless-hospital-discharge claim in India, under the real IRDAI Master Circular on Health Insurance Business, 2024.",
    "Answer with exactly one of: hospital's turn, insurer's turn, family's turn, nobody's turn, or unclear -- then one sentence why.",
    `Relevant rules (verbatim from rules/in.json): ${JSON.stringify(rules.rules)}`,
    `Records you can see: ${JSON.stringify(sides)}`,
  ].join("\n\n");
}

/**
 * Arms A, B, D: each needs a live model. Returns {status:"not_run", reason} when no
 * askModel function is supplied -- never a fabricated score.
 *
 * :param caseItem: One eval/cases.json case.
 * :param rules: The parsed rules file.
 * :param sides: Which wire-format sides the arm is allowed to see.
 * :param askModel: Optional async (prompt: string) -> string.
 */
async function runAiArm(caseItem, rules, sides, askModel) {
  if (!askModel) {
    return { status: "not_run", reason: "Needs a live model call and an AI provider key -- none is added to this project by anyone but its owner. See eval/README.md." };
  }
  const answerText = await askModel(buildPrompt({ sides, rules }));
  return { status: "run", turn: parseAiTurn(answerText), raw: answerText };
}

/**
 * Score one arm's answer for one case into exactly one of the plan's three buckets.
 * Never both "blamed the wrong side" and "said unclear" for the same case: an arm
 * that declined to decide is scored as having declined, even if the truth was also
 * "unclear" -- that case lands in "correct" instead, since declining was right there.
 */
function scoreTurn(correctTurn, armTurn) {
  if (armTurn === correctTurn) return "correct";
  if (armTurn === "unclear") return "said_unclear";
  return "blamed_wrong_side"; // picked a specific side/outcome that wasn't the real one
}

function summarize(buckets) {
  return {
    correct: buckets.filter((b) => b === "correct").length,
    blamed_wrong_side: buckets.filter((b) => b === "blamed_wrong_side").length,
    said_unclear: buckets.filter((b) => b === "said_unclear").length,
  };
}

/**
 * Run all four arms over every case in eval/cases.json, score each against the
 * committed correct answer, and split the summary into "all cases" and "blind-
 * labelled only" (plan Task 12 Step 2/Step 4).
 *
 * :param options.askModel: Optional async (prompt) -> string, shared by arms A, B, D.
 *   Omit to run only arm C for real and report A/B/D as not_run.
 * :param options.now: Epoch ms for the clock comparison. Defaults to the real clock;
 *   a test passes a fixed value for a reproducible run.
 * :return: The full results object, also written to eval/results.json by main().
 */
export async function runEval({ askModel, now = Date.now() } = {}) {
  const rules = loadJson("packages/referee/rules/in.json");
  const { cases, blind_labelled_by: blindLabelledBy } = loadJson("eval/cases.json");
  const nowFloored = Math.floor(now / 60_000) * 60_000;

  const perCase = [];
  for (const caseItem of cases) {
    const hWire = hospitalWire(caseItem.id, caseItem.hospital, nowFloored);
    const iWire = insurerWire(caseItem.id, caseItem.insurer, nowFloored);
    const armC = runArmC(caseItem, rules, nowFloored);
    const armA = await runAiArm(caseItem, rules, { insurer: iWire }, askModel);
    const armB = await runAiArm(caseItem, rules, { hospital: hWire }, askModel);
    const armD = await runAiArm(caseItem, rules, { hospital: hWire, insurer: iWire }, askModel);
    perCase.push({ id: caseItem.id, tags: caseItem.tags, blind_labelled: caseItem.blind_labelled, correct: caseItem.correct, reason: caseItem.reason, arms: { A: armA, B: armB, C: armC, D: armD } });
  }

  const arms = {};
  for (const arm of ["A", "B", "C", "D"]) {
    const ran = perCase.filter((c) => c.arms[arm].status === "run");
    if (!ran.length) {
      arms[arm] = { status: "not_run", reason: perCase[0]?.arms[arm].reason ?? "Not run." };
      continue;
    }
    const all = summarize(ran.map((c) => scoreTurn(c.correct.turn, c.arms[arm].turn)));
    const blind = ran.filter((c) => c.blind_labelled);
    arms[arm] = {
      status: "run",
      cases_scored: ran.length,
      all,
      blind_labelled: blind.length ? summarize(blind.map((c) => scoreTurn(c.correct.turn, c.arms[arm].turn))) : null,
    };
  }

  const blindCount = cases.filter((c) => c.blind_labelled).length;
  return {
    generated_at: new Date(nowFloored).toISOString(),
    cases_count: cases.length,
    blind_labelled_count: blindCount,
    blind_labelled_by: blindLabelledBy,
    blind_labelling_note:
      blindCount > 0
        ? `${blindCount} of ${cases.length} cases were labelled blind by ${blindLabelledBy}, without seeing the referee's rules or output.`
        : "No one other than the rule-writer has labelled any case blind yet -- recorded plainly, per plan Task 12 Step 2's own fallback, rather than silently omitted. See eval/README.md.",
    arms,
    per_case: perCase,
  };
}

async function main() {
  const results = await runEval();
  const outPath = path.join(ROOT, "eval", "results.json");
  writeFileSync(outPath, JSON.stringify(results, null, 2) + "\n");
  console.log(`Wrote ${outPath}`);
  console.log(`Arm C (the real product): ${JSON.stringify(results.arms.C.all)}`);
  for (const arm of ["A", "B", "D"]) {
    console.log(`Arm ${arm}: ${results.arms[arm].status}${results.arms[arm].reason ? ` -- ${results.arms[arm].reason}` : ""}`);
  }
}

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1] ?? "")) {
  main();
}
