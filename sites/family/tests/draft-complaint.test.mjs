// Plan Task 10 Step 3: a small script asserting the rendered draft contains
// rules.rules.discharge_authorization.circular.paragraph verbatim -- plus a few more
// checks in the same spirit, since the citation's text and breach_consequence are
// just as load-bearing as the paragraph number, and a premature or mistranslated
// draft is exactly the kind of thing this file exists to catch before it ships.
//
// Loads the REAL committed rules/in.json (readFileSync, no fetch shim needed --
// buildComplaint is a pure function, unlike decideTurn/renderTimeline it never
// fetches anything itself), so a future edit to the circular text or the template
// placeholders is checked against what actually ships, not a copy.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildComplaint } from '../complaint.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RULES = JSON.parse(readFileSync(path.join(HERE, '..', 'referee', 'rules', 'in.json'), 'utf8'));

const CLAIM = 'CH-TEST';
const RECEIVED_AT = Date.UTC(2027, 0, 5, 9, 0, 0);
const DEADLINE_AT = RECEIVED_AT + 3 * 60 * 60 * 1000;
const NOW_AFTER_BREACH = DEADLINE_AT + 20 * 60 * 1000; // 20 minutes past the deadline

test('Step 3: the rendered draft contains the circular paragraph verbatim', () => {
  const { ok, draft } = buildComplaint(CLAIM, RECEIVED_AT, DEADLINE_AT, 'en', RULES, { now: NOW_AFTER_BREACH });
  assert.equal(ok, true);
  assert.ok(
    draft.includes(RULES.rules.discharge_authorization.circular.paragraph),
    `draft must contain the paragraph number "${RULES.rules.discharge_authorization.circular.paragraph}" verbatim`
  );
});

test('the draft also contains the circular\'s title, chapter, exact text and breach consequence verbatim -- never re-typed', () => {
  const { draft } = buildComplaint(CLAIM, RECEIVED_AT, DEADLINE_AT, 'en', RULES, { now: NOW_AFTER_BREACH });
  const rule = RULES.rules.discharge_authorization;
  assert.ok(draft.includes(rule.circular.title));
  assert.ok(draft.includes(rule.circular.chapter));
  assert.ok(draft.includes(rule.text));
  assert.ok(draft.includes(rule.breach_consequence));
});

test('the draft fills in the claim number and both real timestamps, as ISO-8601', () => {
  const { draft } = buildComplaint(CLAIM, RECEIVED_AT, DEADLINE_AT, 'en', RULES, { now: NOW_AFTER_BREACH });
  assert.ok(draft.includes(CLAIM));
  assert.ok(draft.includes(new Date(RECEIVED_AT).toISOString()));
  assert.ok(draft.includes(new Date(DEADLINE_AT).toISOString()));
  assert.ok(!draft.includes('{'), 'no placeholder may survive unfilled');
});

test('never drafts a complaint before the three-hour window has actually passed', () => {
  const notYetBreached = DEADLINE_AT - 60_000; // one minute before the deadline
  const result = buildComplaint(CLAIM, RECEIVED_AT, DEADLINE_AT, 'en', RULES, { now: notYetBreached });
  assert.equal(result.ok, false);
  assert.ok(result.reason);
  assert.equal(result.draft, undefined, 'a refused draft must not also hand back text');
});

test('Hindi falls back to English (complaint.hi is still a PENDING placeholder) and says so in the note', () => {
  const { ok, draft, note, usedLocale } = buildComplaint(CLAIM, RECEIVED_AT, DEADLINE_AT, 'hi', RULES, { now: NOW_AFTER_BREACH });
  assert.equal(ok, true);
  assert.equal(usedLocale, 'en');
  assert.ok(!draft.includes('PENDING'), 'the PENDING placeholder text itself must never reach a rendered draft');
  assert.ok(note.toLowerCase().includes('english'));
});

test('Hinglish falls back to English the same way (there is no complaint template for it at all)', () => {
  const { ok, usedLocale } = buildComplaint(CLAIM, RECEIVED_AT, DEADLINE_AT, 'hi-Latn', RULES, { now: NOW_AFTER_BREACH });
  assert.equal(ok, true);
  assert.equal(usedLocale, 'en');
});

test('never claims anything was sent -- Chhutti has no send action', () => {
  const { note } = buildComplaint(CLAIM, RECEIVED_AT, DEADLINE_AT, 'en', RULES, { now: NOW_AFTER_BREACH });
  assert.ok(note.toLowerCase().includes('has not sent'));
});
