# Chhutti: who's holding up the discharge?

*Chhutti is the Hindi word families use for being discharged from hospital.*

Built for the **Open Agentic Web Challenge** (Cognizant AI Lab), due 11 January 2027,
21:30 IST.

## What this is

Two parties giving conflicting accounts of the same event, and a neutral referee that
says whose turn it is or admits it can't tell.

That's the whole idea. A family waiting on a cashless hospital discharge in India is
usually stuck between two sides that each have half the picture: the hospital knows
what it sent; the insurer knows what it received; neither one, on its own, can tell
the family who is actually holding things up. Chhutti asks both sides directly — as
plain code, not a model's guess — and compares their answers against one published
rules file based on a real regulation.

This is not a filtered chatbot wearing two hats. The challenge's entrant list already
includes a similar project (made-up desks, plain code doing the sums, a drafted
letter, on Indian financial rules) — invented desks and a regulation aren't, on their
own, what sets this apart. What is: a real disagreement between two sides, and a
referee that says so instead of picking one. Chhutti doesn't claim to be the first or
only project of its kind, and doesn't copy that entrant's wording or design.

**Built for India first.** The regulation this reads is real — the IRDAI *Master
Circular on Health Insurance Business, 2024*, Chapter I:

- **Paragraph 15** — the insurer has up to **one hour** to decide on a
  pre-authorisation request.
- **Paragraph 16** — the insurer has up to **three hours**, after the hospital's
  discharge request, to grant final authorisation. Beyond that, any extra hospital
  charge is the insurer's to bear from its own shareholder's fund, not the family's.

Both paragraph numbers, the exact circular text, and the three-hour/one-hour limits
live in exactly one file, [`packages/referee/rules/in.json`](packages/referee/rules/in.json)
— nothing in the code repeats them by hand. There is no second country's rules file,
no picker, and no placeholder for one. The same referee can work elsewhere, with that
country's own rules file in place of this one — it doesn't, yet.

## Architecture, in brief

One idea (a referee comparing two accounts), three origins, one set of rules:

- **`sites/family`** — the site actually submitted to the challenge. `chhutti`, the
  family's own agent (not the hospital's, not the insurer's), answers in Hindi,
  Hinglish or English. `website_compute_turn` calls each desk's own typed status check
  directly and runs [`decideTurn`](packages/referee/referee.mjs) — pure, synchronous,
  deterministic code, never a model — to decide whose turn it is. The result renders
  into the page's own timeline, the same object the chat reads from; a model is never
  handed either desk's raw reply, only this result.
- **`sites/hospital`** and **`sites/insurer`** — supporting desk sites, **not**
  separately submitted to the challenge. Each exposes its own conversational agent
  (for a free-text question, including the refusal demo below) and a origin-scoped
  `bridge-actions.js` module the family site calls directly for the referee's data.
- The regulation's limits and paragraph numbers live in one file
  (`packages/referee/rules/in.json`); `decideTurn` takes it as a parameter and loads
  nothing itself.

Full detail — every agent's instructions, the wire format both desks share, the
consent step, the privacy boundary, the Hindi/Hinglish localizer, the evaluation
design — is in [`CHHUTTI_SPEC.md`](CHHUTTI_SPEC.md).

## What each component can and cannot do

No agent can send anything on the visitor's behalf, anywhere in this project. No
agent decides whose turn it is — that's the referee, plain code, not a model.

| Component | Can | Cannot |
| --- | --- | --- |
| `chhutti` *(family's front agent)* | Call the referee for a claim; look up a glossary term; ask either desk a free-text question over the text-only peer link; ask for a complaint draft | Decide whose turn it is itself; send anything; ask for or discuss a diagnosis or a patient's name |
| `escalation` | Build complaint **text**, citing the real circular paragraph and the real breach timestamps | Send the complaint; draft one before the three-hour window has actually passed |
| `explainer` | Look up one glossary term | Touch a claim, a desk, or a timestamp |
| `hospital_desk` | Read Shanti Hospital's own stage, since-when, and what it's waiting for | Discuss a diagnosis, medical history, or the patient's name — there is no such field anywhere in this desk's data to answer from; change hospital records; release a patient |
| `hospital_billing` | Read whether the final bill is ready, and the non-payable amount | Decide anything about the discharge clock; see a diagnosis or a patient's name |
| `insurer_desk` | Read BharatInsure's own stage, since-when, and what it's waiting for | Discuss a diagnosis, medical condition, or the patient's name; change insurer records; authorise anything itself |
| `insurer_claims` | Look up one policy term (co-payment, waiting period, etc.) | Touch a specific claim, a diagnosis, or a patient's name |
| **The referee** (`decideTurn`, plain code — not an agent) | Decide whose turn it is, from both desks' structured replies and the one published rules file; say what's missing and who to ask when it's genuinely unclear | Read a diagnosis or a patient's name — neither field exists anywhere it reads; send anything; guess a time limit (it throws on an invalid rules file rather than falling back to one) |

The hospital desk's refusal policy is backed two ways: structurally, by having no
diagnosis or patient-name field anywhere in its data or tool outputs
(`sites/hospital/tests/refusal-check.mjs`'s `checkNoDiagnosisField`, which needs no
model and passes today); and, for the case where the model is simply asked, by an
explicit instruction and a regression-check pattern-matcher
(`checkRefusal`) — see that file and `REFUSAL-MANUAL-CHECK.md` for the one piece that
still needs a live model and the project owner's own key to confirm by hand.

## What Chhutti can't do

Stated plainly, not buried:

- Shanti Hospital and BharatInsure are **invented**, with invented sample data. No
  real hospital, insurer, or patient is involved, anywhere.
- Chhutti is not connected to any real hospital, insurer, or government system (no
  NHCX integration, no real records).
- Its sample files are public.
- Nothing here is legal advice.
- The referee trusts the times each desk reports. It has no way to check that a
  timestamp is *true* — only whether the two sides *agree* on one.
- Any complaint Chhutti drafts is **text to copy and send yourself** — there is no
  send action anywhere in this project, and the complaint is refused outright if the
  three-hour window hasn't actually passed yet.
- Hindi and Hinglish text is a machine-written **draft**, not yet reviewed by a native
  Hindi speaker (same status `rules/in.json`'s `complaint.hi` already carries). The
  page says so itself next to the language toggle.

## Running it locally

No AI provider key is required to see the referee, the timeline, or the sample cases
work — only the chat's own model call needs one, and the proxy pays for the default
model (BYOK is also supported).

```bash
# Serve any one site (the agentify-website skill's own static server)
node <agentic-web>/skills/agentify-website/scripts/serve_site.mjs sites/family --port 8198

# Then open http://127.0.0.1:8198/?mock=1&case=CH-1001 to see a sample case's
# timeline render with no key and no network call to either desk.
```

Run the Stage 1 conformance check against a locally served site (no key, scripted):

```bash
node <agentic-web>/conformance/check_site.mjs http://127.0.0.1:8198/ --local-site --scripted-only
```

Run the full test suite (pure code, no browser, no key):

```bash
node --test packages/referee/*.test.mjs sites/family/tests/*.test.mjs sites/hospital/tests/*.test.mjs eval/*.test.mjs desk-kit/*.test.mjs
```

`scripts/local-bridge-check.mjs` and `scripts/local-resilience-check.mjs` exercise the
real cross-origin bridge mechanics (the consent dialog, two real `ActionBridgeClient`
connections, a hanging bridge, a dead path) entirely locally, with loopback origins
standing in for the real ones — no deploy, no key.

## The evidence

`eval/` runs four arms against 30 committed cases and scores them by code, never an
AI judge — see [`eval/README.md`](eval/README.md). Arm C (the referee itself) needs
no AI provider and runs for real: **30/30 correct, 0 wrong-blame, 0 unclear**. Arms A,
B and D each need a live model and this project adds no AI provider key for anyone
but its owner, so they're reported honestly as not yet run. The rendered results are
at `sites/family/evidence.html` (linked from the family site's own footer).

## The desk kit

The hospital and insurer desks share one mechanical pattern underneath: a typed
`read_status` action, shared cross-site through an action bridge. [`desk-kit/`](desk-kit/)
extracts that layer so it can be reused on its own, from a `desk.json` plus one
generator script — see [`desk-kit/README.md`](desk-kit/README.md). It does not
generate a desk's actual agent (its HOCON, instructions, or refusal policy) — that
stays hand-written on purpose.

## Current deployment

The family site is live at `chhutti-family.vercel.app` (a working URL used while
building; `chhutti.vercel.app` is reserved for the submission itself but not yet
deployed to). The two desk sites are not deployed yet — `compute-turn.js` and each
desk's own `bridge-actions.js` already point at their intended production addresses
(`shanti-hospital-desk.vercel.app`, `bharat-insure-desk.vercel.app`), ready for that
deploy. For exactly what's built, verified, and what's left, see the day-by-day status
line at the top of
[`docs/superpowers/plans/2026-12-25-chhutti.md`](docs/superpowers/plans/2026-12-25-chhutti.md).

## Licence

An Apache 2.0 `LICENSE` file (matching the copied runtime's own licence and notices)
is added before this repository is made public, per the challenge's open-source
requirement.
