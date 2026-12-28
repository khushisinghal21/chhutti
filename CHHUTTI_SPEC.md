# Chhutti — spec and architecture

**Version 2.1 · 28 December 2026 · for the Open Agentic Web Challenge (Cognizant AI Lab), due 11 January 2027, 21:30 IST (8:00 am Pacific)**

> Changes are listed at the bottom under **Changelog**. v2.1 adds the LICENSE and the desk kit, and rewrites git history (on the project owner's explicit decision) to redact judge names. v2.0 builds and runs the four-arm evidence: 30 committed cases, arm C (the referee itself) scoring 30/30 with no AI needed, `/evidence` rendering it. v1.9 confirms resilience with real browser timing evidence for a hanging bridge and a dead path, and confirms the bundled snapshot works with both desks genuinely down. v1.8 rebuilds the complaint draft to cite `rules/in.json`'s circular text directly instead of a hand-typed (and slightly overclaiming) copy, adds real breach timestamps, and gives it a copy-to-clipboard view with no send button. v1.7 fixes an on-time case's bare, context-free sentence and adds a regression checker for the hospital desk's refusal policy. v1.6 adds a three-way language toggle (English, Hindi, Hinglish) over a new `ruleId`-driven localizer, detailed in the new §3.10. v1.5 fixes a real bug caught by running all 8 sample cases through the actual desk code rather than hand-made inputs — the two desks sent inconsistent, partly-optional reply shapes that `decideTurn` rejected outright — by introducing one wire format both desks follow and a `normaliseReply` translation layer; switches the sample data from fixed calendar dates to minutes-before-the-visit, so a demo case never goes stale; copies the referee into the family site itself, since Vercel only ever publishes `sites/family/`; and hardens the model proxy's spending guard. v1.4 made the India rules a single data file, fixed two untrue referee sentences, added a fourth evaluation arm, and tightened the competitive framing and scope. v1.3 corrected the bridge *transport* a second time and added judge-alignment wording that v1.4 removed (the underlying features stayed). v1.2 corrected it once already; v1.1 removed `sly_data` and first reordered the referee's rules.
>
> **Domain:** the family site is `chhutti-family.vercel.app`. `chhutti.vercel.app` belongs to a Vercel project outside this account and could not be claimed, so nothing here may trust it. All three sites were deployed on 28 December, and both desks' `callerOrigins` name only the family site's real address.

Chhutti tells a patient's family in India who is holding up a cashless hospital discharge, and why. It is one submitted site — the family site — backed by two companion desk sites, and it answers the question by calling each desk's own typed status check directly, as plain code, and comparing the two clocks against one published rules file.

---

## 1. The regulation this is built on (verified)

The **Master Circular on Health Insurance Business, 2024** (IRDAI, issued 29 May 2024), **Chapter I**, states two separate timers for a cashless claim:

> **15) Cashless facility for health insurance — Approval:** Insurer shall decide on the request for cashless authorization immediately but not more than **one hour** of receipt of request.
>
> **16) Final authorization for Discharge from the hospital:** a. Insurer shall grant final authorization within **three hours** of the receipt of discharge authorization request **from the hospital**. In no case, the policyholder shall be made to wait to be discharged from the Hospital. b. If there is any delay beyond three hours, the additional amount if any charged by the hospital shall be **borne by the insurer from shareholder's fund**.

The identical two rules also appear, under different numbering, in the companion **Master Circular on Protection of Policyholders' Interests, 2024**, clause **3(i)**, 1 and 2. Chhutti cites the Health Insurance Business circular's **Chapter I, paragraph 16** as the primary source for the discharge rule and paragraph 15 for the admission rule — never swap the two circulars' numbering.

**This text, its paragraph numbers, the two time limits, the breach consequence, and the two complaint templates (English and Hindi) live in exactly one file: `packages/referee/rules/in.json` (§3.7).** Nothing elsewhere in the codebase hardcodes a limit, a paragraph number, or the rule text — the referee, the source panel, the drafted complaint, and the evaluation harness all read this same file.

**On the effective date.** The circular took effect **immediately** on issue (29 May 2024). 31 July 2024 was the date IRDAI set for insurers' own systems and processes to be ready to comply — not the date the rule itself began.

Source (not yet irdai.gov.in itself — see the open item below): `actuariesindia.org/.../Master Circular on Health Insurance Business 2024.pdf` and `caalley.com/irdai_mc/MC_Protection_of_Policyholders_interests_2024.pdf`.

**Open item, unresolved:** a working deep link on `irdai.gov.in` itself has not been found yet. Find the official URL before the video and the submission description cite anything; do not cite a mirror in the final materials. `rules/in.json`'s `source_url` fields stay `null` until it is found.

Three consequences for the product, all load-bearing:

1. **The clock starts on the insurer's *receipt* of the hospital's discharge request** — not on the hospital's claim that it sent one. Both sides *agreeing* nothing has been sent yet is the clean "clock hasn't started" surprise; one side claiming an event the other denies is a disagreement, and Chhutti must not resolve that dispute by picking a side.
2. **There are two clocks, not one.** One hour for admission pre-authorisation (paragraph 15), three hours for discharge (paragraph 16). Chhutti tracks both.
3. **Breaching the three hours has a named consequence** — the insurer pays the extra hospital charge out of shareholder's funds. That sentence is what the drafted complaint cites.

**Honest framing for the judges and the README.** Chhutti does not claim to know the true national delay figure. Two sources conflict: a LocalCircles survey reporting six in ten claimants waiting 6–48 hours, and industry reporting that ~97% of discharges clear within three hours. Chhutti's claim is narrower: *when* a discharge is stuck, the family currently cannot see which side is holding it. (Both figures stay flagged as unverified; neither goes in the video.)

---

## 2. What is real and what is invented

- The **regulation, the two clocks and the shareholder's-fund consequence** are real and cited.
- The **hospital, the insurer, the patient, the claim and every timestamp** are invented.
- **No diagnosis, and no patient name, exists anywhere in Chhutti's published files.** A case data file is a *public* file — the same as the manifest — so anything placed in it is published, whatever rule is written over it. The refusal Chhutti demonstrates is **a policy, not a redaction**: the hospital and insurer desks' front agents are instructed to refuse to discuss a diagnosis or a patient's name categorically, whether or not such a field exists, and the demo proves that by asking one of them directly (§5.2).
- Every page carries the standing banner: *Shanti Hospital and BharatInsure are invented. No real hospital, insurer or patient is involved. Sample data only.*
- Chhutti connects to **no real hospital system, no NHCX, no insurer API**.

---

## 3. Architecture

### 3.1 The one idea

> **The model reads and writes. Plain code decides — and plain code is also what talks to the other side.**

Chhutti is the **family's own agent** — not a neutral platform sitting between the hospital and the insurer, and not either of theirs. It works for the family asking the question. An LLM understands the family's question in Hindi or English and turns a verdict into a sentence. It never decides whose turn it is, and it is never handed the two desks' structured timestamps to relay. The referee — plain code running as a registered site action — is what contacts each desk and reads its status. The model only ever sees a claim number going in and a finished verdict coming back.

**The model is instructed not to contradict the referee's verdict — it is not architecturally prevented from doing so.** An earlier version of this document claimed the model "cannot" contradict the referee; that overstated it. The model receives the referee's `because`/`missing`/`askWhom` text and is told to paraphrase it faithfully, in the family's language, without adding a cause the referee did not return. Whether it actually does so, across every sample case and in both languages, is something the evaluation (§5.1) measures and reports — including every mismatch — rather than something the architecture guarantees by construction.

Two channels, each suited to what it carries:

- **The conversational channel** (agent-to-agent peer linking, per `skills/agentify-website/references/linking.md`: text in, text out, no structured private context) — used only for genuinely conversational things: a general question put to a desk, or the diagnosis-refusal demo. Never used for the turn decision.
- **The bridge channel** — used only by the referee, to fetch each desk's status directly. **This is not an HTTP endpoint.** It is the challenge repo's own cross-site action-bridge mechanism: each desk hand-writes `bridge/bridge-actions.js`, and the caller's runtime loads the build-generated `bridge/action-bridge.html` into a **hidden iframe**, talking to it over `postMessage` through `ActionBridgeClient` in `runtime/action-transport.js` (already part of the copied reference runtime — nothing new to build there). `connect()`, then `request("execute", {name, args, requestId})`, then `dispose()`. `conformance/check_partner.mjs` checks exactly this — "the action bridge loads."

**What makes this more than a filtered chatbot wearing two hats.** The challenge's public entrant list already includes a close neighbour — a made-up-bank-sites project with consent cards, plain code doing the sums, and a drafted letter, built on Indian financial rules. Made-up desks, an Indian regulation, and a drafted complaint are, on their own, not enough to stand apart from that. What is: **two parties giving conflicting accounts of the same event, and a neutral referee that says whose turn it is or admits it can't tell.** Chhutti's own framing, in the README, the submission, and the video, leads with that sentence — not with the regulation, and not with the fact that the desks are invented — and does not copy any other entrant's wording, design, or claim to be the first or only project of its kind.

### 3.2 Three origins

Three separate Vercel projects. **Only the family site is submitted to the hackathon** — the two desks are supporting infrastructure.

| Role | Origin | Network URL | Front agent | Submitted? |
| --- | --- | --- | --- | --- |
| Family site (the submission) | `chhutti-family.vercel.app` | `/agents/chhutti` | `chhutti` | **Yes — the only entry** |
| Hospital desk | `shanti-hospital-desk.vercel.app` | `/agents/hospital_desk` | `hospital_desk` | No — supporting site |
| Insurer desk | `bharat-insure-desk.vercel.app` | `/agents/insurer_desk` | `insurer_desk` | No — supporting site |

Each desk's agent knows **only its own side**. Its `read_status` action definition (in `bridge/bridge-actions.js`) answers only for `callerOrigins: ["https://chhutti-family.vercel.app"]` — a field the auto-generated `bridge/action-bridge.html` checks against `event.origin` at runtime, client-side, not a server CORS header, since there is no server here to send one.

**What the bridge does *not* do:** it does not hide `hospital-cases.json` or `insurer-cases.json`. Those stay public files, fetchable by anyone, exactly like the manifest (§2). `callerOrigins` limits who gets a convenient typed *answer* through the bridge call; it is not, and must never be described as, a way to keep the underlying data private. The data is already safe to publish only because it never contains a diagnosis or a name (§2) — the bridge adds convenience and a consistent shape, not confidentiality.

### 3.3 Agent networks, and what each agent can and cannot do

**Family site — `chhutti`** (3 agents, all actually wired into `chhutti`'s `tools`)

| Agent | Job | Tools |
| --- | --- | --- |
| `chhutti` *(front)* | Understands the question in Hindi or English, calls the referee with a claim number, says one sentence back. Can also ask either desk a free-text question (e.g. for the refusal demo) over the conversational peer link. | `hospital_desk` peer network (text only), `insurer_desk` peer network (text only), `website_compute_turn(claim_no)`, `explainer`, `escalation` |
| `escalation` | Drafts a complaint citing the exact circular paragraph, for the family to **read, copy and send themselves** — there is no send action. | `website_draft_complaint` |
| `explainer` | Answers "what does pre-authorisation mean," from the site's own glossary. Never touches a desk. | `website_glossary` |

Both `website_compute_turn`, `website_draft_complaint` **and** `website_glossary` are registered in `actions.agentTools` as strings — all three.

**Hospital desk — `hospital_desk`** (2 agents + 1 bridge module)

| Component | Job |
| --- | --- |
| `hospital_desk` *(front agent)* | Conversational side: answers general questions about the stage, using its **own** `website_read_status` tool (the same `read_status` handler the bridge module exposes cross-site — see below), and refuses, on principle, any question about a diagnosis or a patient's name. |
| `hospital_billing` | Whether the final bill is ready, and the non-payable amount. |
| `bridge/bridge-actions.js` (hand-written) | Exports `registerActions`, registering exactly one action: `read_status(claim_no)`, with `effect:"read"`, `availability:"bridge"`, `callerOrigins: ["https://chhutti-family.vercel.app"]`, and an `outputSchema` matching the hospital schema below — so a malformed reply fails the runtime's own `validateData` before it ever leaves this origin. `build_network.mjs` auto-generates `bridge/action-bridge.html` and `bridge/agent-manifest.json` from this; neither is hand-edited. |

**One handler, registered twice:** `read_status(claim_no)` is written once, in `bridge/bridge-actions.js`. It is registered (a) as `website_read_status` in `hospital_desk`'s own `actions.agentTools` and its front agent's `tools`, so the front agent can actually answer a status question — and (b) for cross-site use through `action-bridge.html`, which the family site's own code reaches directly with `ActionBridgeClient` (§3.5). Same code, two callers.

**Hospital status schema — fixed, not generic, in two forms.** `decideTurn` needs named timestamps, so a generic `{stage, since, waiting_for}` triple cannot connect to it — and the two forms matter, because confusing them is exactly the bug a working review caught (both desks' real replies, run through `decideTurn` unchanged, threw on every one of the 8 sample cases):

- **The wire format** — what each desk's `read_status` actually sends, and what its `outputSchema` actually validates. The runtime's action-schema subset has no null type and no optional-field union (`runtime/actions.js`), so **every field is always present, with no exceptions**: a time that has not happened is the string `""`, never omitted and never `null`; "nothing to wait on" is the string `"none"`, never `null`. **The insurer's wire reply never has a `stage` field at all** — only the hospital's does; an earlier version of this desk's code required and sent one anyway, which is exactly what `decideTurn` rejected as a field outside its schema.
  ```
  hospital (wire): { claim_no, stage, preauth_requested_at, discharge_request_sent_at, released_at, waiting_for }
  insurer  (wire): { claim_no, preauth_decided_at, discharge_request_received_at, discharge_authorized_at, waiting_for }
  waiting_for (wire) ∈ { "hospital_document", "insurer_response", "family_document", "none" }
  ```
- **`decideTurn`'s own format** — epoch-millisecond numbers, with real `null` for "has not happened" or "nothing to wait on". This is what §3.4 already described, and it does not change.

**`normaliseReply(side, expectedClaimNo, reply)`** (`packages/referee/normalise.mjs`) is the translation between them — the only place `""`/`"none"` become `null` and ISO text becomes epoch milliseconds. It is pure, sits beside the referee, and is exactly as strict as `decideTurn` itself: it throws on a date with no explicit UTC offset, a date it cannot parse, a field outside the expected set (missing or extra), or a `claim_no` that doesn't match the one actually asked about. `website_compute_turn` calls it, once per desk, before calling `decideTurn` — `decideTurn` itself is unchanged and stays exactly as strict as before (`test_malformed_bridge_reply_is_rejected`).

Both desks' `read_status` handlers validate their own wire reply against their `outputSchema` before returning it (reject, never coerce), and `normaliseReply` validates again on the way into `decideTurn`.

**Insurer desk — `insurer_desk`** (2 agents + 1 bridge module), the mirror image, over `insurer-cases.json`, with its own `bridge/bridge-actions.js` and the insurer schema above.

**Sample case times never go stale.** Both `data/*-cases.json` files store each time as `"<field>_minutes_ago"` — minutes before whenever `read_status` is actually called — not a fixed calendar date. A fixed date demo's clocks silently drift later and later every day after it was written; this doesn't, because `read_status` reads the clock once per reply (rounded down to the minute) and computes each wire timestamp relative to that instant. Production callers (the page, the bridge) call `readStatus`/`read_status` with no override and get the real clock; a test or the evaluation harness passes a fixed `now` explicitly, so their results never change. The 8 demo cases' verdicts, and whether each clock reports breached, are identical whether `now` is 25 December 2026, 12 January 2027, or 19 January 2027 — confirmed by running all three through the real pipeline, not asserted.

**Where the referee's code actually runs.** `packages/referee/` (the referee, `normaliseReply`, and `rules/in.json`) is the only place any of it is edited. Vercel only ever publishes `sites/family/` — a browser cannot fetch a file outside the site it loaded — so `node scripts/copy-referee.mjs` copies all three into `sites/family/referee/`, and that copy is committed (deployment needs no build step). `scripts/copy-referee.mjs --check` fails, naming the file, if the copy has drifted from the source; this runs before every commit that touches `packages/referee/`.

**A published permissions table.** The README states, in one row per component — `chhutti`, `escalation`, `explainer`, `hospital_desk`, `hospital_billing`, `insurer_desk`, `insurer_claims`, and the referee itself — what it can read, what it can do, and what it cannot do, plainly stating that **no agent can send anything, and no agent decides whose turn it is.** This is not a restatement of the architecture for its own sake: a reader should be able to see each agent's limits without reconstructing them from the HOCON.

### 3.4 The referee

Split on purpose: a pure decision function, exhaustively unit-tested with no network in sight, wrapped by an async site action that does the two real bridge calls (through a hidden iframe each) and hands their results to the pure function.

```
// pure — no I/O, fully deterministic, unit-tested per rule. `rules` is the
// parsed contents of packages/referee/rules/in.json (or an identically-
// shaped test copy) -- decideTurn loads no file itself and has no fallback
// limit; a missing or malformed rules object throws.
decideTurn({ hospital, insurer, now, rules }) -> {
  stage,     // 'admission' | 'discharge-pending' | 'cleared' | 'unclear'
  turn,      // 'hospital' | 'insurer' | 'family' | 'nobody' | 'unclear'
  clock: { name, startedAt | null, deadlineAt | null, msLeft | null, breached },
  disagreement: [],   // fields where the two sides' answers conflict
  because: [],        // ordered, plain-language sentences -- user-facing copy,
                       // never a claim the data doesn't support (see "wrong
                       // sentence" and "unsupported sentence" below)
  missing: null,       // set only when turn is 'unclear': the one fact that
                        // would resolve it, e.g. "the insurer has not logged
                        // receipt of the discharge request"
  askWhom: null,       // set alongside missing: who can supply it, e.g. "ask
                        // the insurer to confirm, or ask the hospital for
                        // proof of sending"
}

// async — the only thing that touches an iframe. For each desk:
// connect an ActionBridgeClient, request 'read_status', dispose, with our
// own 8-second limit (action-transport itself imposes none). A timeout,
// a refusal, or a malformed reply all become { silent: true } for that side.
website_compute_turn(claim_no) -> { ...decideTurn()'s fields,
  hospitalSilent, insurerSilent,
  sources: [  // who said what, and when -- built from the referee's own
              // result and the wrapper's own fetch timestamps, never
              // written or paraphrased by the model
    { who: 'hospital', said: { ...hospital schema fields... }, recordedAt: isoTimestamp,
      askedAt: isoTimestamp, rule: { chapter: 'Chapter I', paragraph: '16', title: '...' } },
    { who: 'insurer',  said: { ...insurer schema fields... },  recordedAt: isoTimestamp,
      askedAt: isoTimestamp, rule: { chapter: 'Chapter I', paragraph: '16', title: '...' } },
  ]
}
```

`sources` is rendered under every verdict as an expandable panel — each fact used, with its source (which desk), the time the desk recorded, the time Chhutti asked, and the rule that applies, by paragraph, with a link once one exists (§1). It is built entirely from the referee's result and the async wrapper's own timestamps; the model never writes it. In sample-case mode (`?mock=1`, §3.9), it is labelled as sample data, not presented as live.

**Rule order**, stopping at the first that matches:

1. **A desk is silent** (its bridge timed out, was refused, or replied with something that failed schema validation) → `turn: 'unclear'`, `because` names which desk, no clock from a silent side.
2. **Admission pre-authorisation open** (`hospital.stage === 'admission'` and `insurer.preauth_decided_at` is null) → `turn: 'insurer'`, the clock named `pre-authorisation`, with its limit read from `rules.rules.admission_preauth.limit_minutes` (60).
3. **Authorised and released** (`insurer.discharge_authorized_at` set, `hospital.released_at` set) → `stage: 'cleared'`, `turn: 'nobody'`.
4. **Authorised, not released** → `turn: 'hospital'`.
5. **The records conflict** — exactly one side reports an event the other doesn't: `hospital.discharge_request_sent_at` is set and `insurer.discharge_request_received_at` is null, *or* the reverse → `turn: 'unclear'`, `disagreement` lists the field, `because` states both claims, **neither side is blamed**. (A sent time earlier than the receipt time, with *both* fields set, is normal — not a conflict; show both and fall through.)
6. **The insurer is waiting on a hospital document** (`insurer.waiting_for === 'hospital_document'`) → `turn: 'hospital'`. The three-hour clock is still computed and shown from `insurer.discharge_request_received_at` if one exists. `because` states only **when the clock began and when it ends** — it makes **no claim about pausing, in either direction**. An earlier version said the clock "does not pause," which is not something the circular states either way; this version says neither.
7. **Waiting on the family** (`insurer.waiting_for === 'family_document'`) → `turn: 'family'`.
8. **Both sides agree no discharge request exists yet** → `turn: 'hospital'`, the three-hour clock **has not started**. This is the demo's surprise case.
9. **The insurer has a receipt timestamp** (and nothing above matched) → `turn: 'insurer'`, the three-hour clock runs from that timestamp, with its limit read from `rules.rules.discharge_authorization.limit_minutes` (180). `because` says the insurer should respond "before the three-hour clock runs out" **only while that is still true** — once `clock.breached` is true, it instead says the clock "has already run out." An earlier version always said "before it runs out," which became false the moment the clock was breached.
10. Anything not covered → `turn: 'unclear'`.

### 3.5 Consent — a step Chhutti has to build itself

Because `website_compute_turn` instantiates `ActionBridgeClient` directly from inside a site action, it **bypasses the runtime's own built-in consent card** — that card exists for the agent-initiated peer-network and tool-call paths, not for a site action that reaches for a cross-site bridge on its own. So Chhutti's own code shows an explicit consent step before either `connect()` call: naming **both** `shanti-hospital-desk.vercel.app` and `bharat-insure-desk.vercel.app` and why they're being contacted, in one prompt, before the first bridge connects. On **No**, neither bridge is contacted — not "the one not yet reached," *neither* — and `website_compute_turn` returns a result that says the visitor declined, not `'unclear'` (so the two are never confused in the UI). This is a deliberate, hand-built guarantee, not something inherited for free from the runtime, and it needs its own test.

### 3.6 Privacy boundary

- There is no diagnosis field anywhere to protect (§2).
- Each bridge's response type is fixed and validated (§3.3) — there is no code path by which it returns anything outside its named fields.
- `callerOrigins` scopes who gets an *answer*; it does not and cannot make the underlying data file private (§3.2).
- The refusal is a conversational-agent policy, demonstrated by asking a desk's front agent for the diagnosis or the patient's name over the text channel (§5.2, case 5).

### 3.7 The Indian rules live in one file

`packages/referee/rules/in.json` holds, for each of the two rules (admission pre-authorisation, discharge authorisation): a stable id, the clock name, the time limit in minutes, which named timestamp starts the clock, the circular's title/chapter/paragraph, the exact rule text, a source link (`null` until §1's open item resolves), the date it was checked, the breach consequence, and the complaint wording in English and Hindi.

`decideTurn({ hospital, insurer, now, rules })` takes this file as a parameter and **loads no file itself** — it stays pure. Every caller — the site action, the unit tests, the evaluation harness (§5.1) — loads and passes the *same* file, so a limit or a paragraph number is written in exactly one place. The referee's rule order and the two desks' field names stay in code; this file does not become a general rules engine. The source panel (§3.4), `website_draft_complaint`, and an optional `explain_rule` lookup all read from it, so none of them can drift from what the referee itself enforces.

**India only, on purpose.** There is no second country file, no country picker, and no placeholder for one. The README and the submission say: "Built for India first. The same referee can work elsewhere with that country's rules." They do not say Chhutti works worldwide, because it doesn't yet.

### 3.8 Inference and cost

A Vercel function proxies to the model provider and adds the site's key server-side. **The default provider is hosted Otari** (`otari.ai`) — the challenge kit's own default model is `alibaba/qwen3.8-flash`; it is tested on Hindi questions specifically before being kept, and any real problem met while testing it is logged honestly (never invented) for the submission form, alongside the Otari account email, which is entered by hand, not generated. **Bring-your-own-key is a first-class, visible option** next to the default, not a buried fallback.

**The proxy's exact contract, corrected:**

- The runtime calls `<base_url>/chat/completions`. With `llm_router.base_url: "/api/llm"`, the deployed function must answer **`POST /api/llm/chat/completions`** — not `POST /api/llm`. (An earlier version of this spec missed this; the chat would not have reached the proxy as originally described.)
- `llm_router.publisher_funded: true` and `mock: false` — without `publisher_funded`, the runtime asks every visitor for their own key.
- `byok_router` is a **different URL** from `base_url` (e.g. `https://api.otari.ai/api/v1`), so a visitor's own key goes straight to the provider, never through the site's proxy.
- The proxy streams the reply back unchanged, never forwards a visitor's own `Authorization` header to the provider, allows only the models named in the network file, and limits request size.
- Over the cap, it replies `429` with `Content-Type: text/plain` and one short sentence — not JSON — since the chat shows that text to the visitor exactly as written.
- The two desks' agents, when loaded as peer networks, run on this same router and are paid for by the same site — their calls count against the cap too.
- `Try a sample case` works with **no key from the visitor**; the key is in an environment variable, never a published file (`F1`, `P6`).
- Every field sent to the provider comes from a fixed allow-list — `model`, `messages`, `stream`, `tools`, `tool_choice` (exactly what the runtime itself sends) plus a `max_tokens` the proxy sets itself, since the runtime sends none. The whole request body is never forwarded as received.
- The real byte count of the body is measured as it is read, not inferred from a `Content-Length` header, which can be absent or wrong.
- A request is counted against the caps **before** the provider is called, not after — counting afterward lets a burst of concurrent requests all read the same under-cap number and all proceed.

**The spending caps are best-effort, and the spec says so rather than overclaiming.** The per-IP and monthly counters live in the proxy's own memory, which is not shared across Vercel's Fluid Compute instances and is wiped on every cold start or redeploy. The **actual safeguard** is a hard spending cap set on the provider key itself, in Otari's own dashboard, before the key is ever used in production — not an environment-variable value this proxy can enforce in code. A shared, atomic store (such as a Redis instance from the Vercel Marketplace) would close the gap properly; creating one is an infrastructure decision that needs the project owner's approval first; until that happens, this proxy's in-memory counters are a speed bump on ordinary traffic, and the provider's own cap is what actually holds.

### 3.9 Resilience — the family site stands alone

Because only the family site is submitted (§3.2):

- `Try a sample case` and `?mock=1` run from a **snapshot of sample cases bundled with the family site itself** — not a live bridge call.
- A separate, clearly-labelled **"ask live"** path does make the real cross-origin bridge calls, and is expected to degrade honestly (§3.4, rule 1) when a desk is slow or down.
- `check_site.mjs` is run, and must pass, against the family site alone.

### 3.10 Language — English, Hindi, and Hinglish

The family site offers three locales through one visible toggle, defaulting to the browser's own language (`hi*` → Hindi; anything else → English). English is never regenerated: it is `decideTurn`'s and `computeTurn`'s own `because`/`missing`/`askWhom` strings, rendered verbatim, since that text is already tested as the ground truth (§3.4).

Hindi and Hinglish (Hindi in Latin script) are **reconstructed, not retranslated** — a dedicated localizer dispatches on `decideTurn`'s own `ruleId` (added for exactly this purpose: some outcomes, e.g. rule 6 "waiting on the hospital" before its clock starts vs. rule 8 "surprise", are otherwise identical in shape) plus the same already-public facts the English sentence was built from (which side is silent, which side's field is populated for a conflict's direction, the clock's start/end/breach). This keeps the non-English copy from silently drifting away from what the referee actually decided, which a word-for-word retranslation of the English sentence would risk.

Both non-English locales ship as a **draft pending a native Hindi speaker's review** — the same status `rules/in.json`'s `complaint.hi` already carries, and for the same reason: a hackathon team's own machine-written Hindi should not be presented as final to a family under real stress. The page says so itself, next to the toggle, whenever Hindi or Hinglish is selected.

---

## 4. Stage 1 conformance — the pass/fail gate

`node conformance/check_site.mjs <url>` — **the family site only**.

| Check | How Chhutti satisfies it |
| --- | --- |
| `M2 manifest.cors`, `N2 network.cors` | `Access-Control-Allow-Origin: *` on `agent-manifest.json`, the network JSON and `links.json` |
| `M3 manifest.networks` | Entry has non-empty `name`, `front_man`, `hocon` |
| `M4 manifest.router` | `llm_router.base_url: "/api/llm"` (the function itself answers `/api/llm/chat/completions`, §3.8) |
| `N4 network.data_only` | No `${...}` left, no local paths |
| `N6 network.front_agent` | `front_man` is a real agent |
| `N7 network.model` | Every model-using agent has `instructions` |
| `N8 network.references` | The two desks named as **full network URLs** (text-channel peer links) |
| `N10 / P3 grounded` | `website_compute_turn`, `website_draft_complaint`, `website_glossary` all listed as strings in `actions.agentTools` |
| `P1 page.runs` | The browser runtime sends the model request — no server-side chat |
| `P2 page.model` | One real request reaches the live router |
| `P5 page.partner` | The runtime asks before contacting either desk's **conversational** peer network |
| `F1 files.secrets`, `P6 page.key` | The provider key lives only in the proxy function's environment variable |

**Not in this table, by design:** `N11 network.private_context` — nothing declares `sly_data` for it to check; the real limit is each bridge's fixed response schema and `callerOrigins`, verified by `check_partner.mjs`, not a spec check code. `P4 page.asks` is expected to report **INFO**, since Chhutti registers no irreversible action (there is no send action anywhere).

**Local gates, run constantly:**
`build_network.mjs --check` → `serve_site.mjs` → `check_partner.mjs` against each desk (confirms the bridge loads) → `check_site.mjs --local-site --scripted-only` (before the proxy exists) → `check_site.mjs` on the live family-site URL (once it does).

---

## 5. Stage 2 — the four equal criteria

| Criterion | Chhutti's claim | The artefact |
| --- | --- | --- |
| **Technical build** | A typed, origin-scoped bridge over a real iframe/`postMessage` transport, a pure/async split in the decision logic with every limit and paragraph number in one file, hand-built consent where the runtime's own card doesn't reach | A green `check_site.mjs` on the family site, `check_partner.mjs` against both desks, the referee's unit tests |
| **Design** | One big line, not a chatbot. Phone-first. Hindi and English. Timeline renders from a bundled snapshot with the model off | The live timeline, a screenshot at `?mock=1` |
| **Real-world impact** | A named regulation cited by its exact paragraph, a named consequence, a complaint the family sends themselves | The circular quote in §1 and the drafted complaint |
| **Originality** | Two adversarial desks, asked through a typed bridge, compared by plain code that admits when it can't tell — measured against an evaluation that includes an arm built specifically to show the referee is needed | The four-arm evaluation (§5.1), losses and false alarms included |

### 5.1 The evaluation — four arms, independently labelled

- **Arm A** — a single agent hearing only the insurer's side.
- **Arm B** — a single agent hearing only the hospital's side.
- **Arm C** — Chhutti: the referee, reading both desks' bridges.
- **Arm D** — one AI, on the same model as Chhutti, given both desks' records *and* the same written rules file, but with no referee code — the model does the comparing itself. A and B are easy for Chhutti to beat, since they hear only one side; D is the arm that actually tests whether the referee is needed. The result is published even if D ties or beats Chhutti.

Each arm reports three numbers, not one: **correct**, **blamed the wrong side**, and **said unclear**. Naming whose turn it is during a normal wait is not blame; saying a side is late or holding things up when it isn't, is — that distinction is reported explicitly, and wrong-blame is shown first on `/evidence`, since it is the worst mistake for a worried family to see.

**Making the test independent, not self-graded:**

- The correct answer and a one-line reason for all 30 cases are written down and committed *before* any arm is run. If an answer is later changed, `/evidence` says so and why.
- At least 5 of the 30 are **ordinary, on-time cases** — nothing wrong, discharge proceeding normally — so a false alarm can actually be measured, not just a correct catch.
- Someone other than the person who wrote the referee's rules — ideally a family member or billing staff who agreed to help (outreach for this starts as early as the project's first day, alongside the general interview outreach) — labels about 10 of the 30 cases blind, without seeing the referee's rules or its output, using only invented details. Those 10 are reported separately from the other 20. If nobody is available to help, `/evidence` says plainly that every case was written by the project's own builder.
- **Code marks every arm**, comparing the named side against the written answer — no AI marks its own or another arm's answer.
- The chat's own reply (not just the referee's raw result) is separately checked on all 30 cases, in both languages: does it name the side the referee named, or say unclear when the referee does? A person reads the replies to mark this — matching words alone can misread a sentence that mentions both sides — and the mismatch count is published on `/evidence`.

### 5.2 The demo, in order

Under two minutes. Something working on screen within the first 30 seconds.

1. The family's problem, one or two sentences.
2. The family asks, in Hindi, with English subtitles: *"Papa ki chhutti kab hogi?"* — and Chhutti's one consent prompt naming both desk origins, before either bridge connects.
3. The headline: **"It's the hospital's turn."**
4. The disagreement: the hospital's answer shown alone, then the insurer's answer shown alone, then Chhutti comparing the two and saying what's missing and who to ask next.
5. One line on the evaluation result.

The diagnosis-refusal demo and the complaint draft move to the written description, not the video, to keep it short. The video and the submission are in English; the Hindi question carries English subtitles.

---

## 6. Scope

**In:** the family site, two supporting desk sites with origin-scoped `bridge-actions.js` modules, the referee (pure + async) reading one published rules file, hand-built consent, the timeline, Hindi and English, the four-arm evaluation with independent labelling, the desk kit, a clean README, an open-source licence.

**Out, deliberately:** rules for any country other than India (no second file, no picker, no placeholder); logins; real hospital or insurer connections; payments; NHCX integration; more agents than listed; agent passports, signed identities, or a blockchain; any new research method; any feature started after **7 January**; any action that sends anything on the visitor's behalf; any public claim that `callerOrigins` keeps a data file private; and any claim that the project is the first or only one of its kind.

**"What Chhutti can't do," stated plainly in the README and the submission:** the hospital and insurer are invented, with invented data; Chhutti is not connected to any real hospital or insurer; its sample files are public; nothing here is legal advice; and the referee trusts the times each desk reports — it has no way to check that a timestamp is true, only whether the two sides agree on one.

**Licence.** A `LICENSE` file (Apache 2.0, matching the copied runtime's own licence and notices, kept with it) is added before the repository is made public — the challenge states that everything built for it is open source.

**Name and tagline.** The product's name stays **Chhutti**. Wherever it is first introduced — the page header, the page title, the README's heading, the Devpost title or first line, the video's opening — it appears as: **"Chhutti: who's holding up the discharge?"** In Hindi mode, a natural Hindi version of that line is used, reviewed by a native speaker before shipping. Once each in the video and the README: "Chhutti is the Hindi word families use for being discharged from hospital."

### If there is time — in this order, dropped from the bottom first

1. Share one harmless read from the family site's own bridge, `explain_rule(topic)` (rule text, paragraph, limit, nothing else), with `callerOrigins: ["*"]`. It takes no claim number and returns no case data. `website_compute_turn` is never shared this way — its consent step cannot be shown inside a hidden frame.
2. A pull request for the challenge's own list of entrant sites, and a listing in a public agent directory — both make the project more visible, so each is proposed, not just done, before it happens.
3. The desk kit, given its own short README and linked from the submission, so it can be reused on its own.

---

## Changelog

**v2.2, live on three origins:**
- Corrected the family site's address. v2.1 and earlier said `chhutti.vercel.app` was available and reserved; it was not. Both desks trusted that address, which someone else controls. They now trust only `chhutti-family.vercel.app`.
- Gave each desk a `vercel.json`, so other sites can read its public manifest and network file. Test files are no longer published.
- The consent prompt printed "undefined" under each desk. It now shows the claim number, the only thing sent.
- Added "Ask both desks live": the real cross-site check, with consent and no AI key. "Show this case" still uses the bundled replies and works with both desks down.

**v2.1 (this version), LICENSE, the desk kit, and a history rewrite (plan Task 13):**
- Added `LICENSE` (Apache 2.0), copied verbatim from `sites/*/runtime/LICENSE.txt` (the `nsdeploy` runtime every site already carries), matching it exactly rather than introducing a second, slightly-different copy.
- Added `desk-kit/`: a `desk.json` schema, `generate-desk.mjs`, and two real example configs describing exactly what `sites/hospital` and `sites/insurer` already do. Proven, not just claimed: regenerating both from their own config produces a `bridge-actions.js` structurally identical (`callerOrigins`, `effect`, `availability`, `inputSchema`, `outputSchema`) to the real, already-working files. Deliberately generates only the mechanical read/validate layer -- a desk's own `.hocon`, instructions, and refusal policy stay hand-written.
- Searched thoroughly for leftover starter files; found none to delete.
- On the project owner's explicit decision, rewrote git history to redact five judge names. This corrected the plan's own premise: it was three commits with the names in their file snapshot, not two (two commits in between had inherited the still-unredacted file, unchanged, without `git log -S` flagging them, since that search only shows where an occurrence count *changes*) -- plus one commit's own message. Verified line by line that the rewritten `main` is fully clean, that current content is untouched, kept a local-only, never-pushed tag of the true original, and force-pushed.

**v2.0, the evidence (plan Task 12):**
- `eval/build-cases.mjs` wrote `eval/cases.json`: 30 cases, each with a committed correct `turn`/`ruleId` and a one-line reason, written and reviewed before any arm ran. 8 are tagged `"ordinary"`. Deliberately no "silent desk" case (silence is a connectivity failure, not something a data file expresses -- already covered by Task 11) and no rule-10 case (unreachable by any schema-valid input).
- `eval/run.mjs` runs all four arms and scores each by code (`correct`/`blamed_wrong_side`/`said_unclear`), never an AI judge. Arm C -- `decideTurn`, over both sides, through the same `normaliseReply` translation `compute-turn.js` uses -- needs no AI provider and ran for real: **30/30 correct, 0 wrong-blame, 0 unclear**. Arms A (insurer-only AI), B (hospital-only AI) and D (one AI, both sides and the rules, no referee code) each need a live model; this project adds no AI provider key for anyone but its owner, so they report `{status: "not_run"}` with the reason -- never a fabricated number. `eval/run.test.mjs` proves the scoring pipeline (including a stubbed model) actually works end to end, not just the not-run path.
- Blind labelling ~10 of the 30 cases by someone other than the rule-writer has not happened yet -- recorded plainly (`blind_labelled_by: null`) rather than silently omitted, per this task's own fallback. `eval/README.md` documents exactly how to do it, and how to actually run arms A/B/D, once either is possible.
- `sites/family/evidence.html`/`.js`/`.css` render `/evidence`: wrong-blame shown first in every bar and table row, for all four arms, with a dashed placeholder and its exact reason for the three not yet run. Built using the `dataviz` skill's own pre-validated status palette, always paired with a visible label (that palette's documented mitigation for its light-surface contrast), never color alone. `scripts/copy-eval-results.mjs` (+ `--check`) keeps the family site's own copy of the results in sync, same reason `copy-referee.mjs` exists.
- `eval/chat-reply-review.md`: the template for Step 5 (checking the chat's own words, not just the referee's raw result, against the verdict, in both languages) -- the referee's own verdict is already filled in for all 30 cases; the replies themselves need a live model and a person's own reading, not yet done.

**v1.9, resilience (plan Task 11):**
- Added `scripts/local-resilience-check.mjs` (`hang` and `dead` modes): the same real-browser, loopback-origin mechanism `scripts/local-bridge-check.mjs` already uses for Task 6, with one desk's slot standing in a broken fixture instead of a working copy of that desk. Confirmed with real timing evidence: a hanging bridge and a dead path are both reported silent at ~8.0-8.2s -- `compute-turn.js`'s own `BRIDGE_TIMEOUT_MS` (8000ms) firing, not `action-transport.js`'s own internal 10s/180s limits -- with the other, answering side's real data still present in `sources` and `turn` never invented from it.
- A raw closed TCP port was tried first for the dead-path fixture and dropped after it occasionally stalled this check's own CDP round-trips for over a minute in headless Chrome -- a quirk of the check's own harness, not the product. A deterministic HTTP 404 at the expected path is just as faithful a "nothing at this path" and doesn't have that problem.
- Confirmed, as of this writing, that neither desk has ever actually been deployed (`shanti-hospital-desk.vercel.app`/`bharat-insure-desk.vercel.app` both return 404) -- so "both desks down" is the real current state, and `?mock=1`/"Try a sample case" were re-confirmed working from the bundled snapshot under that actual condition, not a simulated one.
- `sites/family/tests/compute-turn.manual-check.md` updated with this real evidence in place of "still to check by hand." Redeploying both desks and re-running Task 6's check is unresolved -- not actually a *re*-deploy, since neither has been deployed at all; needs the project owner's own deploy decision first.

**v1.8, the complaint draft (plan Task 10):**
- Found, while moving the draft to read from `rules/in.json`, that the old hardcoded draft quoted the circular by hand (with an ellipsis, and an unverified "paragraph 16(b)" that `rules/in.json` never stated) -- exactly the citation-discipline risk this project's own standing rule warns against. Fixed by removing the hand-typed quote entirely: `rules/in.json`'s `complaint.en` template now carries a `{citation}` placeholder; `sites/family/complaint.js`'s `buildComplaint()` assembles that citation from `rules.rules.discharge_authorization`'s `circular`/`text`/`breach_consequence` fields -- the same object `decideTurn` already reads for its own clock -- so the circular's wording lives in exactly one place.
- `website_draft_complaint`'s schema now also takes `discharge_request_received_at` and `deadline_at` (epoch ms), which the model passes back verbatim from its own prior `website_compute_turn` call's `clock.startedAt`/`clock.deadlineAt`. Refuses (`ok: false`) if that window has not actually passed yet -- drafting an accusatory complaint before the deadline has passed would be premature, not a draft of a real breach. `chhutti.hocon`'s front agent and its `escalation` sub-agent were updated to pass and relay these two numbers, and rebuilt.
- Added `sites/family/complaint-view.js`: a copy-to-clipboard view (Clipboard API) for the draft, with no send button anywhere -- confirmed in a real headless-Chrome check.
- `complaint.hi` is still the project's own "PENDING" placeholder (unchanged by this task); Hindi and Hinglish now fall back to English for the complaint draft specifically, with a note explaining why, rather than ever rendering that placeholder text as if it were real.

**v1.7, the messy cases and the ordinary case (plan Task 9):**
- Fixed rule 9's (and, by the same structural fix, rules 2's and 6's) non-breached sentence: it previously said only whose turn it was, with no indication that this is the expected, nothing's-wrong state of an ordinary in-progress claim. `decideTurn`'s `result()` helper now appends one sentence, once, whenever a clock has started and not breached — never when it's breached, which already states the deadline has passed. Mirrored in Hindi/Hinglish.
- Added `sites/family/tests/messy-cases.test.mjs`: CH-1009/CH-1017 (the real disagreement) and CH-1023 (the ordinary case) run through the real pipeline against the actually-committed sample data, not synthetic fixtures.
- Added `sites/hospital/tests/refusal-check.mjs`: a structural check that this desk's data and tool outputs have no diagnosis or patient-name field anywhere (needs no model), and a scripted pattern-match regression checker for the hospital desk's conversational refusal policy, exercised against hand-written fixture answers. The live-model half of this check is documented in `sites/hospital/tests/REFUSAL-MANUAL-CHECK.md`, pending the project owner's own key, before the Task 13 freeze — consistent with this project's standing rule that no AI provider key is added by anyone else.

**v1.6, the language toggle (plan Task 8):**
- Added `ruleId` to `decideTurn`'s result (one of the 10 rules, or `fallback`) — additive only, confirmed with the full test sweep (45/45) and a resync of `sites/family/referee/` — so a UI-layer localizer can tell apart outcomes that are otherwise identical in shape without re-deriving the referee's own decision logic.
- Added `sites/family/translations.js`, `sites/family/i18n.js`, and a visible toggle: English passes `decideTurn`'s own strings straight through; Hindi and Hinglish (Hindi in Latin script — grown from the originally-planned Hindi/English pair) are reconstructed per `ruleId` from the same underlying facts, never a word-for-word retranslation (§3.10).
- Marked Hindi and Hinglish as a draft pending native-speaker review, on the page itself, the same way `rules/in.json`'s `complaint.hi` already is.
- Verified phone-first at 390px with a real headless-Chrome check (no Playwright) across all three locales and 5 of the 8 sample cases, and re-verified the one-click `?mock=1` demo with the model and both desk origins unreachable.

**v1.5, caught by running the real desk code, not hand-made inputs:**
- Fixed a real bug: both desks' replies had inconsistent, partly-optional shapes (the insurer sent a `stage` field `decideTurn` never expected; the hospital omitted null fields instead of sending `""`/`"none"`), which made every one of the 8 sample cases throw. Introduced one wire format both desks follow and `normaliseReply` as the pure translation layer into `decideTurn`'s own format; `decideTurn` itself is unchanged and stays exactly as strict.
- Switched both desks' sample data from fixed calendar dates to minutes-before-the-visit, so a demo case's clock state never drifts with real time; confirmed identical verdicts across 25 December 2026, 12 January 2027, and 19 January 2027 by actually running the pipeline, not by assertion.
- Added `scripts/copy-referee.mjs` and its `--check` mode: the referee now ships inside `sites/family/referee/`, since Vercel only publishes `sites/family/` and a browser cannot fetch a file outside the site it loaded.
- Hardened the model proxy: counts against the cap before calling the provider rather than after, measures the real byte count of the body rather than trusting `Content-Length`, forwards only a fixed allow-list of fields plus its own `max_tokens`, and states plainly that its in-memory caps are best-effort — the real safeguard is a cap on the provider key itself, and a shared store needs the project owner's approval before it's added.
- Moved the proxy's test file out of the `api/` folder, where it was being bundled and published as a live function.
- Confirmed `chhutti.vercel.app` is available and reserved it as an empty project (not deployed to) — the domain both desks' `callerOrigins` already assumed is the real one, not a placeholder.

**v1.4 (previous version):**
- Fixed the model proxy's actual contract: the runtime calls `<base_url>/chat/completions`, so a function mounted at `/api/llm` must answer `/api/llm/chat/completions`, not `/api/llm` itself; added the streaming, header-stripping, model-allowlist, size-limit, and plain-text-429 requirements; counted the two desks' peer-network calls against the same cap.
- Moved the three fixed limits and paragraph numbers that were previously scattered (and, in the referee's code, hardcoded) into one file, `packages/referee/rules/in.json`; `decideTurn` now takes `rules` as a parameter and loads nothing itself.
- Fixed two sentences the built referee could say that weren't true: rule 9 no longer says "before the three-hour clock runs out" once it already has; rule 6 no longer claims the clock "does not pause" — it states only when the clock began and ends.
- Added a fourth evaluation arm (one AI given both sides and the rules, but no referee) to test whether the referee is actually needed, not just whether a one-sided agent is easy to beat; added independent, blind labelling of part of the test set; added on-time cases and a wrong-blame metric.
- Removed the claim that the model "cannot" contradict the referee's verdict; replaced it with an instruction the evaluation checks, rather than a guarantee the architecture makes.
- Sharpened the competitive framing against a similar existing entrant, without naming or copying it, and without claiming to be first or only.
- Shortened the video's required structure to under two minutes with something on screen in the first 30 seconds; moved the refusal and complaint scenes to the written description.
- Added a published permissions table, a "what Chhutti can't do" section, an Apache 2.0 licence requirement, and the "Chhutti: who's holding up the discharge?" tagline.
- The five features previously grouped under a "judge alignment" heading — a capability/permissions table, the family's-own-agent framing, `missing`/`askWhom` on every unclear result, Otari as the default router with visible BYOK, and a sources list under every verdict — are kept; the heading, and any naming of who was being aligned to, is removed. They now live in the sections they actually belong to (§3.1, §3.3, §3.4, §3.8).

**v1.3, applied from a working note on judge focus (now removed by name, per above):**
- Extended `decideTurn`'s and `website_compute_turn`'s return shapes with `missing`, `askWhom`, and `sources`.
- Set Otari as the default router and made BYOK first-class.

**v1.2, applied from a working note on the real repo's bridge mechanism:**
- Corrected the bridge **transport**: it is the challenge repo's own iframe + `postMessage` `ActionBridgeClient`, not a serverless HTTP endpoint — no server-side bridge handler exists or is needed.
- Reordered the referee's rules a second time: silent → admission-open → cleared → authorised-not-released → conflict → waiting-on-hospital → waiting-on-family → both-said-nothing-sent → insurer-has-request → fallback.
- Replaced a generic `{stage, since, waiting_for}` bridge shape with two fixed, named schemas (one per desk).
- Added a hand-built consent step for the bridge path, since the runtime's own consent card does not cover a site action that reaches for `ActionBridgeClient` directly.
- Gave each desk's own front agent a `website_read_status` tool (the same handler the bridge exposes cross-site).
- Corrected an over-claim: `callerOrigins` limits who gets an answer through the bridge; it does not make `hospital-cases.json` / `insurer-cases.json` private. They were always public files.

**v1.1, applied from an earlier working note:**
- Replaced the agent-to-agent "ask both desks, forward replies to the referee" data path with a cross-site bridge the referee calls directly with only a claim number.
- Removed the `sly_data` private-context claim; it was never the right mechanism for a cross-site limit.
- First reorder of the referee's rules; added `'unclear'` as a first-class `turn` value.
- Corrected the circular citation (Chapter I, paragraph 16, not clause 3(i)) and the effective-date claim.
- Added a hospital-only arm to the evaluation.
- Removed the invented diagnosis field from every published file and removed any "send" action.
- Noted that the family site must work with both desks down, since it is the only submitted entry.
