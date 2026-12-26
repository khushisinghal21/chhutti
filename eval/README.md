# The evidence (plan Task 12)

Four arms, scored by code against 30 committed cases -- never an AI judge.

- **`eval/cases.json`** — the 30 cases (`eval/build-cases.mjs` is how it was built;
  re-running that script is idempotent and does not change the committed answers).
  Written and reviewed **before** any arm ran, so no arm's own output could shape what
  "correct" means for a case.
- **`eval/run.mjs`** — runs all four arms, scores each against the committed answer,
  writes `eval/results.json`.
- **`eval/run.test.mjs`** — tests the harness itself (the scoring buckets, the
  not-run path, a stubbed model) without needing a real one.
- **`sites/family/evidence.html`** — renders the results.

## The four arms

| Arm | Sees | Needs |
| --- | --- | --- |
| **A** | Only the insurer's own side | A live model |
| **B** | Only the hospital's own side | A live model |
| **C** | Both sides, through `decideTurn` | Nothing -- plain code, no model anywhere |
| **D** | Both sides and `rules/in.json`, but no referee code | A live model |

**Arm C runs for real every time `node eval/run.mjs` runs** — it IS the product, and
needs no AI provider. As of 26 December 2026: **30/30 correct, 0 blamed the wrong
side, 0 said unclear** (`eval/results.json`).

**Arms A, B and D need a live model**, and this project adds no AI provider key for
anyone but its own owner (see `CHHUTTI_NOTES.md`). They report `{status: "not_run"}`
with the reason, never a fabricated number. To actually run them:

```js
import { runEval } from "./run.mjs";

const results = await runEval({
  askModel: async (prompt) => {
    // Call your own model here (BYOK, or this project's own proxy once it has a
    // key) and return its final text. The same function serves all three arms --
    // what each one is allowed to SEE is already baked into the prompt runEval
    // builds for it, not into which function gets called.
    return callYourModel(prompt);
  },
});
```

Then write the result:

```js
import { writeFileSync } from "node:fs";
writeFileSync("eval/results.json", JSON.stringify(results, null, 2) + "\n");
```

Re-render `sites/family/evidence.html` from the new `eval/results.json` once that's
done (the page reads the file directly; no build step).

## Blind labelling (Step 2)

The plan asks for about 10 of the 30 cases to be labelled blind by someone other than
the rule-writer (a family member or billing staff from the project's own outreach),
without seeing the referee's rules or its output -- a check against the rule-writer's
own bias in deciding what "correct" means.

**As of 26 December 2026, this has not happened.** `eval/cases.json`'s
`blind_labelled_by` is `null` and every case's own `blind_labelled` is `false` --
recorded plainly, exactly as the plan's own fallback says to do when nobody is
available, rather than silently left out of the report. `sites/family/evidence.html`
states this directly rather than implying a blind check occurred.

To actually do it: have that person independently decide, for ~10 of the 30 cases
(`eval/cases.json`, without `correct` or `reason` showing), what they think the right
answer is and why -- without reading `packages/referee/`, `rules/in.json`, or this
file. Then compare their answer to `correct.turn` for those cases, set
`blind_labelled: true` on them, `blind_labelled_by` to who did it, and re-run
`eval/run.mjs` -- the harness already splits "all cases" from "blind-labelled only" in
its summary (`arms.<X>.blind_labelled`), it just has nothing to show yet.

## The chat's own reply (Step 5)

Scoring the referee's raw result (above) is not the same as checking that the
**chat's own words** never contradict it -- a model could, in principle, read a
correct `because` and still phrase a reply that sounds like it's blaming a side, or
drop the "unclear" framing. Word-matching alone can misread a sentence that names
both sides fairly, so this has to be read by a person, not scored by code (CHHUTTI_SPEC.md
v1.5's own scope deliberately does not claim an AI judge can do this reliably either).

This also needs a live model (the actual chat, in both languages), so it has not
happened yet either. `eval/chat-reply-review.md` is the template for doing it once a
key exists: ask Chhutti about all 30 cases, in English and in Hindi/Hinglish, paste
each reply next to the referee's own verdict, and mark match/mismatch by eye.
