# Manual browser checks for compute-turn.js

Node has no DOM, so these can't be `node:test` files. `compute-turn.test.mjs` covers
everything that can be tested by substituting `confirm`/`fetchStatus`; this file is for
what's left: the real `ActionBridgeClient` mechanics.

## Declining consent contacts neither desk — already confirmed, not just planned

Run, from the repo root:

```
node skills/agentify-website/scripts/serve_site.mjs sites/family --port 8198
node conformance/check_site.mjs http://127.0.0.1:8198/ --local-site --scripted-only
```

On 25 December 2026 this produced (trimmed):

```
Page check:   model request 1 from chhutti (5 tools); the check's script answered: call website_compute_turn {"claim_no":"Stage 1 check"}.
Page check:   the page asked "Contact both desks about this claim? Ask Shanti Hospital desk — https://shanti-hospital-desk.vercel.app (read) Reads thi…".
Page check:   the check answered No to "Contact both desks about this claim? Ask…" (pressed Escape).
Page check:   model request ... ; the check's script answered: its final text.
```

This is real evidence, from the actual conformance tool driving a real headless browser
-- not a stand-in -- that: the consent dialog shows and names both desk origins before
either connects; declining resolves promptly; the agent still gets a usable final
answer. To re-confirm by eye instead of reading the log, add `--show-browser` and watch
the dialog yourself.

## A hanging bridge and a dead path -- Task 11 Steps 1-2, done

`check_site.mjs` never actually lets a bridge accept a connection and then hang, or
points at a dead path, so neither case is covered above. `scripts/local-resilience-check.mjs`
is the real-browser check for both: same loopback-origin trick as
`scripts/local-bridge-check.mjs`, with one desk's slot standing in a broken fixture
(a page that loads but never answers `postMessage`, or a 404 at the expected path)
instead of a working copy of that desk, while the other desk answers normally.

Run:

```
node scripts/local-resilience-check.mjs hang
node scripts/local-resilience-check.mjs dead
```

On 26 December 2026, both produced (trimmed):

```
$ node scripts/local-resilience-check.mjs hang
...
"hospitalSilent": true,
"insurerSilent": false,
"turn": "unclear",
Elapsed: 8046ms
PASS

$ node scripts/local-resilience-check.mjs dead
...
"hospitalSilent": true,
"insurerSilent": false,
"turn": "unclear",
Elapsed: 8185ms
PASS
```

Both land at ~8.0-8.2s -- `compute-turn.js`'s own `BRIDGE_TIMEOUT_MS` (8000ms) firing,
well before `action-transport.js`'s own internal 10s handshake timeout or its 180s
`request()` timeout ever would. In both cases the insurer's real reply is still
present in `sources` (confirmed by the script, not just asserted), and the result is
`turn: "unclear"` via `decideTurn`'s own rule 1 -- never a turn invented from the one
side that did answer (Task 11 Step 3; also covered, faster, by
`compute-turn.test.mjs`'s `"a timed-out desk is reported as decideTurn's own silence,
the other side's real data still used"`).

## Both live desks down -- Task 11 Step 4, done

As of 26 December 2026, neither desk has ever been deployed
(`https://shanti-hospital-desk.vercel.app/agent-manifest.json` and
`https://bharat-insure-desk.vercel.app/agent-manifest.json` both `404`) -- so "both
desks down" is not a drill, it's the actual current state. Confirmed `Try a sample
case`/`?mock=1` still work in full from the bundled snapshot regardless, serving only
`sites/family` locally with the model unreachable:

```
headline: It's the hospital's turn.
sample note: Sample case. Times are set relative to now.
clock: The three-hour discharge clock has not started yet.
because: [ ... the surprise case's real sentences ... ]
PASS
```

Only "ask live" (`website_compute_turn` over the real bridges) would be affected by
the desks actually being down -- and that already degrades honestly, per the checks
above: it reports each silent desk, never a guess.

## Still to do -- Task 11 Step 5, needs an actual deploy decision

Redeploying both desks and re-running Task 6's check is not a "re-deploy" right now --
neither desk has ever been deployed at all, so this would be their *first* deploy.
That's a real, visible action outside this project's local loop, and this project's
standing rule is no deploy without being asked first. Waiting on that decision before
this step can happen.
