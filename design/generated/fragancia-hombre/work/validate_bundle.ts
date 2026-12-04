// Validates bundle.json with the project's own import path (importAdaptiveBundle) and reports sizes.
// Run from the repo root: ./node_modules/.bin/tsx design/generated/fragancia-hombre/work/validate_bundle.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importAdaptiveBundle, MAX_BUNDLE_BYTES } from '../../../../src/studio/adaptive-import';

const raw = readFileSync('design/generated/fragancia-hombre/bundle.json', 'utf8');
const bytes = Buffer.byteLength(raw);
const bundle = importAdaptiveBundle(raw);
assert(bytes <= MAX_BUNDLE_BYTES, `bundle over the import cap: ${bytes}`);
assert.equal(bundle.proposals.length, 9);
for (const p of bundle.proposals) {
  assert(p.free && p.free.concept, `${p.id}: no free.concept`);
  assert.deepEqual(p.free.assets, [], `${p.id}: assets must be empty`);
  console.log(`${p.id.padEnd(22)} ${String(Buffer.byteLength(p.free.document)).padStart(6)} bytes (${((Buffer.byteLength(p.free.document) / 65536) * 100).toFixed(1)}% of 64 KiB)  concept: ${p.free.concept.name}`);
}
console.log(`bundle.json: ${bytes} bytes (${((bytes / MAX_BUNDLE_BYTES) * 100).toFixed(1)}% of the 1 MiB import cap), importAdaptiveBundle OK, 9 free proposals with concepts and empty asset manifests`);
