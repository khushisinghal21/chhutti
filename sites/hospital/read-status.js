// Reads one claim's hospital-side status from data/hospital-cases.json.
//
// One handler, registered twice (CHHUTTI_SPEC.md S3.3): site-actions.js wraps it as this
// page's own "read_status" action (website_read_status), so hospital_desk's front agent
// can answer a status question itself; bridge/bridge-actions.js wraps the exact same
// function as the read it shares with other agent sites through the action bridge. Both
// import readStatus from here so there is exactly one place that knows the data file's
// shape.
//
// Unknown claim_no: THROWS, rather than returning an {ok: false, ...} shape. The bridge
// action's outputSchema (bridge/bridge-actions.js) describes only a found case's shape,
// and the runtime's action schema subset (runtime/actions.js, checkSchema/validateData)
// has no way to express "this object, OR this other, smaller object" (no oneOf/anyOf,
// no null type). Returning a non-conforming shape for an unknown claim would make the
// one call that is supposed to demonstrate outputSchema's validation fail on a case that
// isn't actually malformed. Throwing sidesteps that: a thrown error never reaches
// validateData (runtime/actions.js, ActionRegistry.execute catches it before the
// outputSchema check and reports the action as status "unknown" with a plain message),
// and the calling agent's grounding rules already say how to read that: nothing ran, and
// the message says why.
//
// data/hospital-cases.json stores hospital.waiting_for and the three timestamp fields as
// explicit null when that event has not happened, as the design doc describes them. The
// runtime's schema subset also has no null type, so a found case's null-valued fields are
// left out of what this function returns (and so out of what the outputSchema requires):
// absence means the same thing null does in the data file. claim_no and stage are never
// null in the sample data, so they are always present.

/**
 * Load hospital-cases.json once and reuse it.
 */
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
 * Drop every key whose value is null, so the result matches the outputSchema's
 * optional fields (see the file comment above).
 *
 * :param record: A plain object.
 * :return: A new object with only the non-null keys.
 */
function withoutNulls(record) {
  const result = {};
  for (const [key, value] of Object.entries(record)) {
    if (value !== null) {
      result[key] = value;
    }
  }
  return result;
}

/**
 * Read the hospital's own-side status for one claim.
 *
 * :param claimNo: The claim number, exactly as given. Never a name or a diagnosis.
 * :return: A promise of {claim_no, stage, preauth_requested_at?, discharge_request_sent_at?,
 *   released_at?, waiting_for?} -- the optional fields present only when not null.
 * :raises Error: When claim_no is not a case on file.
 */
export async function readStatus(claimNo) {
  const cases = await loadCases();
  const found = Object.hasOwn(cases, claimNo) ? cases[claimNo] : null;
  if (!found) {
    throw new Error(`No case on file for claim ${claimNo}.`);
  }
  return withoutNulls(found);
}
