// Tests eval/run.mjs's harness itself: that arm C (the real product, no AI needed)
// scores every committed case correctly with a fixed clock, that arms A/B/D report
// not_run with a reason when no askModel is supplied (never a fabricated score), and
// that the scoring function's three buckets behave as plan Task 12 Step 4 describes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runEval } from './run.mjs';

const FIXED_NOW = Date.UTC(2027, 0, 5, 12, 0, 0);

test('arm C scores every one of the 30 committed cases correctly, with a fixed clock', async () => {
  const results = await runEval({ now: FIXED_NOW });
  assert.equal(results.cases_count, 30);
  assert.equal(results.arms.C.status, 'run');
  assert.equal(results.arms.C.cases_scored, 30);
  assert.deepEqual(results.arms.C.all, { correct: 30, blamed_wrong_side: 0, said_unclear: 0 });
});

test('arms A, B and D report not_run with a reason when no askModel is supplied -- never a fabricated score', async () => {
  const results = await runEval({ now: FIXED_NOW });
  for (const arm of ['A', 'B', 'D']) {
    assert.equal(results.arms[arm].status, 'not_run');
    assert.ok(results.arms[arm].reason);
    assert.equal(results.arms[arm].all, undefined);
  }
});

test('no blind-labelled cases yet is recorded plainly, not silently omitted', async () => {
  const results = await runEval({ now: FIXED_NOW });
  assert.equal(results.blind_labelled_count, 0);
  assert.ok(results.blind_labelling_note.toLowerCase().includes('no one'));
  assert.equal(results.arms.C.blind_labelled, null);
});

test('a stubbed askModel actually exercises arms A, B and D, and their answers are scored', async () => {
  // A stand-in model that always says "insurer's turn" regardless of what it's
  // shown -- deliberately wrong on every hospital-turn case, to prove the scoring
  // pipeline (not just the "not_run" path) actually runs end to end.
  const askModel = async () => "insurer's turn, because the insurer has the information it needs.";
  const results = await runEval({ now: FIXED_NOW, askModel });
  for (const arm of ['A', 'B', 'D']) {
    assert.equal(results.arms[arm].status, 'run');
    assert.equal(results.arms[arm].cases_scored, 30);
    // Every case this stub got right was a genuine insurer-turn case; everything
    // else is correctly counted as blamed_wrong_side (it named a specific, wrong
    // side) rather than said_unclear (it never said "unclear").
    assert.equal(results.arms[arm].all.said_unclear, 0);
    assert.ok(results.arms[arm].all.blamed_wrong_side > 0);
  }
});

test('an unparseable AI answer counts as "said_unclear" on every case EXCEPT the ones where the truth genuinely is unclear -- there, declining to pick a side is the right answer, so it counts as correct', async () => {
  const askModel = async () => "I have no idea what you're asking.";
  const results = await runEval({ now: FIXED_NOW, askModel });
  const genuinelyUnclear = results.per_case.filter((c) => c.correct.turn === 'unclear').length;
  assert.equal(results.arms.A.all.correct, genuinelyUnclear);
  assert.equal(results.arms.A.all.said_unclear, results.arms.A.cases_scored - genuinelyUnclear);
  assert.equal(results.arms.A.all.blamed_wrong_side, 0);
});
