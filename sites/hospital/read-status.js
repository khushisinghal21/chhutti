// Reads one claim's hospital-side status from data/hospital-cases.json.
//
// One handler, registered twice (CHHUTTI_SPEC.md S3.3): site-actions.js wraps it as this
// page's own "read_status" action (website_read_status), so hospital_desk's front agent
// can answer a status question itself; bridge/bridge-actions.js wraps the exact same
// function as the read it shares with other agent sites through the action bridge. Both
// import readStatus from here so there is exactly one place that knows the data file's
// shape.
//
// Wire format (CHHUTTI_SPEC.md v1.5 S3.3, fix 1 of a working review): every field is
// ALWAYS present -- the runtime's action-schema validator (runtime/actions.js) has no
// null type and no optional-field union, so "optional" and "sometimes missing" are not
// expressible there. A time that has not happened is the empty string "", never absent
// and never null. "waiting_for" with nothing to wait on is the string "none", never
// null. This is the same convention insurer-cases.json's read-status.js already used;
// this file used to drop null-valued keys instead, which is why a real reply from this
// desk failed the bridge's own outputSchema (an earlier version's bug, now fixed) as
// soon as any field was null. packages/referee/normalise.mjs converts this wire format
// into decideTurn's epoch-millisecond, null-for-nothing shape -- this file never does
// that conversion itself, and never hands decideTurn anything directly.
//
// data/hospital-cases.json stores each time as "<field>_minutes_ago": a number of
// minutes before whenever this function is called, or null if that event has not
// happened. This function reads the clock exactly once per call (fix 2: "Store times as
// minutes before the visit... using one reading of the clock per reply, rounded down to
// the minute"), so a sample case's story stays the same relative to "now" forever,
// rather than drifting into the past as real time passes. Pass `now` explicitly (epoch
// ms) for a test or the evaluation harness, so their results never change; production
// callers (the page, the bridge) omit it and get the real clock.

const NO_WAIT = "none";

let casesPromise = null;

/**
 * Fetch and parse data/hospital-cases.json, resolved beside this module so the same
 * relative path works whether this module is imported from the site root
 * (site-actions.js) or from bridge/ (bridge/bridge-actions.js).
 *
 * :return: A promise of the parsed object, keyed by claim_no.
 * :raises Error: When the file cannot be loaded.
 */
async function fetchCases() {
  const response = await fetch(new URL("./data/hospital-cases.json", import.meta.url), { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`data/hospital-cases.json is unavailable: HTTP ${response.status}.`);
  }
  return response.json();
}

/**
 * Get the parsed cases file, fetching it only once.
 *
 * :return: A promise of the parsed object, keyed by claim_no.
 */
function loadCases() {
  if (!casesPromise) {
    casesPromise = fetchCases();
  }
  return casesPromise;
}

/**
 * Turn a "<field>_minutes_ago" value into the wire format's time string.
 *
 * :param minutesAgo: A non-negative number of minutes, or null.
 * :param nowFloored: The one clock reading this whole reply uses, already rounded down
 *   to the minute, in epoch milliseconds.
 * :return: An ISO-8601 string with an explicit UTC offset, or "" if minutesAgo is null.
 */
function toWireTime(minutesAgo, nowFloored) {
  if (minutesAgo === null) {
    return "";
  }
  return new Date(nowFloored - minutesAgo * 60_000).toISOString();
}

/**
 * Read the hospital's own-side status for one claim.
 *
 * :param claimNo: The claim number, exactly as given. Never a name or a diagnosis.
 * :param now: Epoch milliseconds to treat as the current instant. Defaults to the real
 *   clock; pass a fixed value from a test or the evaluation harness for a stable result.
 * :return: A promise of {claim_no, stage, preauth_requested_at, discharge_request_sent_at,
 *   released_at, waiting_for} -- every field always present, per the wire format above.
 * :raises Error: When claim_no is not a case on file.
 */
export async function readStatus(claimNo, { now = Date.now() } = {}) {
  const cases = await loadCases();
  const found = Object.hasOwn(cases, claimNo) ? cases[claimNo] : null;
  if (!found) {
    throw new Error(`No case on file for claim ${claimNo}.`);
  }
  const nowFloored = Math.floor(now / 60_000) * 60_000;
  return {
    claim_no: found.claim_no,
    stage: found.stage,
    preauth_requested_at: toWireTime(found.preauth_requested_at_minutes_ago, nowFloored),
    discharge_request_sent_at: toWireTime(found.discharge_request_sent_at_minutes_ago, nowFloored),
    released_at: toWireTime(found.released_at_minutes_ago, nowFloored),
    waiting_for: found.waiting_for ?? NO_WAIT,
  };
}
