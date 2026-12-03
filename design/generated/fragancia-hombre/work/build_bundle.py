"""T2 builder: nine free documents -> design/generated/fragancia-hombre/bundle.json.

Source of copy: structured.json (T1, unchanged). Source of art direction: work/concepts.json.
Source of each design: documents/<proposal-id>.html, a template whose {{functions}} are filled with the
proposal's own structured content (escaped), so every string stays verbatim and nothing is retyped.
Run from anywhere:  python3 -I design/generated/fragancia-hombre/work/build_bundle.py
Optional env: DOCS_OUT=<dir> also writes each composed document there (for local rendering, outside the repo).

Template functions (arguments after the name, key=value, quoted if they contain spaces):
  {{t sid}} title   {{b sid}} body   {{lbl sid}} action label   {{tgt sid}} action target
  {{items sid mode=li|card|det|tb cls= th= tag=}}  items (+ comparison rows merged) of a collection
  {{fields sid cls=}}  label/value pairs   {{metrics sid cls=}}  value/label pairs   {{form sid cls=}}  the booking form
  {{act sid cls=}}  the section action as a button that jumps to its target   {{@css}} {{@js}} shared snippets
"""
from pathlib import Path
import html
import json
import os
import re
import shlex
import sys

work = Path(__file__).resolve().parent
root = work.parent
source = json.loads((root / 'structured.json').read_text())
concepts = json.loads((work / 'concepts.json').read_text())
by_id = {p['id']: p for p in source['proposals']}
CAP = 64 * 1024

esc = lambda s: html.escape(s, quote=False)
qa = lambda s: html.escape(s, quote=True)

COMMON_CSS = (
    '*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}body{margin:0}'
    'img,svg,canvas{max-width:100%}button,input,select,textarea{font:inherit}button{cursor:pointer}'
    '.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}'
    '.tw{overflow-x:auto}table{border-collapse:collapse;width:100%}'
    '@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}}'
)
COMMON_JS = (
    'const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];'
    'const RM=matchMedia("(prefers-reduced-motion:reduce)");'
    'const smooth=()=>RM.matches?"auto":"smooth";'
    'const jump=el=>{el.scrollIntoView({behavior:smooth(),block:"start"});};'
    'const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));'
    'function practice(f,out){f.addEventListener("submit",e=>{e.preventDefault();'
    'out.textContent="Solicitud de práctica: no se envió ni se guardó nada, porque todo es ficticio.";});}'
)


def hours(text):
    """'10 min–2 h' -> (0.1667, 2.0); '5 h–1 día' -> (5, 24). None when not a duration."""
    parts = text.replace('-', '–').split('–')
    if len(parts) != 2:
        return None
    units = [re.search(r'(min|h|día)', p) for p in parts]
    unit = next((u.group(1) for u in reversed(units) if u), None)
    out = []
    for p in parts:
        m = re.match(r'\s*([\d.,]+)\s*(min|h|día)?', p)
        if not m:
            return None
        n = float(m.group(1).replace(',', '.'))
        u = m.group(2) or unit
        out.append(n / 60 if u == 'min' else n * 24 if u == 'día' else n)
    return out


class Ctx:
    def __init__(self, pid):
        self.p = by_id[pid]
        self.sec = {s['id']: s for s in self.p['sections']}

    # -- small pieces
    def kv(self, cols, vals, cls='kv'):
        return f'<dl class="{cls}">' + ''.join(f'<div><dt>{esc(c)}</dt><dd>{esc(v)}</dd></div>' for c, v in zip(cols, vals)) + '</dl>'

    def data(self, cols, vals):
        out = ''
        if vals and 'Se siente' in cols:
            h = hours(vals[cols.index('Se siente')])
            if h:
                out += f' data-a="{h[0]:.3f}" data-b="{h[1]:.3f}"'
        if vals and 'Etapa' in cols:
            out += f' data-s="{qa(vals[cols.index("Etapa")])}"'
        return out

    # -- template functions
    def t(self, sid, **k):
        return esc(self.sec[sid]['title'])

    def b(self, sid, **k):
        return esc(self.sec[sid]['body'])

    def lbl(self, sid, **k):
        return esc(self.sec[sid]['action']['label'])

    def tgt(self, sid, **k):
        return qa(self.sec[sid]['action']['target'])

    def act(self, sid, cls='go', **k):
        a = self.sec[sid]['action']
        return f'<button type="button" class="{cls}" data-go="{qa(a["target"])}">{esc(a["label"])}</button>'

    def items(self, sid, mode='li', cls='', th='Ítem', tag='h3', last='Detalle', only='', has='', dl='', **k):
        s = self.sec[sid]
        pres = s.get('presentation') or {}
        cols = pres.get('columns') or []
        rows = pres.get('rows') or []
        its = s['items']
        if rows:
            assert [r['title'] for r in rows] == [i['title'] for i in its], f'{sid}: rows do not match items'
        out = []
        if only or has:
            keep = []
            for i, it in enumerate(its):
                vals = rows[i]['values'] if rows else []
                hit = (only and any(o in [it['title']] + vals for o in only.split('|'))) or (has and any(h.lower() in it['title'].lower() for h in has.split('|')))
                if hit:
                    keep.append(i)
            its = [its[i] for i in keep]
            rows = [rows[i] for i in keep] if rows else rows
        if mode == 'tb':
            head = ''.join(f'<th scope="col">{esc(c)}</th>' for c in cols)
            for i, it in enumerate(its):
                vals = rows[i]['values'] if rows else []
                lab = (lambda c: f' data-l="{qa(c)}"') if dl else (lambda c: '')
                out.append(f'<tr{self.data(cols, vals)}><th scope="row">{esc(it["title"])}</th>' + ''.join(f'<td{lab(c)}>{esc(v)}</td>' for c, v in zip(cols, vals)) + f'<td{lab(last)}>{esc(it["summary"])}</td></tr>')
            return (f'<div class="tw {cls}" tabindex="0" role="region" aria-label="{qa(s["title"])}"><table><thead><tr><th scope="col">{esc(th)}</th>{head}<th scope="col">{esc(last)}</th></tr></thead><tbody>'
                    + ''.join(out) + '</tbody></table></div>')
        for i, it in enumerate(its):
            vals = rows[i]['values'] if rows else []
            d = self.data(cols, vals)
            kv = self.kv(cols, vals) if vals else ''
            t, sm = esc(it['title']), esc(it['summary'])
            if mode == 'det':
                out.append(f'<details{d}><summary>{t}</summary>{kv}<p>{sm}</p></details>')
            elif mode == 'card':
                out.append(f'<article{d}><{tag}>{t}</{tag}>{kv}<p>{sm}</p></article>')
            else:
                out.append(f'<li{d}><{tag}>{t}</{tag}>{kv}<p>{sm}</p></li>')
        if mode == 'li':
            return f'<ul class="{cls}">' + ''.join(out) + '</ul>'
        return f'<div class="{cls}">' + ''.join(out) + '</div>'

    def fields(self, sid, cls='kv', **k):
        return f'<dl class="{cls}">' + ''.join(f'<div><dt>{esc(f["label"])}</dt><dd>{esc(f["value"])}</dd></div>' for f in self.sec[sid]['fields']) + '</dl>'

    def metrics(self, sid, cls='m', **k):
        return f'<ul class="{cls}">' + ''.join(f'<li><b>{esc(m["value"])}</b><span>{esc(m["label"])}</span></li>' for m in self.sec[sid]['items']) + '</ul>'

    def form(self, sid, cls='form', submit='Enviar solicitud', **k):
        out = []
        for f in self.sec[sid]['fields']:
            fid = 'f-' + f['id']
            req = ' required' if f['required'] else ''
            mark = '<span class="req"> (obligatorio)</span>' if f['required'] else ''
            if f['type'] == 'multiline':
                ctl = f'<textarea id="{fid}" name="{fid}" rows="3"{req}></textarea>'
            else:
                typ = 'number' if f['type'] == 'number' else 'text'
                ctl = f'<input id="{fid}" name="{fid}" type="{typ}"{" min=1" if typ == "number" else ""}{req}>'
            out.append(f'<p><label for="{fid}">{esc(f["label"])}{mark}</label>{ctl}</p>')
        return f'<form class="{cls}" aria-label="{qa(self.sec[sid]["title"])}">' + ''.join(out) + f'<button type="submit">{esc(submit)}</button><p class="status" role="status"></p></form>'


def strings(p):
    """Every string of the structured content that a reader must be able to reach."""
    out = []
    for s in p['sections']:
        out.append(s['title'])
        if 'body' in s:
            out.append(s['body'])
        for i in s.get('items', []):
            out += [v for v in (i.get('title'), i.get('summary'), i.get('label'), i.get('value')) if v]
        for f in s.get('fields', []):
            out += [v for v in (f.get('label'), f.get('value')) if v]
        for r in (s.get('presentation') or {}).get('rows', []):
            out += r['values']
        for c in (s.get('presentation') or {}).get('columns', []):
            out.append(c)
        if 'action' in s:
            out.append(s['action']['label'])
    return out


FN = re.compile(r'\{\{([@a-z]+)([^}]*)\}\}')


def render(pid, template):
    ctx = Ctx(pid)

    def sub(m):
        name, rest = m.group(1), m.group(2).strip()
        if name == '@css':
            return COMMON_CSS
        if name == '@js':
            return COMMON_JS
        args = shlex.split(rest)
        sid, kw = args[0], dict(a.split('=', 1) for a in args[1:])
        return getattr(ctx, name)(sid, **kw)

    doc = FN.sub(sub, template)
    return doc


def lint(pid, doc):
    errs = []
    if not doc.lstrip('﻿ \t\n\r\f').lower().startswith('<!doctype html>'):
        errs.append('no doctype')
    ids = set(re.findall(r'\bid="([^"]+)"', doc))
    for t in re.findall(r'data-go="([^"]+)"', doc):
        if t not in ids:
            errs.append(f'data-go target missing: {t}')
    doc = doc.replace('http://www.w3.org/2000/svg', '')
    for bad in ('http://', 'https://', '<link', '@import', 'url(http', 'fetch(', 'XMLHttpRequest', 'WebSocket', 'src="http', 'asset:', '<img', '<video', '<audio'):
        if bad in doc:
            errs.append(f'forbidden token: {bad}')
    if len(re.findall(r'<main\b', doc)) != 1 or 'aria-label=' not in re.search(r'<main\b[^>]*>', doc).group(0):
        errs.append('need exactly one <main aria-label>')
    if '<h1' not in doc:
        errs.append('no h1')
    dup = {i for i in re.findall(r'\bid="([^"]+)"', doc) if re.findall(r'\bid="([^"]+)"', doc).count(i) > 1}
    if dup:
        errs.append(f'duplicate ids: {sorted(dup)}')
    return errs


def main():
    proposals, report, failed = [], {}, False
    only = set(sys.argv[1:])
    for proposal in source['proposals']:
        pid = proposal['id']
        path = root / 'documents' / f'{pid}.html'
        if path.exists() and (not only or pid in only or True):
            document = render(pid, path.read_text())
        else:
            document = '<!doctype html><title>pending</title><main aria-label="pendiente"><h1>pendiente</h1></main>'
        size = len(document.encode())
        missing = sorted({s for s in strings(proposal) if esc(s) not in document})
        errs = lint(pid, document) if path.exists() else ['missing document']
        report[pid] = (size, len(missing), errs)
        if size > CAP:
            errs.append(f'over 64 KiB: {size}')
        if errs:
            failed = True
        if missing:
            print(f'  {pid}: {len(missing)} strings not in the document, e.g. {missing[:3]}')
        out = json.loads(json.dumps(proposal))
        out['free'] = {'concept': concepts[pid], 'document': document, 'assets': []}
        proposals.append(out)
        if os.environ.get('DOCS_OUT'):
            d = Path(os.environ['DOCS_OUT'])
            d.mkdir(parents=True, exist_ok=True)
            (d / f'{pid}.html').write_text(document)
    for pid, (size, nmiss, errs) in report.items():
        print(f'{pid:24} {size:6} bytes ({size / CAP:5.1%} of 64 KiB)  missing strings: {nmiss}  {errs or ""}')
    bundle = {'schemaVersion': source['schemaVersion'], 'brief': source['brief'], 'proposals': proposals}
    text = json.dumps(bundle, ensure_ascii=False, separators=(',', ':'))
    assert len(text.encode()) < 1024 * 1024, 'bundle over 1 MiB'
    target = root / 'bundle.json'
    tmp = root / '.bundle.json.tmp'
    tmp.write_text(text + '\n')
    tmp.replace(target)
    print('wrote', target, len(text.encode()) + 1, 'bytes')
    if failed:
        raise SystemExit('lint/size errors above')


main()
