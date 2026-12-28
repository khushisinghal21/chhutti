#!/usr/bin/env node
// Plan Task 11, Steps 1-2: a hanging bridge and a dead path, over the REAL
// ActionBridgeClient/iframe/postMessage mechanics -- entirely locally, no deploy, no
// key. Same reasoning and the same trick (three distinct loopback origins) as
// scripts/local-bridge-check.mjs; this script is its sibling, standing in a broken
// fixture for one desk instead of a working copy of it.
//
// "hang" fixture: a static page at /bridge/action-bridge.html that loads successfully
// (so the iframe's src resolves) but posts no "ready" message back -- ActionBridgeClient's
// connect() (runtime/action-transport.js) never resolves its handshake, so
// compute-turn.js's own 8-second BRIDGE_TIMEOUT_MS wrapper is what actually fires
// first (well before action-transport's own internal 10s handshake timeout).
//
// "dead" fixture: a server IS running at that origin (so the HTTP/TCP layer responds
// fast and deterministically in headless Chrome, unlike a raw connection-refused
// port, whose retry timing was observed to occasionally stall this script's own CDP
// round-trips well past a minute -- not a bug in the product, a quirk of this check's
// own harness worth avoiding rather than debugging further), but nothing is served at
// /bridge/action-bridge.html -- a 404, same as "a URL with nothing at it." The
// resulting page posts no "ready" message either way, so the outcome and the timeout
// mechanism are identical to the hang fixture.
//
// Usage:
//   node scripts/local-resilience-check.mjs hang
//   node scripts/local-resilience-check.mjs dead

import { mkdtemp, mkdir, cp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const AW_SCRIPTS = path.join(ROOT, "..", "agentic-web", "skills", "agentify-website", "scripts");
const SERVE_SITE = process.env.AGENTIC_WEB_DIR
  ? path.join(process.env.AGENTIC_WEB_DIR, "skills", "agentify-website", "scripts", "serve_site.mjs")
  : path.join(AW_SCRIPTS, "serve_site.mjs");

const CHROME_CANDIDATES = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium-browser",
];
const CDP_PORT = 9733 + Math.floor(Math.random() * 500);

const INSURER_URL = "http://127.0.0.1:8311";
const HOSPITAL_URL = "http://localhost:8312"; // either hanging fixture, or never served (dead)
const FAMILY_URL = "http://[::1]:8313/";
const CLAIM_NO = "CH-1023"; // any real insurer case; hospital's reply is what's broken here

const mode = process.argv[2];
if (!["hang", "dead"].includes(mode)) {
  console.error('Usage: node scripts/local-resilience-check.mjs <hang|dead>');
  process.exit(2);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function findChrome() {
  for (const candidate of CHROME_CANDIDATES) {
    try {
      await readFile(candidate);
      return candidate;
    } catch {}
  }
  throw new Error(`No Chrome found among: ${CHROME_CANDIDATES.join(", ")}. Set CHROME_PATH.`);
}

async function setUpCopies(scratchDir) {
  await cp(path.join(ROOT, "sites", "family"), path.join(scratchDir, "family"), { recursive: true });
  await cp(path.join(ROOT, "sites", "insurer"), path.join(scratchDir, "insurer"), { recursive: true });

  const computeTurnPath = path.join(scratchDir, "family", "compute-turn.js");
  let s = await readFile(computeTurnPath, "utf8");
  s = s.replace(
    /export const HOSPITAL_ORIGIN = ".*?";/,
    `export const HOSPITAL_ORIGIN = "${HOSPITAL_URL}"; // LOCAL RESILIENCE CHECK OVERRIDE -- never commit this value`
  );
  s = s.replace(
    /export const INSURER_ORIGIN = ".*?";/,
    `export const INSURER_ORIGIN = "${INSURER_URL}"; // LOCAL RESILIENCE CHECK OVERRIDE -- never commit this value`
  );
  await writeFile(computeTurnPath, s);

  const bridgePath = path.join(scratchDir, "insurer", "bridge", "bridge-actions.js");
  let b = await readFile(bridgePath, "utf8");
  const probe = '  static CALLERS = [\n    "https://chhutti-family.vercel.app",\n  ];';
  if (!b.includes(probe)) {
    throw new Error(`insurer's bridge-actions.js CALLERS block has changed shape -- update this script's patch.`);
  }
  b = b.replace(
    probe,
    '  static CALLERS = [\n    "https://chhutti-family.vercel.app",\n    "http://[::1]:8313", // LOCAL RESILIENCE CHECK OVERRIDE -- never commit this value\n  ];'
  );
  await writeFile(bridgePath, b);

  if (mode === "hang") {
    const fixtureDir = path.join(scratchDir, "hospital-fixture");
    await mkdir(path.join(fixtureDir, "bridge"), { recursive: true });
    // Loads fine (so the iframe's src resolves) and posts no "ready" message back --
    // ActionBridgeClient.connect()'s handshake promise is never resolved by this page.
    await writeFile(
      path.join(fixtureDir, "bridge", "action-bridge.html"),
      "<!doctype html>\n<title>Hanging bridge fixture</title>\n<p>Loads. Never answers.</p>\n"
    );
  } else {
    // "dead": a server runs, but nothing is served at the expected path -- a 404.
    const fixtureDir = path.join(scratchDir, "hospital-fixture");
    await mkdir(fixtureDir, { recursive: true });
    await writeFile(path.join(fixtureDir, "index.html"), "<!doctype html>\n<p>Nothing here.</p>\n");
  }
}

function serve(dir, args) {
  const child = spawn("node", [SERVE_SITE, dir, ...args], { stdio: "ignore" });
  return child;
}

async function waitForHttp(url, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await sleep(150);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.seq = 0;
    this.pending = new Map();
    this.listeners = [];
    ws.addEventListener("message", (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id !== undefined && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method) {
        for (const fn of this.listeners) fn(msg.method, msg.params);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  onEvent(fn) {
    this.listeners.push(fn);
  }
  waitForEvent(method, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${method}`)), timeoutMs);
      const handler = (m, p) => {
        if (m === method) {
          clearTimeout(timer);
          this.listeners = this.listeners.filter((f) => f !== handler);
          resolve(p);
        }
      };
      this.onEvent(handler);
    });
  }
  async evaluate(expression, { awaitPromise = false } = {}) {
    // replMode omitted: combined with awaitPromise it has been observed to silently
    // break object returnByValue on this Chrome version (see Task 10's verification
    // notes) -- not needed here regardless, since nothing re-declares a top-level
    // const/let across repeated evaluate() calls in this script.
    const result = await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise });
    if (result.exceptionDetails) {
      throw new Error(`Page error: ${result.exceptionDetails.text}`);
    }
    return result.result.value;
  }
}

async function pollUntil(fn, { timeoutMs = 15000, intervalMs = 150 } = {}) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() > deadline) throw new Error("Timed out polling for a condition.");
    await sleep(intervalMs);
  }
}

async function driveBrowser() {
  const chromeBinary = await findChrome();
  const profileDir = await mkdtemp(path.join(tmpdir(), "local-resilience-check-chrome-"));
  const chrome = spawn(
    chromeBinary,
    ["--headless=new", "--disable-gpu", "--no-sandbox", `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profileDir}`, "about:blank"],
    { stdio: "ignore" }
  );
  try {
    await waitForHttp(`http://127.0.0.1:${CDP_PORT}/json/version`);
    const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
    const ws = new WebSocket(list[0].webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve, { once: true });
      ws.addEventListener("error", reject, { once: true });
    });
    const cdp = new Cdp(ws);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");

    const navPromise = cdp.waitForEvent("Page.loadEventFired", 15000);
    await cdp.send("Page.navigate", { url: FAMILY_URL });
    await navPromise;

    const startedAt = Date.now();
    await cdp.evaluate(`
      (async () => {
        const mod = await import('./compute-turn.js');
        window.__lrc_result = null;
        window.__lrc_error = null;
        mod.computeTurn(${JSON.stringify(CLAIM_NO)}).then(
          (r) => { window.__lrc_result = r; },
          (e) => { window.__lrc_error = String(e && e.stack || e); }
        );
        return 'started';
      })()
    `);

    await pollUntil(() => cdp.evaluate(`!!document.querySelector('dialog')`), { timeoutMs: 8000 });
    const clicked = await cdp.evaluate(`
      (() => {
        const dialog = document.querySelector('dialog');
        const button = [...dialog.querySelectorAll('button')].find((b) => b.textContent.includes('Confirm actions'));
        if (!button) return false;
        button.click();
        return true;
      })()
    `);
    if (!clicked) throw new Error('Could not find the "Confirm actions" button in the consent dialog.');

    await pollUntil(() => cdp.evaluate(`window.__lrc_result !== null || window.__lrc_error !== null`), { timeoutMs: 20000 });
    const elapsedMs = Date.now() - startedAt;
    const error = await cdp.evaluate(`window.__lrc_error`);
    if (error) throw new Error(`computeTurn threw: ${error}`);
    const result = await cdp.evaluate(`window.__lrc_result`);
    return { result, elapsedMs };
  } finally {
    chrome.kill();
    await rm(profileDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function main() {
  const scratchDir = await mkdtemp(path.join(tmpdir(), "local-resilience-check-"));
  console.log(`[${mode}] Scratch copies in ${scratchDir} (throwaway -- the real sites/ files are never touched).`);
  await setUpCopies(scratchDir);

  const insurer = serve(path.join(scratchDir, "insurer"), ["--port", "8311"]);
  const hospital = serve(path.join(scratchDir, "hospital-fixture"), ["--port", "8312", "--open-as", "localhost"]);
  const family = serve(path.join(scratchDir, "family"), ["--host", "::1", "--port", "8313"]);
  try {
    await waitForHttp(`${INSURER_URL}/agent-manifest.json`);
    await waitForHttp(`${HOSPITAL_URL}/${mode === "hang" ? "bridge/action-bridge.html" : "index.html"}`);
    await waitForHttp(FAMILY_URL + "agent-manifest.json");

    console.log(`computeTurn(${JSON.stringify(CLAIM_NO)}) with the hospital bridge ${mode === "hang" ? "hanging" : "at a dead path"}, insurer answering normally, consent accepted...`);
    const { result, elapsedMs } = await driveBrowser();
    console.log(JSON.stringify(result, null, 2));
    console.log(`Elapsed: ${elapsedMs}ms`);

    const withinBudget = elapsedMs >= 7000 && elapsedMs <= 11000; // ~BRIDGE_TIMEOUT_MS (8000ms) + overhead, well short of action-transport's own 10s/180s internal limits
    const correctlySilent = result.hospitalSilent === true && result.insurerSilent === false;
    const notInvented = result.turn === "unclear"; // rule 1 fires: never invents a turn from the side that did answer
    const insurerDataUsed = Array.isArray(result.sources) && result.sources.find((s) => s.who === "insurer")?.said?.claim_no === CLAIM_NO;

    console.log(`\nWithin ~8s timeout budget (7-11s): ${withinBudget}`);
    console.log(`hospitalSilent true, insurerSilent false: ${correctlySilent}`);
    console.log(`turn is "unclear", not invented from insurer's real answer: ${notInvented}`);
    console.log(`insurer's real data still present in sources: ${insurerDataUsed}`);

    const pass = withinBudget && correctlySilent && notInvented && insurerDataUsed;
    console.log(`\n${pass ? "PASS" : "FAIL"}`);
    process.exitCode = pass ? 0 : 1;
  } finally {
    insurer.kill();
    hospital.kill();
    family.kill();
    await rm(scratchDir, { recursive: true, force: true }).catch(() => {});
  }
}

main().catch((err) => {
  console.error("ERROR:", err.message);
  process.exitCode = 2;
});
