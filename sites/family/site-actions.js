// Registers Chhutti's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
//
// Task 1 stub: compute_turn returns a fixed shape so the network can be built, served
// and exercised end to end before the referee (Task 3) and the two desks' bridges
// (Tasks 4-5) exist. decideTurn and the real bridge calls replace ComputeTurn.execute
// without changing this file's registration or schema. See CHHUTTI_SPEC.md S3.4, S3.5.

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
   * Task 1 stub. Task 5 replaces this with a hand-built consent step followed by two
   * ActionBridgeClient calls (one per desk) and a call to packages/referee's
   * decideTurn -- see CHHUTTI_SPEC.md S3.4 and S3.5, and Task 5 of the implementation
   * plan. The shape returned here is the final shape; only the body changes.
   *
   * :param args: The validated arguments, with claim_no.
   * :return: {stage, turn, clock, disagreement, because, missing, askWhom, sources}
   */
  static computeTurn(args) {
    return {
      stage: "unclear",
      turn: "unclear",
      clock: { name: null, startedAt: null, deadlineAt: null, msLeft: null, breached: false },
      disagreement: [],
      because: [
        `Chhutti is not yet wired to either desk for claim ${args.claim_no}.`,
        "This is the Task 1 skeleton; Tasks 4 and 5 add the real bridges.",
      ],
      missing: "Both desks' live status.",
      askWhom: "Nobody yet -- this is a placeholder result, not a real finding.",
      sources: [],
    };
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
