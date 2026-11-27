import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importAdaptiveBundle, compositionProfile } from '../../../../src/studio/adaptive-import';
const read = (path: string) => readFileSync(`design/generated/${path}`, 'utf8');
const old = importAdaptiveBundle(read('taller-mecanico-3d/bundle.json'));
const raw = read('taller-mecanico-3d-r2/bundle.json');
const fresh = importAdaptiveBundle(raw);
const request = JSON.parse(read('taller-mecanico-3d-r2/work/request.json'));
assert.deepEqual(request.issues, []);
assert.deepEqual(fresh.brief, old.brief);
assert.deepEqual(fresh.brief, request.request.brief);
assert.equal(fresh.proposals.filter(p => p.track === 'focused').length, request.request.expected.focused);
assert.equal(fresh.proposals.filter(p => p.track === 'exploratory').length, request.request.expected.exploratory);
const all = [...old.proposals, ...fresh.proposals];
assert.equal(new Set(all.map(compositionProfile)).size, 18);
assert.equal(new Set(all.map(p => p.name)).size, 18);
assert.equal(new Set(all.map(p => p.id)).size, 18);
const oldTitles = new Set(old.proposals.flatMap(p => p.sections.map(s => s.title)));
const desktop = new Set<string>();
const mobile = new Set<string>();
for (const p of fresh.proposals) {
  assert(p.sections.every(s => !oldTitles.has(s.title) && s.kind !== 'metrics'));
  const modes = (order: string[], grid: boolean) => order.slice(0, 2).map(id => {
    const s = p.sections.find(s => s.id === id)!;
    const kind = s.kind === 'collection' ? s.presentation?.type ?? (s.items.some(i => i.detailTarget) ? 'index' : 'list') : s.kind;
    return `${kind}${grid ? `:${s.span}/${p.composition.columns}` : ''}`;
  }).join(' + ');
  const wide = modes(p.order, true), narrow = modes(p.responsive.narrowOrder, false);
  desktop.add(wide); mobile.add(narrow);
  console.log(`${p.name} | ${wide} | ${narrow}`);
}
assert.equal(desktop.size, 9); assert.equal(mobile.size, 9);
console.log(`PASS · ${Buffer.byteLength(raw)} bytes · public import · same brief as R1/request · 6+3 · 18/18 cross-round profiles/IDs/names · no R1 section titles or metrics · 9/9 opening mode pairs at each width`);
