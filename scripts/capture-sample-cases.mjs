#!/usr/bin/env node
// Builds sites/family/data/sample-cases.json -- the bundled snapshot "Try a sample
// case" and `?mock=1` read from, never a live bridge call (CHHUTTI_SPEC.md v1.5 S3.9).
//
// It is a plain merge of both desks' own case files, keyed by claim_no, keeping each
// side's data in the SAME "<field>_minutes_ago" shape those files already use (fix 2
// of a working review) -- not a captured decideTurn() result. A captured result would
// bake in whatever "now" was at capture time, and go stale exactly the way a fixed
// calendar date did before fix 2; a merge of the minutes-ago source data never does,
// because sites/family/mock-cases.js converts it to wire time the same way
// read-status.js does for the real desks, at render time, every time.
//
// Usage:
//   node scripts/capture-sample-cases.mjs          # write the merge
//   node scripts/capture-sample-cases.mjs --check  # verify only, no write

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const HOSPITAL_CASES = path.join(ROOT, "sites", "hospital", "data", "hospital-cases.json");
const INSURER_CASES = path.join(ROOT, "sites", "insurer", "data", "insurer-cases.json");
const DEST = path.join(ROOT, "sites", "family", "data", "sample-cases.json");

function buildMerge() {
  const hospitalCases = JSON.parse(readFileSync(HOSPITAL_CASES, "utf8"));
  const insurerCases = JSON.parse(readFileSync(INSURER_CASES, "utf8"));
  const hospitalClaims = Object.keys(hospitalCases).sort();
  const insurerClaims = Object.keys(insurerCases).sort();
  if (JSON.stringify(hospitalClaims) !== JSON.stringify(insurerClaims)) {
    throw new Error(
      `The two desks' case files don't cover the same claims.\n  hospital: ${hospitalClaims}\n  insurer:  ${insurerClaims}`
    );
  }
  const merged = {};
  for (const claimNo of hospitalClaims) {
    merged[claimNo] = { hospital: hospitalCases[claimNo], insurer: insurerCases[claimNo] };
  }
  return merged;
}

function run(check) {
  const merged = buildMerge();
  const content = JSON.stringify(merged, null, 2) + "\n";
  if (check) {
    if (!existsSync(DEST) || readFileSync(DEST, "utf8") !== content) {
      console.error("sites/family/data/sample-cases.json is out of date with the two desks' case files.");
      console.error("Run: node scripts/capture-sample-cases.mjs");
      return 1;
    }
    console.log("sites/family/data/sample-cases.json matches both desks' case files.");
    return 0;
  }
  writeFileSync(DEST, content);
  console.log(`Wrote ${Object.keys(merged).length} case(s) to sites/family/data/sample-cases.json.`);
  return 0;
}

process.exit(run(process.argv.includes("--check")));
