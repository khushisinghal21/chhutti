// Proves the kit actually works, not just that it produces syntactically valid JS:
// generates a desk from each of the two REAL example configs and confirms the
// generated bridge-actions.js registers a read_status action whose effect,
// availability, callerOrigins, inputSchema and outputSchema are structurally
// identical to this project's own real, already-working sites/hospital and
// sites/insurer bridge-actions.js files -- not merely "looks plausible."
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateDesk } from './generate-desk.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);

/**
 * Strip "description" keys recursively before comparing two schemas. Descriptions are
 * documentation, not validation -- the real hand-written files and the kit's own
 * example desk.json configs reasonably word them differently (the example configs
 * are, if anything, more thoroughly documented), and that difference is not what
 * these tests are checking. What has to match exactly is everything that actually
 * constrains a reply: types, required lists, enums, lengths, callerOrigins.
 */
function withoutDescriptions(value) {
  if (Array.isArray(value)) return value.map(withoutDescriptions);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, v] of Object.entries(value)) {
      if (key === 'description') continue;
      out[key] = withoutDescriptions(v);
    }
    return out;
  }
  return value;
}

/**
 * Register the actions a bridge-actions.js module exposes and capture its own
 * read_status definition, using the real registry contract (register(definition)) --
 * not reaching into private class internals.
 */
async function loadReadStatusAction(moduleUrl) {
  const mod = await import(moduleUrl);
  let captured = null;
  const stubRegistry = { register: (definition) => { if (definition.name === 'read_status') captured = definition; } };
  mod.registerActions(stubRegistry);
  if (!captured) throw new Error(`${moduleUrl} never registered a read_status action.`);
  return captured;
}

async function generateAndLoad(deskJsonRelPath) {
  const deskJsonPath = path.join(HERE, deskJsonRelPath);
  const desk = JSON.parse(readFileSync(deskJsonPath, 'utf8'));
  const files = generateDesk(desk, deskJsonPath);
  const outDir = mkdtempSync(path.join(tmpdir(), 'desk-kit-test-'));
  for (const [relPath, content] of Object.entries(files)) {
    const fullPath = path.join(outDir, relPath);
    mkdirSync(path.dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, content);
  }
  try {
    return await loadReadStatusAction(`file://${path.join(outDir, 'bridge', 'bridge-actions.js')}`);
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}

test('the generated hospital desk\'s read_status action structurally matches the real sites/hospital one', async () => {
  const generated = await generateAndLoad('examples/hospital.desk.json');
  const real = await loadReadStatusAction(`file://${path.join(ROOT, 'sites', 'hospital', 'bridge', 'bridge-actions.js')}`);
  assert.equal(generated.effect, real.effect);
  assert.equal(generated.availability, real.availability);
  assert.deepEqual(generated.callerOrigins, real.callerOrigins);
  assert.deepEqual(withoutDescriptions(generated.inputSchema), withoutDescriptions(real.inputSchema));
  assert.deepEqual(withoutDescriptions(generated.outputSchema), withoutDescriptions(real.outputSchema));
});

test('the generated insurer desk\'s read_status action structurally matches the real sites/insurer one', async () => {
  const generated = await generateAndLoad('examples/insurer.desk.json');
  const real = await loadReadStatusAction(`file://${path.join(ROOT, 'sites', 'insurer', 'bridge', 'bridge-actions.js')}`);
  assert.equal(generated.effect, real.effect);
  assert.equal(generated.availability, real.availability);
  assert.deepEqual(generated.callerOrigins, real.callerOrigins);
  assert.deepEqual(withoutDescriptions(generated.inputSchema), withoutDescriptions(real.inputSchema));
  assert.deepEqual(withoutDescriptions(generated.outputSchema), withoutDescriptions(real.outputSchema));
});

test('rejects a desk.json with "*" in callerOrigins rather than generating one', () => {
  const bad = { deskName: 'x', displayName: 'X', dataFile: 'x.json', callerOrigins: ['*'], fields: [{ name: 'waiting_for', kind: 'enum', enumValues: ['none'] }] };
  assert.throws(() => generateDesk(bad, '<inline>'), /callerOrigins.*never be "\*"/);
});

test('the generated data skeleton is valid JSON with every configured field present', async () => {
  const deskJsonPath = path.join(HERE, 'examples/hospital.desk.json');
  const desk = JSON.parse(readFileSync(deskJsonPath, 'utf8'));
  const files = generateDesk(desk, deskJsonPath);
  const skeleton = JSON.parse(files['data/hospital-cases.json']);
  const [claimNo, entry] = Object.entries(skeleton)[0];
  assert.ok(claimNo.startsWith('HOSPITAL-'));
  assert.equal(entry.claim_no, claimNo);
  for (const field of desk.fields) {
    const key = field.kind === 'time' ? `${field.name}_minutes_ago` : field.name;
    assert.ok(Object.hasOwn(entry, key), `missing "${key}" in the generated skeleton`);
  }
});
