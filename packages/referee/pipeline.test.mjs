// Runs all 8 sample cases through the REAL desk functions -- not hand-made inputs --
// then normaliseReply, then decideTurn, on three widely-separated dates. This is
// exactly the test CHHUTTI_SPEC.md v1.5 S3.3/S3.4 (fixes 1 and 2 of a working review)
// asks for: "A Node test runs each of the 8 cases through the real desk functions...
// Do not use hand-made inputs here: that is how this was missed," and "Run all 8 cases
// with now set to 25 December, 12 January and 19 January. The verdict, and whether the
// clock is late, must be the same on all three dates."
//
// Node's own fetch does not support file: URLs (confirmed by hand before writing this:
// a direct call to readStatus() under plain Node throws "fetch failed"), and
// hospital/insurer read-status.js fetch their data file relative to import.meta.url,
// which is file: outside a browser. The shim below is the only thing in this file that
// isn't the real production code: it gives fetch(file://...) a real answer by reading
// the file from disk, so the REST of the pipeline -- readStatus, read_status,
// normaliseReply, decideTurn -- is exercised completely unmodified.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (url.startsWith('file://')) {
    const text = readFileSync(fileURLToPath(url), 'utf8');
    return new Response(text, { status: 200, headers: { 'content-type': 'application/json' } });
  }
  return realFetch(input, init);
};

const { readStatus } = await import('../../sites/hospital/read-status.js');
const { read_status } = await import('../../sites/insurer/read-status.js');
const { normaliseReply } = await import('./normalise.mjs');
const { decideTurn } = await import('./referee.mjs');

const RULES = JSON.parse(readFileSync(fileURLToPath(new URL('./rules/in.json', import.meta.url)), 'utf8'));

const CLAIM_NUMBERS = [
  'CH-1001', 'CH-1009', 'CH-1017', 'CH-1023',
  'CH-1030', 'CH-1035', 'CH-1040', 'CH-1045',
];

// What each case is meant to demonstrate, and the turn decideTurn should name for it
// -- independent of which of the three dates "now" is, since every stored time is
// minutes-before-the-visit, not a fixed calendar date (fix 2).
const EXPECTED_TURN = {
  'CH-1001': 'hospital', // the surprise case: both sides agree nothing has been sent
  'CH-1009': 'unclear',  // hospital says sent, insurer says not received
  'CH-1017': 'unclear',  // the reverse: insurer says received, hospital says not sent
  'CH-1023': 'insurer',  // ordinary, on-time: clock running, not breached
  'CH-1030': 'nobody',   // cleared: authorised and released
  'CH-1035': 'insurer',  // admission: one-hour pre-authorisation clock
  'CH-1040': 'hospital', // insurer waiting on a hospital document
  'CH-1045': 'family',   // insurer waiting on a family document
};
const EXPECTED_DISAGREEMENT = {
  'CH-1009': true,
  'CH-1017': true,
};

// Noon UTC on each date, so none of the three lands near a day boundary and muddies
// what's being tested here (midnight-crossing has its own test in referee.test.mjs).
const DATES = {
  '2026-12-25': Date.UTC(2026, 11, 25, 12, 0, 0),
  '2027-01-12': Date.UTC(2027, 0, 12, 12, 0, 0),
  '2027-01-19': Date.UTC(2027, 0, 19, 12, 0, 0),
};

/**
 * Run one claim through the real pipeline: both desks' real functions, then
 * normaliseReply, then decideTurn -- for one fixed instant.
 *
 * :param claimNo: The claim number to ask both desks about.
 * :param now: Epoch milliseconds to treat as "the visit" -- passed to both desks'
 *   read functions (so their minutes-ago data resolves to the same instant) and to
 *   decideTurn (so the clock comparison uses that same instant).
 * :return: decideTurn's result.
 */
async function runCase(claimNo, now) {
  const hospitalWire = await readStatus(claimNo, { now });
  const insurerWire = await read_status(claimNo, { now });
  const hospital = normaliseReply('hospital', claimNo, hospitalWire);
  const insurer = normaliseReply('insurer', claimNo, insurerWire);
  return decideTurn({ hospital, insurer, now, rules: RULES });
}

// ---------------------------------------------------------------------------
// The assertions fix 1 and fix 2 ask for.
// ---------------------------------------------------------------------------
for (const [label, now] of Object.entries(DATES)) {
  test(`all 8 cases through the real desk functions, now = ${label}`, async () => {
    for (const claimNo of CLAIM_NUMBERS) {
      const result = await runCase(claimNo, now);
      assert.equal(
        result.turn,
        EXPECTED_TURN[claimNo],
        `${claimNo} on ${label}: expected turn "${EXPECTED_TURN[claimNo]}", got "${result.turn}" -- because: ${result.because.join(' ')}`
      );
      if (EXPECTED_DISAGREEMENT[claimNo]) {
        assert.ok(result.disagreement.length > 0, `${claimNo} on ${label} should report a disagreement`);
      }
    }
  });
}

test('the verdict and the clock\'s breached state are identical across all three dates', async () => {
  const byDate = {};
  for (const [label, now] of Object.entries(DATES)) {
    byDate[label] = {};
    for (const claimNo of CLAIM_NUMBERS) {
      const result = await runCase(claimNo, now);
      byDate[label][claimNo] = { turn: result.turn, breached: result.clock?.breached ?? null };
    }
  }
  const labels = Object.keys(byDate);
  const [first, ...rest] = labels;
  for (const claimNo of CLAIM_NUMBERS) {
    for (const label of rest) {
      assert.deepEqual(
        byDate[label][claimNo],
        byDate[first][claimNo],
        `${claimNo} differs between ${first} and ${label}`
      );
    }
  }
});

// ---------------------------------------------------------------------------
// A readable report -- what the user actually asked to see: all 8 cases, all three
// dates, printed plainly. Run standalone with `node packages/referee/pipeline.test.mjs
// --test-reporter=tap` or similar still prints this; it is not gated behind node:test.
// ---------------------------------------------------------------------------
async function printReport() {
  const rows = [];
  for (const [label, now] of Object.entries(DATES)) {
    for (const claimNo of CLAIM_NUMBERS) {
      const r = await runCase(claimNo, now);
      const minsLeft = r.clock?.msLeft != null ? Math.round(r.clock.msLeft / 60000) : null;
      rows.push({
        date: label,
        claim: claimNo,
        turn: r.turn,
        stage: r.stage,
        clock: r.clock ? `${r.clock.name}${r.clock.breached ? ' BREACHED' : ''}${minsLeft != null ? ` (${minsLeft}m left)` : ''}` : '-',
        disagreement: r.disagreement.length ? r.disagreement.join('; ') : '-',
      });
    }
  }
  const widths = { date: 10, claim: 8, turn: 9, stage: 18, clock: 28, disagreement: 50 };
  const header = Object.keys(widths).map((k) => k.padEnd(widths[k])).join(' | ');
  console.log(header);
  console.log('-'.repeat(header.length));
  for (const row of rows) {
    console.log(Object.keys(widths).map((k) => String(row[k]).padEnd(widths[k])).join(' | '));
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await printReport();
}
