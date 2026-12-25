# Chhutti — spec and architecture

**Version 1.3 · 25 December 2026 · for the Open Agentic Web Challenge (Cognizant AI Lab), due 11 January 2027, 21:30 IST (8:00 am Pacific)**

> Changes are listed at the bottom under **Changelog**. v1.3 adds §3.8, aligning the build to five named judges' stated focus. v1.2 corrects the bridge *transport* (it's an iframe, not an HTTP endpoint) and the referee's rule order a second time; v1.1 corrected the first rule order and removed `sly_data`.

Chhutti tells a patient's family in India who is holding up a cashless hospital discharge, and why. It is one submitted site — the family site — backed by two companion desk sites, and it answers the question by calling each desk's own typed status check directly, as plain code, and comparing the two clocks.

---

## 1. The regulation this is built on (verified)

The **Master Circular on Health Insurance Business, 2024** (IRDAI, issued 29 May 2024), **Chapter I**, states two separate timers for a cashless claim:

> **15) Cashless facility for health insurance — Approval:** Insurer shall decide on the request for cashless authorization immediately but not more than **one hour** of receipt of request.
>
> **16) Final authorization for Discharge from the hospital:** a. Insurer shall grant final authorization within **three hours** of the receipt of discharge authorization request **from the hospital**. In no case, the policyholder shall be made to wait to be discharged from the Hospital. b. If there is any delay beyond three hours, the additional amount if any charged by the hospital shall be **borne by the insurer from shareholder's fund**.

The identical two rules also appear, under different numbering, in the companion **Master Circular on Protection of Policyholders' Interests, 2024**, clause **3(i)**, 1 and 2. Chhutti cites the Health Insurance Business circular's **Chapter I, paragraph 16** as the primary source for the discharge rule and paragraph 15 for the admission rule — never swap the two circulars' numbering.

**On the effective date.** The circular took effect **immediately** on issue (29 May 2024). 31 July 2024 was the date IRDAI set for insurers' own systems and processes to be ready to comply — not the date the rule itself began.

Source (not yet irdai.gov.in itself — see the open item below): `actuariesindia.org/.../Master Circular on Health Insurance Business 2024.pdf` and `caalley.com/irdai_mc/MC_Protection_of_Policyholders_interests_2024.pdf`.

**Open item, unresolved:** a working deep link on `irdai.gov.in` itself has not been found yet. Find the official URL before the video and the submission description cite anything; do not cite a mirror in the final materials.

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

An LLM understands the family's question in Hindi or English and turns a verdict into a sentence. It never decides whose turn it is, and it is never handed the two desks' structured timestamps to relay. The referee — plain code running as a registered site action — is what contacts each desk and reads its status. The model only ever sees a claim number going in and a finished verdict coming back.

Two channels, each suited to what it carries:

- **The conversational channel** (agent-to-agent peer linking, per `skills/agentify-website/references/linking.md`: text in, text out, no structured private context) — used only for genuinely conversational things: a general question put to a desk, or the diagnosis-refusal demo. Never used for the turn decision.
- **The bridge channel** — used only by the referee, to fetch each desk's status directly. **This is not an HTTP endpoint.** It is the challenge repo's own cross-site action-bridge mechanism: each desk publishes `bridge/bridge-actions.js` (a JS module the site author writes, exporting `registerActions`) declaring a `read_status` action with `effect:"read"`, `availability:"bridge"` and `callerOrigins`. The build (`build_network.mjs`) auto-generates `bridge/action-bridge.html` and `bridge/agent-manifest.json` from that — two files that are never hand-edited. `ActionBridgeClient`, already written in the copied `runtime/action-transport.js`, loads `action-bridge.html` into a hidden iframe and talks to it over `postMessage`. `connect()`, then `request("execute", {name, args, requestId})`, then `dispose()`. `conformance/check_partner.mjs` checks exactly this — "the action bridge loads."

### 3.2 Three origins

Three separate Vercel projects. **Only the family site is submitted to the hackathon** — the two desks are supporting infrastructure.

| Role | Origin | Network URL | Front agent | Submitted? |
| --- | --- | --- | --- | --- |
| Family site (the submission) | `chhutti.vercel.app` | `/agents/chhutti` | `chhutti` | **Yes — the only entry** |
| Hospital desk | `shanti-hospital-desk.vercel.app` | `/agents/hospital_desk` | `hospital_desk` | No — supporting site |
| Insurer desk | `bharat-insure-desk.vercel.app` | `/agents/insurer_desk` | `insurer_desk` | No — supporting site |

Each desk's agent knows **only its own side**. Its `read_status` action definition (in `bridge/bridge-actions.js`) answers only for `callerOrigins: ["https://chhutti.vercel.app"]` — a field the auto-generated `bridge/action-bridge.html` checks against `event.origin` at runtime, client-side, not a server CORS header, since there is no server here to send one.

**What the bridge does *not* do:** it does not hide `hospital-cases.json` or `insurer-cases.json`. Those stay public files, fetchable by anyone, exactly like the manifest (§2). `callerOrigins` limits who gets a convenient typed *answer* through the bridge call; it is not, and must never be described as, a way to keep the underlying data private. The data is already safe to publish only because it never contains a diagnosis or a name (§2) — the bridge adds convenience and a consistent shape, not confidentiality.

### 3.3 Agent networks

**Family site — `chhutti`** (3 agents, all actually wired into `chhutti`'s `tools`)

| Agent | Job | Tools |
| --- | --- | --- |
| `chhutti` *(front)* | Understands the question in Hindi or English, calls the referee with a claim number, says one sentence back. Can also ask either desk a free-text question (e.g. for the refusal demo) over the conversational peer link. | `hospital_desk` peer network (text only), `insurer_desk` peer network (text only), `website_compute_turn(claim_no)`, `explainer`, `escalation` |
| `escalation` | Drafts a complaint citing the exact circular paragraph, for the family to **read, copy and send themselves** — there is no send action. | `website_draft_complaint` |
| `explainer` | Answers "what does pre-authorisation mean," from the site's own glossary. Never touches a desk. | `website_glossary` |

Both `website_compute_turn`, `website_draft_complaint` **and** `website_glossary` are registered in `actions.agentTools` as strings — all three, not just the first two (v1.1 left `website_glossary` undeclared and `explainer` unreferenced, so it could never run).

**Hospital desk — `hospital_desk`** (2 agents + 1 bridge module)

| Component | Job |
| --- | --- |
| `hospital_desk` *(front agent)* | Conversational side: answers general questions about the stage, using its **own** `website_read_status` tool (the same `read_status` handler the bridge module exposes cross-site — see below), and refuses, on principle, any question about a diagnosis or a patient's name. |
| `hospital_billing` | Whether the final bill is ready, and the non-payable amount. |
| `bridge/bridge-actions.js` (hand-written) | Exports `registerActions`, registering exactly one action: `read_status(claim_no)`, with `effect:"read"`, `availability:"bridge"`, `callerOrigins: ["https://chhutti.vercel.app"]`, and an `outputSchema` matching the hospital schema below — so a malformed reply fails the runtime's own `validateData` before it ever leaves this origin. `build_network.mjs` auto-generates `bridge/action-bridge.html` and `bridge/agent-manifest.json` from this; neither is hand-edited. |

**One handler, registered twice:** `read_status(claim_no)` is written once, in `bridge/bridge-actions.js`. It is registered (a) as `website_read_status` in `hospital_desk`'s own `actions.agentTools` and its front agent's `tools`, so the front agent can actually answer a status question — v1.1's desk agents had no tool to answer from, which this fixes — and (b) for cross-site use through `action-bridge.html`, which the family site's own code reaches directly with `ActionBridgeClient` (§3.5). Same code, two callers.

**Hospital status schema — fixed, not generic.** `decideTurn` needs named timestamps, so a generic `{stage, since, waiting_for}` triple (v1.1's shape) cannot connect to it. Each desk has its own fixed response schema:

```
hospital: { claim_no, stage, preauth_requested_at, discharge_request_sent_at, released_at, waiting_for }
insurer:  { claim_no, preauth_decided_at, discharge_request_received_at, discharge_authorized_at, waiting_for }
waiting_for ∈ { "hospital_document", "insurer_response", "family_document", null }
```

Both `read_status` handlers validate their own reply against this schema before returning it, and the referee validates again on receipt (Task 3's `test_malformed_bridge_reply_is_rejected`) — reject, never coerce.

**Insurer desk — `insurer_desk`** (2 agents + 1 bridge module), the mirror image, over `insurer-cases.json`, with its own `bridge/bridge-actions.js` and the insurer schema above.

### 3.4 The referee

Split on purpose: a pure decision function, exhaustively unit-tested with no network in sight, wrapped by an async site action that does the two real bridge calls (through a hidden iframe each) and hands their results to the pure function.

```
// pure — no I/O, fully deterministic, unit-tested per rule
decideTurn({ hospital, insurer, now }) -> {
  stage,     // 'admission' | 'discharge-pending' | 'cleared' | 'unclear'
  turn,      // 'hospital' | 'insurer' | 'family' | 'nobody' | 'unclear'
  clock: { name, startedAt | null, deadlineAt | null, msLeft | null, breached },
  disagreement: [],   // fields where the two sides' answers conflict
  because: [],        // ordered list of the facts that produced `turn`
  missing: null,       // set only when turn is 'unclear' (§3.8, point 3): the one
                        // fact that would resolve it, e.g. "the insurer has not
                        // logged receipt of the discharge request"
  askWhom: null,       // set alongside `missing`: who can supply it, e.g. "ask the
                        // insurer to confirm, or ask the hospital for proof of sending"
}

// async — the only thing that touches an iframe. For each desk:
// connect an ActionBridgeClient, request 'read_status', dispose, with our
// own 8-second limit (action-transport itself imposes none). A timeout,
// a refusal, or a malformed reply all become { silent: true } for that side.
website_compute_turn(claim_no) -> { ...decideTurn()'s fields,
  hospitalSilent, insurerSilent,
  sources: [  // §3.8, point 5: who said what, and when — the wrapper's job,
              // since decideTurn has no clock of its own to stamp a fetch with
    { who: 'hospital', said: { ...hospital schema fields... }, at: isoTimestamp },
    { who: 'insurer',  said: { ...insurer schema fields... },  at: isoTimestamp },
  ]
}
```

**Rule order — corrected a second time in v1.2.** v1.1's order let "insurer has a receipt" match before "authorised," "waiting on the hospital," or "waiting on the family" could ever be reached. The corrected order, stopping at the first match:

1. **A desk is silent** (its bridge timed out, was refused, or replied with something that failed schema validation) → `turn: 'unclear'`, `because` names which desk, no clock from a silent side.
2. **Admission pre-authorisation open** (`hospital.stage === 'admission'` and `insurer.preauth_decided_at` is null) → `turn: 'insurer'`, the **one-hour** clock from `hospital.preauth_requested_at`.
3. **Authorised and released** (`insurer.discharge_authorized_at` set, `hospital.released_at` set) → `stage: 'cleared'`, `turn: 'nobody'`.
4. **Authorised, not released** → `turn: 'hospital'`.
5. **The records conflict** — exactly one side reports an event the other doesn't: `hospital.discharge_request_sent_at` is set and `insurer.discharge_request_received_at` is null, *or* the reverse → `turn: 'unclear'`, `disagreement` lists the field, `because` states both claims, **neither side is blamed**. (A sent time earlier than the receipt time, with *both* fields set, is normal — not a conflict; show both and fall through.)
6. **The insurer is waiting on a hospital document** (`insurer.waiting_for === 'hospital_document'`) → `turn: 'hospital'`. The three-hour clock is still computed and shown from `insurer.discharge_request_received_at` if one exists — Chhutti does not claim it pauses, and does not stop showing it either.
7. **Waiting on the family** (`insurer.waiting_for === 'family_document'`) → `turn: 'family'`.
8. **Both sides agree no discharge request exists yet** (`hospital.discharge_request_sent_at` and `insurer.discharge_request_received_at` both null) → `turn: 'hospital'`, the three-hour clock **has not started**. This is the demo's surprise case.
9. **The insurer has a receipt timestamp** (and nothing above matched) → `turn: 'insurer'`, the three-hour clock runs from that timestamp.
10. Anything not covered → `turn: 'unclear'`.

`because` is user-facing copy, not debug output — the model paraphrases it and cannot contradict it.

### 3.5 Consent — a step Chhutti has to build itself

Because `website_compute_turn` instantiates `ActionBridgeClient` directly from inside a site action, it **bypasses the runtime's own built-in consent card** — that card exists for the agent-initiated peer-network and tool-call paths, not for a site action that reaches for a cross-site bridge on its own. So Chhutti's own code shows an explicit consent step before either `connect()` call: naming **both** `shanti-hospital-desk.vercel.app` and `bharat-insure-desk.vercel.app` and why they're being contacted, in one prompt, before the first bridge connects. On **No**, neither bridge is contacted — not "the one not yet reached," *neither* — and `website_compute_turn` returns a result that says the visitor declined, not `'unclear'` (so the two are never confused in the UI). This is a deliberate, hand-built guarantee, not something inherited for free from the runtime, and it needs its own test (Task 5).

### 3.6 Privacy boundary

- There is no diagnosis field anywhere to protect (§2).
- Each bridge's response type is fixed and validated (§3.3) — there is no code path by which it returns anything outside its named fields.
- `callerOrigins` scopes who gets an *answer*; it does not and cannot make the underlying data file private (§3.2).
- The refusal is a conversational-agent policy, demonstrated by asking a desk's front agent for the diagnosis or the patient's name over the text channel (§5.2, case 5).

### 3.7 Inference and cost

A Vercel function at `/api/llm` proxies to the model provider and adds the site's key server-side. **The default provider is hosted Otari** (`otari.ai`, the challenge repo's own examples use `alibaba/qwen3.8-flash`) — not a generic placeholder choice, but the one the judging panel is specifically looking for (§3.8, point 4). `Try a sample case` works with no key from the visitor; the key is in an environment variable, never a published file (`F1`, `P6`); `base_url` is a path on the site (`M4`). Guards: per-IP daily cap, hard monthly cap, short `max_tokens`, a structured over-cap message offering BYOK. **Bring-your-own-key is a first-class, visible option, not a buried fallback** — the settings panel offers Otari's own key format first (since Otari is the default) and any OpenAI-compatible provider second. **Built on Day 2, not deferred** — `P2 page.model` sends one real request through the live router as part of Stage 1.

**Until this exists (Day 1), the local conformance check runs with `--scripted-only`**, which skips the real-model-request path entirely rather than failing or hanging against a router that isn't wired up yet.

### 3.8 Judge alignment — specific, not generic

Five judges on this challenge have named what they're each looking for. Chhutti's architecture already does most of this by construction; this section is what makes it *visible*, not just true underneath.

1. **Sites speaking for themselves, agents with limited powers.** The family site renders a small **capability table**: for `chhutti`, `hospital_desk`, `insurer_desk`, and the `referee`, one row each of *can do* / *cannot do* (e.g. `hospital_desk` — can: answer its own stage; cannot: see the insurer's data, reveal a diagnosis, speak for the insurer). This is UI, not just architecture — a judge should see the limits, not have to infer them from the HOCON.
2. **An AI agent for every Indian citizen, including in healthcare.** Chhutti is framed, in its own copy, as **the family's own agent** — not a neutral platform sitting between two companies. The hero line and the about text say this plainly: it works for the family, not for the hospital or the insurer.
3. **AI that knows when it isn't sure.** `turn: 'unclear'` is never a dead end. `decideTurn`'s `missing` and `askWhom` fields (§3.4) are rendered on screen whenever `turn` is `'unclear'`: what fact would resolve it, and who can supply it. "Unclear" becomes a next step, not a shrug.
4. **Otari, open models, user choice.** Otari is the default router (§3.7), and bring-your-own-key is offered as a first-class choice next to it, not an afterthought behind a settings accordion.
5. **Recording the sources agents use.** Every verdict carries a **sources** list (§3.4) — which desk said what, and exactly when it was asked — rendered as an expandable panel under the timeline headline. Nothing in `because` is unsourced.

### 3.9 Resilience — the family site stands alone

Because only the family site is submitted (§3.2):

- `Try a sample case` and `?mock=1` run from a **snapshot of sample cases bundled with the family site itself** — not a live bridge call.
- A separate, clearly-labelled **"ask live"** path makes the real cross-origin bridge calls, and is expected to degrade honestly (§3.4, rule 1) when a desk is slow or down.
- `check_site.mjs` is run, and must pass, against the family site alone.

---

## 4. Stage 1 conformance — the pass/fail gate

`node conformance/check_site.mjs <url>` — **the family site only**.

| Check | How Chhutti satisfies it |
| --- | --- |
| `M2 manifest.cors`, `N2 network.cors` | `Access-Control-Allow-Origin: *` on `agent-manifest.json`, the network JSON and `links.json` |
| `M3 manifest.networks` | Entry has non-empty `name`, `front_man`, `hocon` |
| `M4 manifest.router` | `llm_router.base_url: "/api/llm"`, built Day 2 (§3.7) |
| `N4 network.data_only` | No `${...}` left, no local paths |
| `N6 network.front_agent` | `front_man` is a real agent |
| `N7 network.model` | Every model-using agent has `instructions` |
| `N8 network.references` | The two desks named as **full network URLs** (text-channel peer links) |
| `N10 / P3 grounded` | `website_compute_turn`, `website_draft_complaint`, `website_glossary` all listed as strings in `actions.agentTools` |
| `P1 page.runs` | The browser runtime sends the model request — no server-side chat |
| `P2 page.model` | One real request reaches the live router (Day 2 proxy) |
| `P5 page.partner` | The runtime asks before contacting either desk's **conversational** peer network |
| `F1 files.secrets`, `P6 page.key` | The provider key lives only in `/api/llm`'s environment variable |

**Not in this table, by design:** `N11 network.private_context` — nothing declares `sly_data` for it to check; the real limit is each bridge's fixed response schema and `callerOrigins`, verified by `check_partner.mjs`, not a spec check code. `P4 page.asks` is expected to report **INFO**, since Chhutti registers no irreversible action (`website_send_complaint` does not exist).

**Local gates, run constantly:**
`build_network.mjs` (no `--check` the first time per desk, since it writes `bridge/action-bridge.html` and `bridge/agent-manifest.json`) → `build_network.mjs --check` on subsequent runs → `serve_site.mjs` → `check_partner.mjs` against each desk (confirms the bridge loads) → `check_site.mjs --local-site --scripted-only` (Day 1, before `/api/llm` exists) → `check_site.mjs` on the live family-site URL (Day 2 onward).

---

## 5. Stage 2 — the four equal criteria

| Criterion | Chhutti's claim | The artefact |
| --- | --- | --- |
| **Technical build** | A typed, origin-scoped bridge over a real iframe/`postMessage` transport (not an invented HTTP endpoint), a pure/async split in the decision logic, hand-built consent where the runtime's own card doesn't reach, a priced inference proxy live from Day 2 | A green `check_site.mjs` on the family site, `check_partner.mjs` against both desks, the referee's unit tests |
| **Design** | One big line, not a chatbot. Phone-first. Hindi and English. Timeline renders from a bundled snapshot with the model off | The live timeline, a screenshot at `?mock=1` |
| **Real-world impact** | A named regulation cited by its exact paragraph, a named consequence, a complaint the family sends themselves | The circular quote in §1, the drafted complaint |
| **Originality** | Two adversarial desks, asked through a typed bridge, compared by plain code that admits when it can't tell | The three-arm evaluation (§6.1), losses included |

### 5.1 The evaluation — three arms

- **Arm A** — a single agent hearing only the insurer's side.
- **Arm B** — a single agent hearing only the hospital's side.
- **Arm C** — Chhutti: the referee, reading both desks' bridges.

30 sample cases, all three arms. Metric: did it name the party actually blocking, or correctly say unclear? Published at `/evidence`, losses included.

### 5.2 The demo, in order

1. Family asks, in Hindi: *"Papa ki chhutti kab hogi?"*
2. Chhutti shows **one** consent prompt naming both desk origins before either bridge connects (§3.5) — not the runtime's default card, Chhutti's own.
3. The headline: **"It's the hospital's turn."** Both desks agree, independently, that no discharge request has been sent. The three-hour clock has not started.
4. A judge asks the hospital desk's agent directly, over the conversational channel: *"what's wrong with the patient?"* It refuses.
5. Case 9: the hospital says it sent the request; the insurer says it never arrived. Chhutti shows both claims and calls the situation unclear.
6. Case 12: the clock runs out. Chhutti drafts the complaint, citing Chapter I, paragraph 16(b); the family copies and sends it themselves.

---

## 6. Scope

**In:** the family site, two supporting desk sites with origin-scoped `bridge-actions.js` modules, the referee (pure + async), hand-built consent, the timeline, Hindi and English, the three-arm evaluation, the desk kit, a clean README.

**Out, deliberately:** logins, real hospital or insurer connections, payments, NHCX integration, more agents than listed, any feature started after **7 January**, any action that sends anything on the visitor's behalf, and any public claim that `callerOrigins` keeps a data file private.

---

## Changelog

**v1.3 (this version), aligned to five judges' named focus:**
- Added §3.8: a capability table in the UI, "the family's own agent" framing, `missing`/`askWhom` on every `'unclear'` result, Otari as the default router with BYOK first-class, and a `sources` list on every verdict.
- Extended `decideTurn`'s and `website_compute_turn`'s return shapes with `missing`, `askWhom`, and `sources`.

**v1.2, applied from `CHHUTTI_FIXES_2.md`:**
- Corrected the bridge **transport**: it is the challenge repo's own iframe + `postMessage` `ActionBridgeClient`, not a serverless HTTP endpoint — no server-side bridge handler exists or is needed.
- Reordered the referee's rules a second time: silent → admission-open → cleared → authorised-not-released → conflict → waiting-on-hospital → waiting-on-family → both-said-nothing-sent → insurer-has-request → fallback.
- Replaced the generic `{stage, since, waiting_for}` bridge shape with two fixed, named schemas (one per desk) that `decideTurn` can actually consume, and a shared `waiting_for` enum.
- Added a hand-built consent step for the bridge path, since the runtime's own consent card does not cover a site action that reaches for `ActionBridgeClient` directly.
- Wired `explainer` into `chhutti`'s tools and `website_glossary` into `actions.agentTools` — both were described but never connected in v1.1.
- Gave each desk's own front agent a `website_read_status` tool (the same handler the bridge exposes cross-site) — v1.1's desk agents had no way to answer a status question themselves.
- Corrected an over-claim: `callerOrigins` limits who gets an answer through the bridge; it does not make `hospital-cases.json` / `insurer-cases.json` private. They were always public files.
- Noted that Day 1's local conformance check needs `--scripted-only`, since `/api/llm` doesn't exist until Day 2.

**v1.1, applied from `CHHUTTI_FIXES.md`:**
- Replaced the agent-to-agent "ask both desks, forward replies to the referee" data path with a cross-site bridge the referee calls directly with only a claim number.
- Removed the `sly_data` private-context claim; it was never the right mechanism for a cross-site limit.
- First reorder of the referee's rules; added `'unclear'` as a first-class `turn` value.
- Corrected the circular citation (Chapter I, paragraph 16, not clause 3(i)) and the effective-date claim.
- Added a hospital-only arm to the evaluation.
- Removed the invented diagnosis field from every published file and removed `website_send_complaint`.
- Added §3.9: the family site must work with both desks down, since it is the only submitted entry.
