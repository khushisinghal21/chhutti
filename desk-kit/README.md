# The desk kit

Chhutti's hospital and insurer sites are the same shape underneath: one typed
"read_status" action, shared with another site through an action bridge, backed by a
public data file. This kit extracts that one mechanical layer so it can be reused on
its own, for a new "desk" — a one-sided typed status check — without rewriting
`bridge-actions.js` and `read-status.js` by hand each time (CHHUTTI_SPEC.md §6).

**What it generates:** `bridge/bridge-actions.js`, `read-status.js`, and a one-case
`data/<name>.json` skeleton — the mechanical read-and-validate layer, proven to be
structurally identical (same `callerOrigins`, `inputSchema`, `outputSchema`) to
Chhutti's own real, already-working `sites/hospital` and `sites/insurer` desks
(`generate-desk.test.mjs` regenerates both from their own `desk.json` and compares
the result against the real files).

**What it does NOT generate — still written by hand, deliberately:** the desk's
`.hocon` (its front agent, any specialist, its refusal policy, its instructions), its
`agent-manifest.json`, and running `build_network.mjs` to produce the rest
(`bridge/action-bridge.html`, `.well-known/*`, etc.). A desk's actual conversational
behaviour — what it refuses to discuss, how it phrases an answer — is not boilerplate.
Templating it would hide the one part a reader most needs to see for themselves, not
save real work; see `sites/hospital/hospital_desk.hocon` and
`sites/insurer/insurer_desk.hocon` as the two worked examples of what still has to be
written after this kit runs.

## Usage

1. Write a `desk.json` describing your desk — see `desk.schema.json` for the exact
   shape, and `examples/hospital.desk.json` / `examples/insurer.desk.json` for two
   real ones (they describe exactly what `sites/hospital` and `sites/insurer` already
   do).
2. Run:
   ```
   node desk-kit/generate-desk.mjs path/to/your.desk.json path/to/output-directory
   ```
3. Copy the generated `bridge/bridge-actions.js`, `read-status.js`, and
   `data/<name>.json` into your new site, beside a copy of `sites/family/runtime/`
   (the same unedited `nsdeploy` browser runtime copy every site in this project
   uses) and `sites/hospital/bridge/action-bridge.html`'s build setup.
4. Write the `.hocon`, by hand, for this desk's own front agent and any specialist —
   its refusal policy (if any), its sample queries, its instructions. Build it with
   `build_network.mjs --manifest agent-manifest.json --check`.
5. Register the generated `read_status` action in your own `site-actions.js` too (the
   page's own front agent needs the same action locally, not only over the bridge —
   see `sites/hospital/site-actions.js` for the two-line pattern: import the same
   `readStatus` function, wrap it as a local action).

## Why a desk.json, not just copying a file

`desk.json` names only what's actually different between two desks: the field names
and types `read_status` returns, which origins may call it, and the desk's own
display name. Everything else about the read/validate mechanics (always sending `""`
for "not yet happened" rather than `null`, requiring every field with no optional
union, the bridge's one-way `CALLERS` check, the wire-format minutes-ago convention so
a demo case never goes stale) is the part of the pattern that should never vary
between desks, and is exactly what the generator fixes in place.
