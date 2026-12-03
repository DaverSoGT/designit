"""Builds design/generated/taller-albarracin-free/bundle.json.

Source of truth for copy: design/generated/taller-albarracin/bundle.json (structured proposals, unchanged).
Source of art direction: work/concepts.json. Source of each design: documents/<proposal-id>.html.
Documents may use {{placeholders}} for copy that repeats verbatim across proposals; they are filled from the
source bundle and HTML-escaped. Run from anywhere: python3 -I design/generated/taller-albarracin-free/work/build.py
"""
from pathlib import Path
import html
import os
import json
import re

work = Path(__file__).resolve().parent
root = work.parent
source = json.loads((work.parent.parent / 'taller-albarracin' / 'bundle.json').read_text())
concepts = json.loads((work / 'concepts.json').read_text())

by_id = {p['id']: p for p in source['proposals']}


def section(proposal, sid):
    return next(s for s in by_id[proposal]['sections'] if s['id'] == sid)


# ---- shared copy, read from the source bundle so it stays verbatim ----
copy = {}
for i, item in enumerate(section('cinco-pasos', 'revision')['items'], 1):
    copy[f'step{i}.t'] = item['title']
    copy[f'step{i}.s'] = item['summary']
regla = section('cinco-pasos', 'regla')
for i, (item, row) in enumerate(zip(regla['items'], regla['presentation']['rows']), 1):
    copy[f'rule{i}.t'] = item['title']
    copy[f'rule{i}.s'] = item['summary']
    copy[f'rule{i}.when'] = row['values'][0]
    copy[f'rule{i}.kind'] = row['values'][1]
fields = {f['label']: f['value'] for f in section('cinco-pasos', 'visita')['fields']}
copy['addr'] = fields['Dirección']
copy['hours'] = fields['Horario']
copy['tel'] = fields['Teléfono']
copy['mail'] = fields['Correo']
copy['aviso'] = section('cinco-pasos', 'aviso')['body']
copy['intro'] = section('hoja-4127', 'portada')['body']
copy['h1'] = section('hoja-4127', 'portada')['title']
copy['separate'] = section('dos-mesas', 'portada')['body']

pattern = re.compile(r'\{\{([a-z0-9.]+)\}\}')


def fill(name, text):
    def sub(match):
        key = match.group(1)
        if key not in copy:
            raise SystemExit(f'{name}: unknown placeholder {{{{{key}}}}}')
        return html.escape(copy[key], quote=False)

    return pattern.sub(sub, text)


brief = json.loads(json.dumps(source['brief']))
constraints = brief['context']['constraints']
old = 'Sin imágenes ni fotografías: el renderer no admite gráficos, así que el plano de la pieza se expresa con su lectura en números.'
new = ('Se admiten ilustraciones y gráficos dibujados por código (SVG, canvas) a partir de los datos del taller; '
       'no hay fotografías ni imágenes generadas por modelo, ni recursos externos. Los dibujos ilustran el método y no son mediciones reales.')
assert old in constraints, 'brief constraint to reword not found'
constraints[constraints.index(old)] = new

proposals = []
for proposal in source['proposals']:
    pid = proposal['id']
    path = work.parent / 'documents' / f'{pid}.html'
    if not path.exists() and os.environ.get('ALLOW_MISSING'):
        document = '<!doctype html><title>pending</title>'
    else:
        document = fill(pid, path.read_text())
    assert len(document.encode()) <= 64 * 1024, f'{pid}: document over 64 KiB'
    out = json.loads(json.dumps(proposal))
    out['free'] = {'concept': concepts[pid], 'document': document, 'assets': []}
    proposals.append(out)

bundle = {'schemaVersion': source['schemaVersion'], 'brief': brief, 'proposals': proposals}
target = root / 'bundle.json'
tmp = root / '.bundle.json.tmp'
tmp.write_text(json.dumps(bundle, ensure_ascii=False, indent=1) + '\n')
tmp.replace(target)
print('wrote', target, target.stat().st_size, 'bytes;', {p['id']: len(p['free']['document'].encode()) for p in proposals})
