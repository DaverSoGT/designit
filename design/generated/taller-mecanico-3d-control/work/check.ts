import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importAdaptiveBundle } from '../../../../src/studio/adaptive-import';
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const control = importAdaptiveBundle(read('../bundle.json'));
const prior = importAdaptiveBundle(read('../../taller-mecanico-3d-r2/bundle.json'));
const request = JSON.parse(read('request.json'));
const mapping = JSON.parse(read('mapping.json'));
assert.deepEqual(mapping.pares.map((x: {id:string}) => x.id), control.proposals.slice(0,3).map(p => p.id));
assert.deepEqual([...mapping.soloCompatibilidad.focused, ...mapping.soloCompatibilidad.exploratory], prior.proposals.slice(3).map(p => p.id));
assert.deepEqual(JSON.parse(read('../bundle.json')).proposals.slice(3), JSON.parse(read('../../taller-mecanico-3d-r2/bundle.json')).proposals.slice(3));
assert.deepEqual(request.issues, []);
assert.deepEqual(control.brief, request.request.brief);
assert.deepEqual(control.brief, prior.brief);
assert.deepEqual(control.proposals.slice(3), prior.proposals.slice(3));
assert.equal(control.proposals.filter(p => p.track === 'focused').length, request.request.expected.focused);
assert.equal(control.proposals.filter(p => p.track === 'exploratory').length, request.request.expected.exploratory);
for (const p of control.proposals.slice(0,3)) {
  assert.equal(p.track, 'focused');
  assert(!prior.proposals.some(q => q.id === p.id || q.name === p.name));
  assert.deepEqual(p.order, p.responsive.narrowOrder);
}
console.log('PASS: public import, exact R2/request brief, three new focused proposals, six unchanged compatibility entries, 6+3 tracks.');
