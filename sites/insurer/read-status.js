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
 * :return: A promise of {claim_no, stage, preauth_decided_at,
 *   discharge_request_received_at, discharge_authorized_at, waiting_for}, with "" for
 *   a timestamp that has not happened and "none" for nothing being waited on.
 * :raises Error: When claim_no matches no case BharatInsure's desk holds.
 */
export async function read_status(claim_no) {
  const cases = await loadCases();
  const found = cases[claim_no];
  if (!found) {
    throw new Error(`BharatInsure's desk has no claim "${claim_no}".`);
  }
  return {
    claim_no: found.claim_no,
    stage: found.stage,
    preauth_decided_at: found.preauth_decided_at ?? "",
    discharge_request_received_at: found.discharge_request_received_at ?? "",
    discharge_authorized_at: found.discharge_authorized_at ?? "",
    waiting_for: found.waiting_for ?? NO_WAIT,
  };
}
