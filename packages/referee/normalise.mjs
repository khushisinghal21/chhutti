// normaliseReply -- the translation layer between a desk's wire reply and decideTurn's
// own schema (CHHUTTI_SPEC.md v1.5 S3.3/S3.4, fix 1 of a working review).
//
// A desk's bridge (sites/hospital/bridge/bridge-actions.js, sites/insurer/.../) sends
// every field as a string -- a time as ISO-8601 text with an explicit offset, or ""
// when that time has not happened; "waiting_for" as one of the three real values, or
// the literal string "none". decideTurn (referee.mjs) expects epoch-millisecond
// numbers, with null for "has not happened" and null for "nothing to wait on" -- the
// runtime's own action-schema validator (runtime/actions.js) has no null type, which is
// exactly why the wire format can't just BE decideTurn's format: "" and "none" are
// how null travels over that schema; this file is where it becomes null again.
//
// website_compute_turn calls this once per desk, on the bridge's raw reply, before
// calling decideTurn -- never the other way around, and decideTurn itself still does
// its own strict schema check on what comes out of here (CHHUTTI_SPEC.md: "decideTurn
// stays strict; do not loosen its checks"). This function is deliberately just as
// strict on the way in: it throws on a date that doesn't parse, a date with no explicit
// offset, a field outside the expected set (missing or extra), or a claim_no that
// doesn't match the one that was actually asked for -- never coerces, never guesses.

const WAITING_FOR_VALUES = Object.freeze(["hospital_document", "insurer_response", "family_document"]);
const NO_WAIT_WIRE = "none";

const HOSPITAL_WIRE_FIELDS = Object.freeze([
  "claim_no",
  "stage",
  "preauth_requested_at",
  "discharge_request_sent_at",
  "released_at",
  "waiting_for",
]);
const HOSPITAL_TIME_FIELDS = Object.freeze([
  "preauth_requested_at",
  "discharge_request_sent_at",
  "released_at",
]);

const INSURER_WIRE_FIELDS = Object.freeze([
  "claim_no",
  "preauth_decided_at",
  "discharge_request_received_at",
  "discharge_authorized_at",
  "waiting_for",
]);
const INSURER_TIME_FIELDS = Object.freeze([
  "preauth_decided_at",
  "discharge_request_received_at",
  "discharge_authorized_at",
]);

// An ISO-8601 string with an explicit offset: either "Z", or "+HH:MM"/"-HH:MM" (with or
// without the colon). A bare local-time string with no offset at all is refused outright
// -- "a date without an offset" is one of the two kinds of bad date this function is
// required to reject, the other being one Date.parse simply can't read.
const HAS_EXPLICIT_OFFSET = /(?:Z|[+-]\d{2}:?\d{2})$/;

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Convert one wire-format time string into epoch milliseconds, or null.
 *
 * :param label: What to call this field in an error message, e.g. "hospital.released_at".
 * :param value: The wire value: "" for "has not happened", or ISO-8601 text with an
 *   explicit offset.
 * :return: Epoch milliseconds, or null.
 * :raises TypeError: On anything that is not a string, a date with no explicit offset,
 *   or text Date.parse cannot read.
 */
function parseWireTime(label, value) {
  if (typeof value !== "string") {
    throw new TypeError(`${label} must be a string ("" or ISO-8601 with an explicit offset). Got: ${typeof value}.`);
  }
  if (value === "") {
    return null;
  }
  if (!HAS_EXPLICIT_OFFSET.test(value)) {
    throw new TypeError(`${label} ("${value}") has no explicit UTC offset (expected it to end in "Z" or "+HH:MM"/"-HH:MM").`);
  }
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) {
    throw new TypeError(`${label} ("${value}") is not a date this function can read.`);
  }
  return ms;
}

/**
 * Convert the wire-format "waiting_for" into decideTurn's convention.
 *
 * :param label: What to call this field in an error message.
 * :param value: The wire value: one of the three real reasons, or the literal "none".
 * :return: One of the three real reasons, or null.
 * :raises TypeError: On anything else.
 */
function parseWireWaitingFor(label, value) {
  if (value === NO_WAIT_WIRE) {
    return null;
  }
  if (WAITING_FOR_VALUES.includes(value)) {
    return value;
  }
  throw new TypeError(`${label} must be "none" or one of ${WAITING_FOR_VALUES.join(", ")}. Got: ${JSON.stringify(value)}.`);
}

/**
 * Check that `reply` has exactly the given fields -- nothing missing, nothing extra.
 *
 * :param side: "hospital" or "insurer", for the error message.
 * :param reply: The value to check.
 * :param fields: The exact field set this side's wire format requires.
 * :raises TypeError: When `reply` is not a plain object, or its keys don't match `fields`.
 */
function assertExactWireShape(side, reply, fields) {
  if (!isPlainObject(reply)) {
    throw new TypeError(`${side}'s reply must be a plain object matching its wire schema. Got: ${reply === null ? "null" : typeof reply}.`);
  }
  for (const field of fields) {
    if (!(field in reply)) {
      throw new TypeError(`${side}'s reply is missing required field "${field}".`);
    }
  }
  for (const key of Object.keys(reply)) {
    if (!fields.includes(key)) {
      throw new TypeError(`${side}'s reply has an unexpected field "${key}" that is outside its wire schema.`);
    }
  }
}

/**
 * Translate one desk's raw bridge reply into the shape decideTurn expects.
 *
 * :param side: "hospital" or "insurer".
 * :param expectedClaimNo: The claim number website_compute_turn actually asked about.
 *   A reply naming a different claim is refused outright, never silently accepted.
 * :param reply: The desk's raw reply, exactly as its bridge returned it.
 * :return: The decideTurn-ready object for that side.
 * :raises TypeError: On any field missing, extra, mis-shaped, an unparseable or
 *   offset-less date, or a claim_no that doesn't match expectedClaimNo.
 */
export function normaliseReply(side, expectedClaimNo, reply) {
  if (side !== "hospital" && side !== "insurer") {
    throw new TypeError(`side must be "hospital" or "insurer". Got: ${JSON.stringify(side)}.`);
  }
  const fields = side === "hospital" ? HOSPITAL_WIRE_FIELDS : INSURER_WIRE_FIELDS;
  const timeFields = side === "hospital" ? HOSPITAL_TIME_FIELDS : INSURER_TIME_FIELDS;
  assertExactWireShape(side, reply, fields);

  if (reply.claim_no !== expectedClaimNo) {
    throw new TypeError(
      `${side}'s reply is about claim "${reply.claim_no}", not the claim asked about ("${expectedClaimNo}").`
    );
  }

  const out = { claim_no: reply.claim_no };
  if (side === "hospital") {
    if (typeof reply.stage !== "string" || reply.stage.length === 0) {
      throw new TypeError("hospital.stage must be a non-empty string.");
    }
    out.stage = reply.stage;
  }
  for (const field of timeFields) {
    out[field] = parseWireTime(`${side}.${field}`, reply[field]);
  }
  out.waiting_for = parseWireWaitingFor(`${side}.waiting_for`, reply.waiting_for);
  return out;
}
