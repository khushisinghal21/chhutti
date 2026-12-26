// Registers Chhutti's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
//
// compute_turn's real work is in compute-turn.js (Task 5; CHHUTTI_SPEC.md v1.5 S3.4,
// S3.5): the consent step, the two ActionBridgeClient calls, normaliseReply, and
// decideTurn. This file only registers it as a site action and, as a side effect,
// renders the SAME result into the page's #timeline (Task 7) -- the timeline is the
// one place a verdict is ever shown, whether it came from a live question through the
// chat or a sample case through app.js, never two separately-maintained displays of
// the same fact.

import { computeTurn } from "./compute-turn.js";
import { renderTimeline } from "./timeline.js";
import { buildComplaint } from "./complaint.js";
import { renderComplaintDraft } from "./complaint-view.js";
import { getLocale } from "./i18n.js";

let rulesPromise = null;

/**
 * Load packages/referee/rules/in.json's committed copy, fetching it only once.
 * compute-turn.js and timeline.js each load their own copy the same way (same
 * reasoning in each: no shared util module between these site files) -- this is the
 * third and does not change that convention.
 *
 * :return: A promise of the parsed rules file.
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

const GLOSSARY = {
  "pre-authorisation": "The insurer's one-time approval, before or at admission, that treatment will be covered. IRDAI gives the insurer up to one hour to decide (Master Circular on Health Insurance Business, 2024, Chapter I, paragraph 15).",
  "pre-authorization": "See pre-authorisation.",
  "cashless": "The hospital bills the insurer directly for covered treatment, so the family is not asked to pay upfront and then claim it back.",
  "discharge authorization": "The insurer's final go-ahead, after treatment, that lets the hospital release the patient without the family paying the covered amount first. IRDAI gives the insurer up to three hours after the hospital's request (Chapter I, paragraph 16).",
  "claim number": "The number this hospital and this insurer both use to refer to the same patient's case. Chhutti never asks for a diagnosis or a name -- only this number.",
};

class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(SiteActions.computeTurnAction());
    actions.register(SiteActions.draftComplaintAction());
    actions.register(SiteActions.glossaryAction());
  }

  /**
   * Describe the referee: decides whose turn it is for one claim. Plain code, not a
   * model -- the model only ever sees this action's result, never the two desks'
   * structured timestamps directly (spec S3.1, S3.4).
   *
   * :return: The action definition.
   */
  static computeTurnAction() {
    return {
      name: "compute_turn",
      description: "Decides whose turn it is for the given claim number: the hospital, the insurer, the family, or unclear. Call this whenever the family names or implies a claim number. Returns turn, clock, because, missing, askWhom and sources -- read all of them, especially because.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["claim_no"],
        properties: {
          claim_no: {
            type: "string",
            minLength: 1,
            maxLength: 40,
            description: "The claim number the family gave. Never a name or a diagnosis.",
          },
        },
      },
      execute: SiteActions.computeTurn,
    };
  }

  /**
   * Ask the visitor's consent, then both desks, then decide whose turn it is, then
   * render the result into #timeline -- a live question through the chat updates the
   * same display a sample case does, never a second one.
   *
   * :param args: The validated arguments, with claim_no.
   * :return: A promise of {stage, turn, clock, disagreement, because, missing,
   *   askWhom, hospitalSilent, insurerSilent, sources} -- the model reads exactly
   *   this, the same object the timeline rendered from.
   */
  static async computeTurn(args) {
    const result = await computeTurn(args.claim_no);
    const timeline = document.querySelector("#timeline");
    if (timeline) {
      await renderTimeline(timeline, result, { claimNo: args.claim_no, isSample: false });
    }
    return result;
  }

  /**
   * Describe the complaint draft. Text only -- there is no send action (spec S3.3, S6).
   *
   * :return: The action definition.
   */
  static draftComplaintAction() {
    return {
      name: "draft_complaint",
      description: "Drafts a complaint about a breached three-hour discharge window, citing the exact circular paragraph and the real breach timestamps, for the family to copy and send themselves. Call this only after compute_turn has shown turn 'insurer' with clock.name 'discharge' and clock.breached true -- pass that exact call's clock.startedAt and clock.deadlineAt back verbatim. Refuses (ok: false) if the window has not actually passed yet. Never claim it was sent -- there is no send action.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["claim_no", "discharge_request_received_at", "deadline_at"],
        properties: {
          claim_no: {
            type: "string",
            minLength: 1,
            maxLength: 40,
            description: "The claim number this complaint is about.",
          },
          discharge_request_received_at: {
            type: "number",
            description: "compute_turn's clock.startedAt (epoch milliseconds) from the call that showed the breach, passed back exactly as returned -- never re-typed or guessed.",
          },
          deadline_at: {
            type: "number",
            description: "That same call's clock.deadlineAt (epoch milliseconds), passed back exactly as returned.",
          },
        },
      },
      execute: SiteActions.draftComplaint,
    };
  }

  /**
   * Build the complaint draft and render it as a copy-to-clipboard view (plan Task
   * 10 Step 2) -- the same "render into the page, not only the chat" pattern
   * compute_turn's own timeline follows.
   *
   * :param args: The validated arguments, with claim_no, discharge_request_received_at
   *   and deadline_at.
   * :return: A promise of {ok: true, draft, note, usedLocale} or {ok: false, reason}.
   */
  static async draftComplaint(args) {
    const rules = await loadRules();
    const result = buildComplaint(
      args.claim_no,
      args.discharge_request_received_at,
      args.deadline_at,
      getLocale(),
      rules
    );
    const container = document.querySelector("#complaint-draft");
    if (container) {
      renderComplaintDraft(container, result);
    }
    return result;
  }

  /**
   * Describe the glossary lookup. Never touches a desk or a claim (spec S3.3).
   *
   * :return: The action definition.
   */
  static glossaryAction() {
    return {
      name: "glossary",
      description: "Looks up one insurance or hospital term, such as pre-authorisation or discharge authorization, in Chhutti's own glossary.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["term"],
        properties: {
          term: {
            type: "string",
            minLength: 1,
            maxLength: 60,
            description: "The term to look up, in English.",
          },
        },
      },
      execute: SiteActions.glossary,
    };
  }

  /**
   * Look up a term.
   *
   * :param args: The validated arguments, with term.
   * :return: {ok, definition} or {ok: false, reason}
   */
  static glossary(args) {
    const key = args.term.trim().toLowerCase();
    const definition = GLOSSARY[key];
    if (!definition) {
      return { ok: false, reason: `"${args.term}" is not in Chhutti's glossary.` };
    }
    return { ok: true, term: args.term, definition };
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
