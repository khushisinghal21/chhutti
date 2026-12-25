// "Try a sample case" and `?mock=1` -- a bundled snapshot, never a live bridge call
// (CHHUTTI_SPEC.md v1.5 S3.9). mockFetchStatus has the exact same signature as
// compute-turn.js's own fetchDeskStatus(origin, claimNo) -> {kind, value}, so mock
// mode runs through computeTurn's existing dependency-injection seam (already built
// for Task 5's tests) rather than a second, separately-maintained "what the UI shows
// in mock mode" code path. normaliseReply and decideTurn never know the difference.
//
// data/sample-cases.json stores each side's case in the SAME "<field>_minutes_ago"
// shape the real desks' own data files use (built by scripts/capture-sample-cases.mjs,
// a plain merge of theirs) -- converted to wire-format text here, the same way
// read-status.js does it for the real desks, so a sample case's clock state never
// goes stale either (fix 2 of a working review, same fix, same reason, one layer up).

import { HOSPITAL_ORIGIN, INSURER_ORIGIN } from "./compute-turn.js";

const NO_WAIT = "none";

let casesPromise = null;

function loadCases() {
  if (!casesPromise) {
    casesPromise = fetch(new URL("./data/sample-cases.json", import.meta.url), { cache: "no-store" }).then((r) => {
      if (!r.ok) {
        casesPromise = null;
        throw new Error(`data/sample-cases.json is unavailable: HTTP ${r.status}.`);
      }
      return r.json();
    });
  }
  return casesPromise;
}

function toWireTime(minutesAgo, nowFloored) {
  if (minutesAgo === null) return "";
  return new Date(nowFloored - minutesAgo * 60_000).toISOString();
}

function hospitalWire(raw, nowFloored) {
  return {
    claim_no: raw.claim_no,
    stage: raw.stage,
    preauth_requested_at: toWireTime(raw.preauth_requested_at_minutes_ago, nowFloored),
    discharge_request_sent_at: toWireTime(raw.discharge_request_sent_at_minutes_ago, nowFloored),
    released_at: toWireTime(raw.released_at_minutes_ago, nowFloored),
    waiting_for: raw.waiting_for ?? NO_WAIT,
  };
}

function insurerWire(raw, nowFloored) {
  return {
    claim_no: raw.claim_no,
    preauth_decided_at: toWireTime(raw.preauth_decided_at_minutes_ago, nowFloored),
    discharge_request_received_at: toWireTime(raw.discharge_request_received_at_minutes_ago, nowFloored),
    discharge_authorized_at: toWireTime(raw.discharge_authorized_at_minutes_ago, nowFloored),
    waiting_for: raw.waiting_for ?? NO_WAIT,
  };
}

/**
 * The list of sample claim numbers available, for a "Try a sample case" picker.
 *
 * :return: A promise of the claim numbers, in the order the snapshot file lists them.
 */
export async function listSampleCases() {
  const cases = await loadCases();
  return Object.keys(cases);
}

/**
 * fetchDeskStatus's mock-mode counterpart: the exact same signature, so
 * computeTurn(claimNo, {fetchStatus: mockFetchStatus, ...}) needs no other change.
 * An unknown claim_no resolves the same way a real bridge's thrown "unknown claim"
 * error eventually does on the caller's side ({kind: "timeout"}) -- ActionBridgeClient's
 * request() rejects when the bridge's own execute() throws, which fetchDeskStatus
 * already catches and buckets as a timeout-kind outcome.
 *
 * :param origin: HOSPITAL_ORIGIN or INSURER_ORIGIN (compared by value, not fetched).
 * :param claimNo: The sample claim number.
 * :return: {kind: "raw", value} or {kind: "timeout"}.
 */
export async function mockFetchStatus(origin, claimNo) {
  const cases = await loadCases();
  const entry = cases[claimNo];
  if (!entry) {
    return { kind: "timeout" };
  }
  const nowFloored = Math.floor(Date.now() / 60_000) * 60_000;
  if (origin === HOSPITAL_ORIGIN) {
    return { kind: "raw", value: hospitalWire(entry.hospital, nowFloored) };
  }
  if (origin === INSURER_ORIGIN) {
    return { kind: "raw", value: insurerWire(entry.insurer, nowFloored) };
  }
  throw new Error(`mockFetchStatus does not recognize origin "${origin}".`);
}

/**
 * Mock mode never actually contacts anyone, so there is nothing to ask consent for --
 * asking anyway would suggest a real desk is about to be reached, which would be
 * misleading. Always resolves true.
 */
export async function mockConfirm() {
  return true;
}
