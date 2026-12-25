// Shared between site-actions.js (the page's own "read_status" action, exposed as
// website_read_status) and bridge/bridge-actions.js (the same action shared with
// partner sites such as Chhutti). One function, one schema, one truth: whatever this
// returns is validated against the insurer schema in both places.
//
// Hard constraint: this data, and everything derived from it, never names a diagnosis
// or a patient. BharatInsure's desk knows only a claim's stage, who sent or received
// what and when, and what it is waiting for -- never who the patient is or what they
// have.
//
// No "stage" field (CHHUTTI_SPEC.md v1.5 S3.3, fix 1 of a working review): the referee
// takes stage from the hospital only, and decideTurn's insurer schema never included
// it -- an earlier version of this file sent one anyway (found.stage, read from a
// "stage" key this file's own data file no longer has), which decideTurn correctly
// rejected as a field outside its schema on every one of the 8 sample cases. Do not
// re-add it.
//
// Loaded with fetch, like templates/content-actions.js loads site-content.json, rather
// than a JSON module import: this file is imported from two different folders (the
// site root and bridge/), and fetch resolved against this module's own URL works the
// same from both, with no import-assertion syntax to support in every caller's engine.
const DATA_URL = new URL("./data/insurer-cases.json", import.meta.url);

// The runtime's action-schema validator (runtime/actions.js) has no null or union
// type, so a timestamp that has not happened yet is reported as "" (empty string),
// never JSON null, and "no one" to wait on is reported as "none", never null. The
// stored case file keeps real null for clarity; this function is where null becomes
// the schema-safe sentinel.
const NO_WAIT = "none";

let casesPromise = null;

/**
 * Fetch and cache the case file. Cached after the first call, like a module-level
 * constant, so repeated questions about different claims cost one fetch.
 *
 * :return: A promise of the parsed cases, keyed by claim_no.
 */
function loadCases() {
  if (!casesPromise) {
    casesPromise = fetch(DATA_URL, { cache: "no-store" }).then((response) => {
      if (!response.ok) {
        casesPromise = null;
        throw new Error(`Could not read insurer-cases.json (${response.status}).`);
      }
      return response.json();
    }).catch((error) => {
      casesPromise = null;
      throw error;
    });
  }
  return casesPromise;
}

/**
 * Turn a "<field>_minutes_ago" value into the wire format's time string. Same
 * one-clock-reading-per-reply rule as the hospital desk's read-status.js (fix 2 of a
 * working review): data/insurer-cases.json stores minutes before the call, not a
 * fixed calendar date, so a sample case's story stays the same regardless of when it
 * is read.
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
 * Look up one insurer-side claim case, shaped to the insurer schema that both
 * site-actions.js and bridge/bridge-actions.js declare as their outputSchema.
 *
 * Unknown claim numbers throw, rather than returning an {ok: false} shape: the
 * insurer schema describes one case's status, not a found/not-found union, and the
 * runtime already reports a thrown error to the agent as "Error from tool '<name>':
 * <message>" (see commondefs.grounding_rules in insurer_desk.hocon), which is enough
 * for the desk to say plainly that the claim number is not one it has.
 *
 * :param claim_no: The claim number to look up, exactly as stored (e.g. "CH-1001").
 * :param now: Epoch milliseconds to treat as the current instant. Defaults to the real
 *   clock; pass a fixed value from a test or the evaluation harness for a stable result.
 * :return: A promise of {claim_no, preauth_decided_at, discharge_request_received_at,
 *   discharge_authorized_at, waiting_for}, with "" for a timestamp that has not
 *   happened and "none" for nothing being waited on -- every field always present.
 * :raises Error: When claim_no matches no case BharatInsure's desk holds.
 */
export async function read_status(claim_no, { now = Date.now() } = {}) {
  const cases = await loadCases();
  const found = cases[claim_no];
  if (!found) {
    throw new Error(`BharatInsure's desk has no claim "${claim_no}".`);
  }
  const nowFloored = Math.floor(now / 60_000) * 60_000;
  return {
    claim_no: found.claim_no,
    preauth_decided_at: toWireTime(found.preauth_decided_at_minutes_ago, nowFloored),
    discharge_request_received_at: toWireTime(found.discharge_request_received_at_minutes_ago, nowFloored),
    discharge_authorized_at: toWireTime(found.discharge_authorized_at_minutes_ago, nowFloored),
    waiting_for: found.waiting_for ?? NO_WAIT,
  };
}
