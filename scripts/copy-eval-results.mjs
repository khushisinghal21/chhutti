#!/usr/bin/env node
// Copies eval/results.json into sites/family/data/eval-results.json, so the family
// site -- the only thing Vercel actually publishes -- can load it (same reason
// scripts/copy-referee.mjs exists: a browser can only fetch files the site it loaded
// actually publishes; eval/ lives outside sites/family/).
//
// eval/ stays the only place to RUN the evaluation (node eval/run.mjs). Run this
// script (no flags) after any re-run that changes eval/results.json, and commit the
// copy. Run it with --check to confirm the copy still matches the source.
//
// Usage:
//   node scripts/copy-eval-results.mjs          # copy
//   node scripts/copy-eval-results.mjs --check  # verify only, no write

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SRC = path.join(ROOT, "eval", "results.json");
const DEST = path.join(ROOT, "sites", "family", "data", "eval-results.json");

function run(check) {
  const content = readFileSync(SRC, "utf8");
  if (check) {
    if (!existsSync(DEST) || readFileSync(DEST, "utf8") !== content) {
      console.error("sites/family/data/eval-results.json is out of date with eval/results.json.");
      console.error("Run: node scripts/copy-eval-results.mjs");
      return 1;
    }
    console.log("sites/family/data/eval-results.json matches eval/results.json.");
    return 0;
  }
  mkdirSync(path.dirname(DEST), { recursive: true });
  writeFileSync(DEST, content);
  console.log("Copied eval/results.json into sites/family/data/eval-results.json.");
  return 0;
}

process.exit(run(process.argv.includes("--check")));
