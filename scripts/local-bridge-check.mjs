#!/usr/bin/env node
// Drives the REAL cross-origin bridge path -- the real consent dialog, two real
// ActionBridgeClient connections over real hidden iframes + postMessage to the real
// desks, normaliseReply, and decideTurn -- for one claim, entirely locally, with no
// deploy and no AI key (CHHUTTI_SPEC.md v1.5 S3.4/S3.5; plan Task 6, and the browser
// test CHHUTTI_FIXES_4.md's fix 5 asked for -- this does it with zero new
// dependencies, not Playwright, in the same spirit as the rest of this project).
//
// Why not the chat/LLM layer: serve_site.mjs serves static files only -- it does not
// run api/llm/chat/completions.js -- so there is no model to decide to call
// compute_turn. This script calls computeTurn() directly instead, which is the right
// level for this check anyway: whether the LLM decides to call the tool is a separate,
// already-covered concern (P1/P3); this is about the bridge mechanics and the
// referee's result.
//
// How: copies sites/family, sites/hospital and sites/insurer into a temp folder,
// patches ONLY the throwaway copies (never the real files) so the family's desk
// origins and each desk's bridge callerOrigins point at three distinct loopback
// origins (127.0.0.1, localhost, ::1 -- the same trick references/linking.md
// documents for testing two linked sites on one machine), serves all three with
// serve_site.mjs, drives real headless Chrome over its own DevTools Protocol with
// nothing but the global WebSocket (no Puppeteer/Playwright), and cleans up after
// itself.
//
// Usage:
//   node scripts/local-bridge-check.mjs [claim_no] [expectedTurn]
// Examples:
//   node scripts/local-bridge-check.mjs                     # CH-1001, expects "hospital"
//   node scripts/local-bridge-check.mjs CH-1045 family
//   node scripts/local-bridge-check.mjs CH-1009 unclear

import { mkdtemp, cp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const AW_SCRIPTS = path.join(ROOT, "..", "agentic-web", "skills", "agentify-website", "scripts");
// Falls back to a sibling checkout if the one above doesn't exist -- set
// AGENTIC_WEB_DIR if this script is run from somewhere else.
const SERVE_SITE = process.env.AGENTIC_WEB_DIR
  ? path.join(process.env.AGENTIC_WEB_DIR, "skills", "agentify-website", "scripts", "serve_site.mjs")
  : path.join(AW_SCRIPTS, "serve_site.mjs");

const CHROME_CANDIDATES = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium-browser",
];
const CDP_PORT = 9333 + Math.floor(Math.random() * 500); // avoid colliding with a concurrent run

const INSURER_URL = "http://127.0.0.1:8301";
const HOSPITAL_URL = "http://localhost:8302";
const FAMILY_URL = "http://[::1]:8303/";

const claimNo = process.argv[2] || "CH-1001";
const expectedTurn = process.argv[3] || "hospital";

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
  await cp(path.join(ROOT, "sites", "hospital"), path.join(scratchDir, "hospital"), { recursive: true });
  await cp(path.join(ROOT, "sites", "insurer"), path.join(scratchDir, "insurer"), { recursive: true });

  const computeTurnPath = path.join(scratchDir, "family", "compute-turn.js");
  let s = await readFile(computeTurnPath, "utf8");
  s = s.replace(
    /export const HOSPITAL_ORIGIN = ".*?";/,
    `export const HOSPITAL_ORIGIN = "${HOSPITAL_URL}"; // LOCAL BRIDGE CHECK OVERRIDE -- never commit this value`
  );
  s = s.replace(
    /export const INSURER_ORIGIN = ".*?";/,
    `export const INSURER_ORIGIN = "${INSURER_URL}"; // LOCAL BRIDGE CHECK OVERRIDE -- never commit this value`
  );
  await writeFile(computeTurnPath, s);

  for (const desk of ["hospital", "insurer"]) {
    const bridgePath = path.join(scratchDir, desk, "bridge", "bridge-actions.js");
    let b = await readFile(bridgePath, "utf8");
    const probe = '  static CALLERS = [\n    "https://chhutti-family.vercel.app",\n  ];';
    if (!b.includes(probe)) {
      throw new Error(`${desk}'s bridge-actions.js CALLERS block has changed shape -- update this script's patch.`);
    }
    b = b.replace(
      probe,
      '  static CALLERS = [\n    "https://chhutti-family.vercel.app",\n    "http://[::1]:8303", // LOCAL BRIDGE CHECK OVERRIDE -- never commit this value\n  ];'
    );
    await writeFile(bridgePath, b);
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
    const result = await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise, replMode: true });
    if (result.exceptionDetails) {
      throw new Error(`Page error: ${result.exceptionDetails.text}`);
    }
    return result.result.value;
  }
}

async function pollUntil(fn, { timeoutMs = 15000, intervalMs = 200 } = {}) {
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
  const profileDir = await mkdtemp(path.join(tmpdir(), "local-bridge-check-chrome-"));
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

    await cdp.evaluate(`
      (async () => {
        const mod = await import('./compute-turn.js');
        window.__lbc_result = null;
        window.__lbc_error = null;
        mod.computeTurn(${JSON.stringify(claimNo)}).then(
          (r) => { window.__lbc_result = r; },
          (e) => { window.__lbc_error = String(e && e.stack || e); }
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

    await pollUntil(() => cdp.evaluate(`window.__lbc_result !== null || window.__lbc_error !== null`), { timeoutMs: 20000 });
    const error = await cdp.evaluate(`window.__lbc_error`);
    if (error) throw new Error(`computeTurn threw: ${error}`);
    return await cdp.evaluate(`window.__lbc_result`);
  } finally {
    chrome.kill();
    await rm(profileDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function main() {
  const scratchDir = await mkdtemp(path.join(tmpdir(), "local-bridge-check-"));
  console.log(`Scratch copies in ${scratchDir} (throwaway -- the real sites/ files are never touched).`);
  await setUpCopies(scratchDir);

  const insurer = serve(path.join(scratchDir, "insurer"), ["--port", "8301"]);
  const hospital = serve(path.join(scratchDir, "hospital"), ["--port", "8302", "--open-as", "localhost"]);
  const family = serve(path.join(scratchDir, "family"), ["--host", "::1", "--port", "8303"]);
  try {
    await waitForHttp(`${INSURER_URL}/agent-manifest.json`);
    await waitForHttp(`${HOSPITAL_URL}/agent-manifest.json`);
    await waitForHttp(FAMILY_URL + "agent-manifest.json");

    console.log(`computeTurn(${JSON.stringify(claimNo)}) over the real bridges, consent accepted...`);
    const result = await driveBrowser();
    console.log(JSON.stringify(result, null, 2));

    const pass = result.turn === expectedTurn;
    console.log(`\n${pass ? "PASS" : "FAIL"}: expected turn "${expectedTurn}", got "${result.turn}".`);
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
