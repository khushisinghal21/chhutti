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

## Still to check by hand -- Task 11, needs live or fixture desk servers

`check_site.mjs` never actually lets a bridge accept a connection and then hang, or
points at a dead path, so these two still need a real browser against servers this
check doesn't control:

1. **A hanging bridge.** Point one desk's bridge URL (temporarily, in a local test
   copy of `compute-turn.js` or via a hosts-file-style override) at a page that loads
   and never answers a `postMessage` "connect". Ask about a claim, allow the consent
   dialog, and time how long before that side is reported silent -- expect ~8s
   (`BRIDGE_TIMEOUT_MS`), not `action-transport.js`'s own 10s/180s internal limits.
2. **A dead path.** Same, but point at a URL with nothing listening. Expect the same
   ~8s silent result, from `connect()`'s own handshake timeout firing first.

Record the actual wait time and the exact headline shown for each, once both desks are
deployed somewhere a dead/hanging fixture can be swapped in without touching the real
origins.
