// Registers BharatInsure desk's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
//
// This desk is read-only: it never books, orders or changes a claim, so neither action
// here is "write" or "irreversible" -- both are "read".

import { read_status } from "./read-status.js";

// A small, separate glossary of policy terms and claim-history vocabulary -- the
// insurer_claims agent's own concern, kept apart from read_status so that a question
// about what a clause means never needs a claim number, and a question about one
// claim's status never needs this list. Deliberately generic: no claim-specific facts,
// no diagnosis, no patient name.
const POLICY_TERMS = {
  "co-payment": "The share of a covered expense the policyholder pays themselves, as a fixed percentage set by the policy. BharatInsure pays the rest; it is not a penalty for a late claim.",
  "copay": "See co-payment.",
  "waiting period": "The time after a policy starts, or after it is renewed with a new condition added, before BharatInsure will pay a claim for that condition.",
  "room rent limit": "A cap, usually a percentage of the sum insured, on the hospital room charge BharatInsure will pay in a day. Charges above it are the policyholder's share, not BharatInsure's.",
  "claim history": "The record of what has happened on a claim so far: when pre-authorisation and discharge authorization were requested, received and decided. BharatInsure's desk can read status for one claim number, but keeps no record of a patient's treatment.",
  "sum insured": "The most BharatInsure will pay in a policy year across all claims on that policy.",
};

class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(SiteActions.readStatusAction());
    actions.register(SiteActions.policyTermsAction());
  }

  /**
   * Describe the status lookup: the insurer_desk agent's only way to answer a stage,
   * since-when or waiting-for-what question about one claim.
   *
   * :return: The action definition.
   */
  static readStatusAction() {
    return {
      name: "read_status",
      description: "Reads BharatInsure's own record for one claim number: the pre-authorisation and discharge-authorization timestamps BharatInsure holds, and what BharatInsure is waiting for, if anything. Does not report a stage -- only the hospital desk does. Never returns a diagnosis or a patient's name -- this desk holds neither. Call this whenever asked how long a claim has been waiting, or what is being waited on.",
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
            description: "The claim number to look up, such as \"CH-1001\". Never a name or a diagnosis.",
          },
        },
      },
      outputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["claim_no", "preauth_decided_at", "discharge_request_received_at", "discharge_authorized_at", "waiting_for"],
        properties: {
          // No "stage" (CHHUTTI_SPEC.md v1.5 S3.3, fix 1): the referee takes stage from
          // the hospital only. An earlier version required and sent one here anyway,
          // which decideTurn correctly rejected as a field outside the insurer schema.
          claim_no: { type: "string", minLength: 1, maxLength: 40, description: "The claim number this status is for." },
          preauth_decided_at: { type: "string", maxLength: 40, description: "When BharatInsure decided pre-authorisation, in ISO 8601, or \"\" when not yet decided or not tracked at this stage." },
          discharge_request_received_at: { type: "string", maxLength: 40, description: "When BharatInsure received the hospital's discharge authorization request, in ISO 8601, or \"\" when none has been received." },
          discharge_authorized_at: { type: "string", maxLength: 40, description: "When BharatInsure granted final (discharge) authorization, in ISO 8601, or \"\" when not yet granted." },
          waiting_for: { type: "string", enum: ["none", "insurer_response", "hospital_document", "family_document"], description: "What BharatInsure is waiting on, or \"none\"." },
        },
      },
      execute: SiteActions.readStatus,
    };
  }

  /**
   * Run the shared lookup.
   *
   * :param args: The validated arguments, with claim_no.
   * :return: A promise of the insurer schema's shape for that claim.
   * :raises Error: When claim_no is not one of BharatInsure's claims.
   */
  static readStatus(args) {
    return read_status(args.claim_no);
  }

  /**
   * Describe the policy-terms glossary lookup. Never touches a claim (no claim_no
   * input at all), so it cannot leak anything about one.
   *
   * :return: The action definition.
   */
  static policyTermsAction() {
    return {
      name: "policy_terms",
      description: "Looks up one policy or claims-process term, such as co-payment, waiting period or room rent limit, in BharatInsure's own glossary. Takes no claim number and returns none.",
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
      execute: SiteActions.policyTerms,
    };
  }

  /**
   * Look up a term.
   *
   * :param args: The validated arguments, with term.
   * :return: {ok: true, term, definition} or {ok: false, reason}.
   */
  static policyTerms(args) {
    const key = args.term.trim().toLowerCase();
    const definition = POLICY_TERMS[key];
    if (!definition) {
      return { ok: false, reason: `"${args.term}" is not in BharatInsure's glossary.` };
    }
    return { ok: true, term: args.term, definition };
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
