// Registers Shanti Hospital desk's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
//
// read_status is one handler, written once in read-status.js and registered twice: here,
// as this page's own action, so hospital_desk's front agent can answer a status question
// itself (CHHUTTI_SPEC.md S3.3); and in bridge/bridge-actions.js, as the read this site
// shares with other agent sites through the action bridge. Both files import the same
// function so there is exactly one place that knows the data file's shape.
//
// billing_status is a small, separate, read-only concern (CHHUTTI_SPEC.md S3.3): whether
// the final bill is ready, and the non-payable amount the family would owe themselves.
// It is invented for this demo and kept out of data/hospital-cases.json on purpose: that
// file is the one shared, verbatim, with the insurer desk's own data, and billing is not
// part of that shared shape.

import { readStatus } from "./read-status.js";

// Invented billing figures, one claim at a time. "Non-payable" is the amount a cashless
// policy does not cover (for example a room-rent cap or a non-covered item), which the
// family pays the hospital themselves -- it is unrelated to whose turn it is on the
// discharge clock. No diagnosis and no patient name here or anywhere else in this site.
const BILLING = {
  "CH-1001": { final_bill_ready: false, non_payable_amount: 0 },
  "CH-1009": { final_bill_ready: false, non_payable_amount: 1450 },
  "CH-1017": { final_bill_ready: false, non_payable_amount: 0 },
  "CH-1023": { final_bill_ready: false, non_payable_amount: 2200 },
  "CH-1030": { final_bill_ready: true, non_payable_amount: 3100 },
  "CH-1035": { final_bill_ready: false, non_payable_amount: 0 },
  "CH-1040": { final_bill_ready: false, non_payable_amount: 980 },
  "CH-1045": { final_bill_ready: false, non_payable_amount: 1750 },
};

class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(SiteActions.readStatusAction());
    actions.register(SiteActions.billingStatusAction());
  }

  /**
   * Describe the hospital's own status read: stage, since-when and what it is waiting
   * for, for one claim. Never a diagnosis or a patient's name -- this site has no such
   * field, by policy (see hospital_desk's instructions).
   *
   * :return: The action definition.
   */
  static readStatusAction() {
    return {
      name: "read_status",
      description: "Reads this hospital's own-side status for one claim: its stage (admission or discharge-pending), when pre-authorisation was requested, when the discharge request was sent to the insurer, when the patient was released, and what the hospital is waiting for, if anything. Never returns a diagnosis or a patient's name -- there is no such field.",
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
            description: "The claim number. Never a name or a diagnosis.",
          },
        },
      },
      execute: SiteActions.readStatus,
    };
  }

  /**
   * Run the shared read_status handler.
   *
   * :param args: The validated arguments, with claim_no.
   * :return: A promise of the hospital schema, as read-status.js shapes it.
   */
  static readStatus(args) {
    return readStatus(args.claim_no);
  }

  /**
   * Describe the billing read: whether the final bill is ready, and the non-payable
   * amount. Read-only, and a separate concern from the discharge clock.
   *
   * :return: The action definition.
   */
  static billingStatusAction() {
    return {
      name: "billing_status",
      description: "Reads whether the final bill for one claim is ready, and the non-payable amount -- the part of the bill the cashless policy does not cover, which the family pays the hospital themselves. Unrelated to whose turn it is on the discharge clock.",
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
            description: "The claim number. Never a name or a diagnosis.",
          },
        },
      },
      execute: SiteActions.billingStatus,
    };
  }

  /**
   * Look up the billing figures for one claim.
   *
   * :param args: The validated arguments, with claim_no.
   * :return: {ok: true, claim_no, final_bill_ready, non_payable_amount} or
   *   {ok: false, reason} for an unknown claim_no.
   */
  static billingStatus(args) {
    const found = BILLING[args.claim_no];
    if (!found) {
      return { ok: false, reason: `No billing record on file for claim ${args.claim_no}.` };
    }
    return { ok: true, claim_no: args.claim_no, ...found };
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
