// The actions this site shares with other agent sites, through its action bridge.
// The build names this file in bridge/agent-manifest.json. When another site's assistant
// calls this site, the bridge loads it in a hidden frame on this site's origin, which has
// no page. Only the names in the manifest's "actions.agentTools" reach a partner's agents.
//
// Exactly one action is shared: read_status(claim_no) (CHHUTTI_SPEC.md S3.3). It is the
// same handler this site's own front agent calls through site-actions.js -- one function,
// written once in ../read-status.js, registered twice. A hidden frame has no page, so
// read-status.js never reads the page; it fetches data/hospital-cases.json, a public file
// beside this site, exactly as the page's own copy of the action does.
import { readStatus } from "../read-status.js";

/**
 * Shares this site's one read with the partner sites that call its network.
 *
 * A partner's agent calls it from the partner's page. It runs here, in a hidden frame on
 * this site's own origin, with this site's own code. Nothing here can see the page or
 * what one visitor did on it.
 */
class BridgeActions {
  /**
   * The only site allowed to call this read, as its exact origin. Never "*" (spec S3.2:
   * this is what callerOrigins checks against event.origin, client-side, since there is
   * no server here to send a CORS header).
   */
  static CALLERS = [
    "https://chhutti-family.vercel.app",
  ];

  /**
   * Register the one shared read. This site shares no write.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(BridgeActions.readStatusAction());
  }

  /**
   * Describe the shared read: the page's own "read_status" action has the same name and
   * input, so the network's instructions fit both.
   *
   * outputSchema matches the hospital schema from CHHUTTI_SPEC.md v1.5 S3.3 exactly:
   * {claim_no, stage, preauth_requested_at, discharge_request_sent_at, released_at,
   * waiting_for}, every field ALWAYS required. This is load-bearing, not decorative:
   * the runtime validates every result against it (runtime/actions.js,
   * ActionRegistry.execute) before the reply ever leaves this origin, so a malformed
   * reply fails here rather than reaching the family site. The runtime's action schema
   * subset has no null type and no oneOf (see ../read-status.js's file comment), so a
   * time that has not happened is the string "" and "nothing to wait on" is the string
   * "none" -- never an absent key. An earlier version made every field but claim_no
   * and stage optional and omitted null-valued ones instead, which both diverged from
   * the insurer desk's own convention and meant a real reply (which always sends every
   * field, per read-status.js) was never actually exercising this schema's required
   * list the way it looked like it was.
   *
   * :return: The action definition.
   */
  static readStatusAction() {
    return {
      name: "read_status",
      description: "Reads this hospital's own-side status for one claim: its stage (admission or discharge-pending), when pre-authorisation was requested, when the discharge request was sent to the insurer, when the patient was released, and what the hospital is waiting for, if anything. Never returns a diagnosis or a patient's name -- there is no such field.",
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
            description: "The claim number. Never a name or a diagnosis.",
          },
        },
      },
      outputSchema: {
        type: "object",
        additionalProperties: false,
        required: [
          "claim_no",
          "stage",
          "preauth_requested_at",
          "discharge_request_sent_at",
          "released_at",
          "waiting_for",
        ],
        properties: {
          claim_no: {
            type: "string",
            minLength: 1,
            maxLength: 40,
          },
          stage: {
            type: "string",
            enum: ["admission", "discharge-pending"],
          },
          // "" means that time has not happened -- never absent, never null.
          preauth_requested_at: {
            type: "string",
            maxLength: 40,
          },
          discharge_request_sent_at: {
            type: "string",
            maxLength: 40,
          },
          released_at: {
            type: "string",
            maxLength: 40,
          },
          waiting_for: {
            type: "string",
            enum: ["none", "hospital_document", "insurer_response", "family_document"],
          },
        },
      },
      execute: BridgeActions.readStatus,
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
}

// The bridge calls the module's registerActions export.
export const registerActions = BridgeActions.registerActions;
