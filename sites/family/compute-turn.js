// website_compute_turn's real implementation (Task 5 of the implementation plan;
// CHHUTTI_SPEC.md v1.5 S3.4, S3.5).
//
// The model is never handed a desk's raw reply, only this function's final result
// (spec S3.1). This file is the only thing that touches a bridge: it connects an
// ActionBridgeClient to each desk's own hidden iframe, asks consent first in one
// step it builds itself (the runtime's own consent card does not cover a site action
// reaching for ActionBridgeClient directly -- spec S3.5), turns each raw reply into
// decideTurn's input with normaliseReply, and calls decideTurn (sites/family/referee/
// -- a committed copy of packages/referee/, see that folder's README.md). decideTurn
// itself is never modified here.
//
// Dependency injection on computeTurn's own options (confirm, fetchStatus) exists so
// the orchestration logic below -- the decline short-circuit, the silent/unreadable
// distinction, decideTurn integration -- can be exercised by a plain Node test
// without a browser. The real bridge mechanics (ActionBridgeClient's hidden iframe,
// postMessage, a hanging or dead bridge) cannot be: Node has no DOM. Those stay a
// documented manual browser check (compute-turn.manual-check.md).

import { ActionBridgeClient, reviewActions } from "./runtime/action-transport.js";
import { decideTurn } from "./referee/referee.mjs";
import { normaliseReply } from "./referee/normalise.mjs";

export const HOSPITAL_ORIGIN = "https://shanti-hospital-desk.vercel.app";
export const INSURER_ORIGIN = "https://bharat-insure-desk.vercel.app";

// Our own limit, snappier than action-transport.js's built-in ones (10s to connect,
// 180s for an "execute" request) -- those are generous enough that a bridge never
// truly hangs forever, but far too slow for "is this desk silent" to feel immediate.
const BRIDGE_TIMEOUT_MS = 8000;

let rulesPromise = null;

/**
 * Load packages/referee/rules/in.json's committed copy, fetching it only once.
 * decideTurn loads no file itself (spec S3.7) -- this is the one place this site
 * loads it, same convention as read-status.js loading a desk's case data.
 *
 * :return: A promise of the parsed rules file.
 * :raises Error: When the file cannot be loaded -- never a fallback to a guessed limit.
 */
function loadRules() {
  if (!rulesPromise) {
    rulesPromise = fetch(new URL("./referee/rules/in.json", import.meta.url), { cache: "no-store" }).then((r) => {
      if (!r.ok) {
        rulesPromise = null;
        throw new Error(`referee/rules/in.json is unavailable: HTTP ${r.status}.`);
      }
      return r.json();
    });
  }
  return rulesPromise;
}

/**
 * Race a promise against a timeout, running `onTimeout` (to dispose the bridge
 * client) exactly once if the timeout wins.
 *
 * :param promise: The promise to race.
 * :param ms: The timeout, in milliseconds.
 * :param onTimeout: Called once if the timeout fires first.
 * :return: A promise that settles the same way `promise` does, or rejects on timeout.
 */
function withTimeout(promise, ms, onTimeout) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      onTimeout?.();
      reject(new Error("timed out"));
    }, ms);
    promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

/**
 * Fetch one desk's status over its bridge: connect an ActionBridgeClient to its
 * hidden iframe, call read_status, dispose. Never throws -- a timeout, a refusal, or
 * any other connection failure all come back as {kind: "timeout"}, which the caller
 * (resolveOutcome, below) turns into decideTurn's { silent: true } marker.
 *
 * :param origin: The desk's own origin, e.g. "https://shanti-hospital-desk.vercel.app".
 * :param claimNo: The claim number to ask about.
 * :return: {kind: "raw", value} on success, or {kind: "timeout", error}.
 */
export async function fetchDeskStatus(origin, claimNo) {
  const client = new ActionBridgeClient(`${origin}/bridge/action-bridge.html`);
  try {
    await withTimeout(client.connect(), BRIDGE_TIMEOUT_MS, () => client.dispose());
    const requestId = crypto.randomUUID();
    const value = await withTimeout(
      client.request("execute", { name: "read_status", args: { claim_no: claimNo }, requestId }),
      BRIDGE_TIMEOUT_MS,
      () => client.dispose()
    );
    return { kind: "raw", value };
  } catch (error) {
    return { kind: "timeout", error };
  } finally {
    client.dispose();
  }
}

/**
 * Ask the visitor once, naming both desk origins and why, before either is
 * contacted (spec S3.5). On "No", neither bridge connects -- computeTurn checks
 * this result before doing anything else, so there is no path where one desk gets
 * contacted and the other doesn't because of the answer here.
 *
 * :param claimNo: The claim number each desk will be sent. Shown in the prompt, since it
 *   is the only thing that leaves this page (the dialog prints each item's `arguments`).
 * :return: A promise of true if the visitor agreed to contact both desks.
 */
export function confirmContact(claimNo) {
  return reviewActions(
    [
      {
        action: "Ask Shanti Hospital desk",
        origin: HOSPITAL_ORIGIN,
        effect: "read",
        description: "Reads this claim's hospital-side status: stage, since when, and what it is waiting for. Never a diagnosis or a name.",
        arguments: { claim_no: claimNo },
      },
      {
        action: "Ask BharatInsure desk",
        origin: INSURER_ORIGIN,
        effect: "read",
        description: "Reads this claim's insurer-side status: since when, and what it is waiting for. Never a diagnosis or a name.",
        arguments: { claim_no: claimNo },
      },
    ],
    "Contact both desks about this claim?"
  );
}

/**
 * The result when the visitor declines. Not 'unclear': computeTurn's own result
 * for "I didn't ask" must never be mistaken for the referee's own "I asked, and it's
 * genuinely unclear" (spec S3.5).
 */
function declinedResult() {
  return {
    stage: null,
    turn: "declined",
    clock: null,
    disagreement: [],
    because: ["You chose not to contact the desks, so Chhutti has nothing to compare."],
    missing: "The visitor's consent to contact both desks.",
    askWhom: "Try again and select Confirm actions to ask both desks.",
    hospitalSilent: null,
    insurerSilent: null,
    sources: [],
  };
}

/**
 * The result when one or both desks answered with something normaliseReply could
 * not read. Deliberately NOT decideTurn's own silence rule: "did not answer" and
 * "sent something we could not read" are kept apart in `because` (a working review's
 * fix 1), and only the first is genuine silence.
 *
 * :param sides: The side name(s) ("hospital", "insurer") that sent something unreadable.
 */
function unreadableResult(sides) {
  const names = sides.join(" and ");
  const plural = sides.length > 1 ? "s" : "";
  return {
    stage: null,
    turn: "unclear",
    clock: null,
    disagreement: [],
    because: [`The ${names} desk${plural} sent something Chhutti could not read.`],
    missing: `A readable reply from the ${names} desk${plural}.`,
    askWhom: "This is a bug in that desk's bridge, not a disagreement -- it needs a developer, not the family.",
    hospitalSilent: sides.includes("hospital") ? false : null,
    insurerSilent: sides.includes("insurer") ? false : null,
    sources: [],
  };
}

/**
 * Turn one desk's raw outcome into decideTurn's input (or its { silent: true }
 * marker), keeping "did not answer" and "sent something unreadable" apart.
 *
 * :param side: "hospital" or "insurer".
 * :param claimNo: The claim number that was actually asked about.
 * :param outcome: fetchDeskStatus's return value.
 * :return: {forDecideTurn, silent, unreadable, raw}.
 */
function resolveOutcome(side, claimNo, outcome) {
  if (outcome.kind === "timeout") {
    return { forDecideTurn: { silent: true }, silent: true, unreadable: false, raw: null };
  }
  try {
    const normalised = normaliseReply(side, claimNo, outcome.value);
    return { forDecideTurn: normalised, silent: false, unreadable: false, raw: outcome.value };
  } catch {
    return { forDecideTurn: null, silent: false, unreadable: true, raw: outcome.value };
  }
}

/**
 * website_compute_turn's real implementation.
 *
 * :param claimNo: The claim number to ask both desks about.
 * :param options.now: Epoch milliseconds for the clock comparison and for timestamping
 *   `sources`. Defaults to the real clock; a test passes a fixed value.
 * :param options.confirm: Defaults to confirmContact. A test substitutes a stub that
 *   resolves true/false without opening a real dialog.
 * :param options.fetchStatus: Defaults to fetchDeskStatus. A test substitutes a stub
 *   that resolves {kind: "raw", value} or {kind: "timeout"} without a real bridge.
 * :return: decideTurn's result shape, plus hospitalSilent, insurerSilent and sources.
 */
export async function computeTurn(
  claimNo,
  { now = Date.now(), confirm = confirmContact, fetchStatus = fetchDeskStatus } = {}
) {
  const confirmed = await confirm(claimNo);
  if (!confirmed) {
    return declinedResult();
  }

  const askedAt = new Date(now).toISOString();
  const [hospitalOutcome, insurerOutcome] = await Promise.all([
    fetchStatus(HOSPITAL_ORIGIN, claimNo),
    fetchStatus(INSURER_ORIGIN, claimNo),
  ]);

  const hospital = resolveOutcome("hospital", claimNo, hospitalOutcome);
  const insurer = resolveOutcome("insurer", claimNo, insurerOutcome);

  const unreadableSides = [
    hospital.unreadable ? "hospital" : null,
    insurer.unreadable ? "insurer" : null,
  ].filter(Boolean);
  if (unreadableSides.length) {
    return unreadableResult(unreadableSides);
  }

  const rules = await loadRules();
  const result = decideTurn({
    hospital: hospital.forDecideTurn,
    insurer: insurer.forDecideTurn,
    now,
    rules,
  });

  return {
    ...result,
    hospitalSilent: hospital.silent,
    insurerSilent: insurer.silent,
    sources: [
      { who: "hospital", askedAt, said: hospital.raw },
      { who: "insurer", askedAt, said: insurer.raw },
    ],
  };
}
