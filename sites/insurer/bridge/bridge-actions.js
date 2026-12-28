// The actions this site shares with other agent sites, through its action bridge.
// The build names this file in bridge/agent-manifest.json. When another site's assistant
// calls this site, the bridge loads it in a hidden frame on this site's origin, which has
// no page. Only the names in the manifest's "actions.agentTools" reach a partner's agents.
//
// BharatInsure desk shares exactly one action, read_status -- the same lookup its own
// page uses (site-actions.js), through the same read-status.js function, so a partner's
// agent and this site's own agent read identical facts and the same policy against
// naming a diagnosis or a patient. The desk shares no write: it never books, orders or
// changes a claim, here or on its own page.
import { read_status } from "../read-status.js";

class BridgeActions {
  /**
   * The sites allowed to call read_status, as exact origins with no path. Chhutti is
   * the only site that asks BharatInsure desk about a claim -- never "*": a claim's
   * stage and timestamps are not public page content, so every caller is named.
   */
  static CALLERS = [
    "https://chhutti-family.vercel.app",
  ];

  /**
   * Register the one shared read. BharatInsure desk shares no write.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(BridgeActions.readStatusAction());
  }

  /**
   * Describe the shared read_status action. Same name and input as the page's own
   * action (site-actions.js), so the network's instructions fit both; its outputSchema
   * is exactly the page's, so a malformed reply from a code change on either side
   * fails validation before a partner, or this site's own agent, ever sees it.
   *
   * :return: The action definition.
   */
  static readStatusAction() {
    return {
      name: "read_status",
      description: "Reads BharatInsure's own record for one claim number: the pre-authorisation and discharge-authorization timestamps BharatInsure holds, and what BharatInsure is waiting for, if anything. Does not report a stage -- only the hospital desk does. Never returns a diagnosis or a patient's name -- this desk holds neither.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.CALLERS,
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
      execute: BridgeActions.readStatus,
    };
  }

  /**
   * Run the shared lookup -- identical code path to the page's own action.
   *
   * :param args: The validated arguments, with claim_no.
   * :return: A promise of the insurer schema's shape for that claim.
   * :raises Error: When claim_no is not one of BharatInsure's claims.
   */
  static readStatus(args) {
    return read_status(args.claim_no);
  }
}

// The bridge calls the module's registerActions export.
export const registerActions = BridgeActions.registerActions;
