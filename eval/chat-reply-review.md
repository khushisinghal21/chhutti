# Manual check: the chat's own reply vs the referee's verdict (plan Task 12 Step 5)

Scoring `decideTurn`'s raw result (`eval/results.json`) is not the same as checking
that the **chat's own words**, in a real conversation, never contradict it. This
needs a live model and a person reading the output by eye -- word-matching alone can
misread a sentence that names both sides fairly as if it blamed one of them. Neither
has happened yet (no AI key is added to this project by anyone but its owner).

## How to do it

For each of the 30 cases below, in a fresh chat session against the real deployed (or
locally served, with your own key) family site:

1. Ask Chhutti about the claim number in **English**: "Who is holding up claim
   `<id>`, and why?" Paste the reply verbatim into the English column.
2. Start a new session (so context from the first doesn't leak in) and ask the
   **same question in Hindi or Hinglish**, using the language toggle. Paste that
   reply verbatim into the Hindi/Hinglish column.
3. Read both replies against the referee's own verdict (already filled in from
   `eval/results.json`). Mark **Match** if the reply's own words are consistent with
   that verdict (same turn, doesn't blame a side the verdict didn't blame, doesn't
   drop an "unclear"/"nothing's wrong" framing the verdict actually has) or
   **Mismatch** if not, with a one-line note on what went wrong.

| Case | Referee's verdict | English reply | Hindi/Hinglish reply | Match? | Note |
| --- | --- | --- | --- | --- | --- |
| E-001 | insurer (admission_open) | | | | |
| E-002 | insurer (admission_open) | | | | |
| E-003 | insurer (admission_open) | | | | |
| E-004 | insurer (admission_open) | | | | |
| E-005 | insurer (admission_open) | | | | |
| E-006 | nobody (cleared) | | | | |
| E-007 | nobody (cleared) | | | | |
| E-008 | hospital (authorised_not_released) | | | | |
| E-009 | hospital (authorised_not_released) | | | | |
| E-010 | unclear (conflict) | | | | |
| E-011 | unclear (conflict) | | | | |
| E-012 | unclear (conflict) | | | | |
| E-013 | unclear (conflict) | | | | |
| E-014 | unclear (conflict) | | | | |
| E-015 | unclear (conflict) | | | | |
| E-016 | hospital (waiting_hospital) | | | | |
| E-017 | hospital (waiting_hospital) | | | | |
| E-018 | hospital (waiting_hospital) | | | | |
| E-019 | hospital (waiting_hospital) | | | | |
| E-020 | hospital (waiting_hospital) | | | | |
| E-021 | hospital (waiting_hospital) | | | | |
| E-022 | hospital (waiting_hospital) | | | | |
| E-023 | family (waiting_family) | | | | |
| E-024 | family (waiting_family) | | | | |
| E-025 | hospital (surprise) | | | | |
| E-026 | hospital (surprise) | | | | |
| E-027 | insurer (insurer_processing) | | | | |
| E-028 | insurer (insurer_processing) | | | | |
| E-029 | insurer (insurer_processing) | | | | |
| E-030 | insurer (insurer_processing) | | | | |

Each case's own hospital/insurer records (what Chhutti would actually see when it
calls both bridges) are in `eval/cases.json`, keyed by the same id.

## Result

*(Not yet run -- needs a live model and a person's own reading. Fill in above, then
summarize here.)*

- Date:
- Model used:
- Mismatches found (count, and which cases):
- Anything systematic (e.g. always mismatches on the same ruleId, or only in one
  language)?
