// Validates structured.json with the project's own import path, then checks the concepts as the session would
// (in memory only: each proposal gets a placeholder free document so AdaptiveBundleSchema runs the concept rules).
// Run from the repo root: ./node_modules/.bin/tsx design/generated/fragancia-hombre/work/check.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importAdaptiveBundle, compositionProfile } from '../../../../src/studio/adaptive-import';
import { createConversationRequest } from '../../../../src/core/adaptive-workflow';

const dir = 'design/generated/fragancia-hombre';
const raw = readFileSync(`${dir}/structured.json`, 'utf8');
const bundle = importAdaptiveBundle(raw);
console.log(`structured.json: ${Buffer.byteLength(raw)} bytes, import OK`);

const request = createConversationRequest(bundle.brief.context);
assert.deepEqual(request.issues, [], 'brief has unanswered questions');
assert.equal(bundle.proposals.filter((p) => p.track === 'focused').length, 6);
assert.equal(bundle.proposals.filter((p) => p.track === 'exploratory').length, 3);
assert.equal(new Set(bundle.proposals.map(compositionProfile)).size, 9, 'composition profiles must be unique');
assert.equal(new Set(bundle.proposals.map((p) => p.id)).size, 9);
assert(bundle.proposals.every((p) => !('free' in p)), 'no free artifacts in phase 1');
console.log('brief request: no issues; 6 focused + 3 exploratory; 9/9 unique composition profiles; no free artifacts');

const concepts = JSON.parse(readFileSync(`${dir}/work/concepts.json`, 'utf8'));
const withConcepts = {
  ...JSON.parse(raw),
  proposals: JSON.parse(raw).proposals.map((p: { id: string }) => ({
    ...p,
    free: { concept: concepts[p.id], document: '<!doctype html><title>placeholder</title>', assets: [] },
  })),
};
assert.deepEqual(Object.keys(concepts).sort(), bundle.proposals.map((p) => p.id).sort());
importAdaptiveBundle(JSON.stringify(withConcepts));
console.log('concepts: all nine pass the bundle contract (names, metaphors, at least 3 differing axes per pair; in-memory placeholder documents)');

const axes = ['palette', 'typePairing', 'composition', 'imagery', 'interaction'] as const;
const ids = Object.keys(concepts);
let min = 5;
for (let i = 0; i < ids.length; i++)
  for (let j = i + 1; j < ids.length; j++)
    min = Math.min(min, axes.filter((a) => concepts[ids[i]][a] !== concepts[ids[j]][a]).length);
console.log(`minimum differing axes over 36 pairs: ${min}`);
