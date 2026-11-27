"""Check the saved HTML against the delivered bundle, without browser or network."""
from pathlib import Path
from html.parser import HTMLParser
from collections import defaultdict
import json, re

class Board(HTMLParser):
    def __init__(self):
        super().__init__(); self.sections={}; self.links=[]; self.ids=[]; self.focusable=[]; self.active=None; self.local=[]; self.skip=0; self.lang=None
    def handle_starttag(self,t,attrs):
        a=dict(attrs)
        assert t not in ['script','iframe','img','link','object','embed']
        if t=='html': self.lang=a['lang']
        if 'id' in a: self.ids.append(a['id'])
        for k in ('src','href','action'):
            if k in a:
                assert a[k].startswith('#'); self.local.append(a[k][1:])
        if t=='section':
            self.active=a['id']; self.sections[self.active]=[]
            if a.get('tabindex')=='-1': self.focusable.append(self.active)
        if t=='a': self.links.append((self.active,a['href'][1:]))
        if t=='svg' or (t=='span' and a.get('aria-hidden')=='true'): self.skip+=1
    def handle_endtag(self,t):
        if t=='section': self.active=None
        if self.skip and t in ('svg','span'): self.skip-=1
    def handle_data(self,data):
        if self.active and not self.skip and data.strip(): self.sections[self.active].append(data.strip())

work=Path(__file__).resolve().parent
b=json.loads((work.parent/'bundle.json').read_text()); board_dir=work.parents[2]/'taller-3d-control'
m=json.loads((board_dir/'design.json').read_text()); assert len(m['artboards'])==3
for p,a in zip(b['proposals'][:3],m['artboards']):
    assert a['title']==p['name'] and (a['width'],a['height'])==(1280,900)
    raw=(board_dir/a['file']).read_text(); page=Board(); page.feed(raw)
    assert not re.search(r'@import|url\(\s*[^#]|https?://',raw,re.I)
    assert page.lang=='es' and list(page.sections)==p['order']==p['responsive']['narrowOrder']
    assert len(page.ids)==len(set(page.ids)) and set(page.local)<=set(page.ids)
    links=[]
    for s in p['sections']:
        text=[s['title']]
        if s['kind']=='narrative': text.append(s['body'])
        elif s['kind']=='detail': text += [v for r in s['fields'] for v in (r['label'],r['value'])]
        elif s['kind']=='collection': text += [v for r in s['items'] for v in (r['title'],r['summary'])]
        else: raise AssertionError(s['kind'])
        if 'action' in s:
            text.append(s['action']['label']); links.append((s['id'],s['action']['target']))
            assert s['action']['target'] in page.focusable
        assert page.sections[s['id']]==text,(p['id'],s['id'])
    assert page.links==links and len(links)==1
    print(f"PASS {p['id']} ↔ {a['file']}: identical section copy/order, local action and target; standalone HTML.")
