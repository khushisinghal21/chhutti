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
      description: "Drafts a complaint citing the exact circular paragraph, for the family to copy and send themselves. Never claim it was sent -- there is no send action.",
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
            description: "The claim number this complaint is about.",
          },
        },
      },
      execute: SiteActions.draftComplaint,
    };
  }

  /**
   * Build the complaint text. Task 10 replaces the body with the real verdict's
   * timestamps, read from a prior compute_turn call; the citation text is final now.
   *
   * :param args: The validated arguments, with claim_no.
   * :return: {draft, note}
   */
  static draftComplaint(args) {
    return {
      draft: [
        `Subject: Delay beyond the three-hour discharge window -- claim ${args.claim_no}`,
        "",
        "Under the Master Circular on Health Insurance Business, 2024 (IRDAI, Chapter I,",
        "paragraph 16): \"Insurer shall grant final authorization within three hours of",
        "the receipt of discharge authorization request from the hospital... If there is",
        "any delay beyond three hours, the additional amount if any charged by the",
        "hospital shall be borne by the insurer from shareholder's fund.\"",
        "",
        `Claim ${args.claim_no} has exceeded this three-hour window. I am asking the`,
        "insurer to grant final authorization immediately and to confirm, in writing,",
        "that any additional hospital charge arising from this delay will be borne by",
        "the insurer from its shareholder's fund, as paragraph 16(b) requires.",
      ].join("\n"),
      note: "This is a draft for you to review, copy and send yourself -- Chhutti has not sent anything.",
    };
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
