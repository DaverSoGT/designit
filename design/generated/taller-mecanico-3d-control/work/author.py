"""One source of Spanish content for the three pairs. Run from repository root."""
from pathlib import Path
from html import escape
import json

work = Path(__file__).resolve().parent
root = work.parent
boards = root.parents[1] / 'taller-3d-control'
r2 = json.loads((root.parent / 'taller-mecanico-3d-r2/bundle.json').read_text())
request = json.loads((work / 'request.json').read_text())
assert request['issues'] == [] and request['request']['brief'] == r2['brief']
brief = request['request']['brief']

def section(id, title, kind, span=1, **attrs):
    return dict(id=id, title=title, kind=kind, span=span, alignment='start', emphasis='secondary') | attrs

def hero(title, body, label, target, span=1):
    return section('portada', title, 'narrative', span, body=body, emphasis='primary', action=dict(label=label, target=target))

def note(id, title, body, span=1):
    return section(id, title, 'narrative', span, body=body, emphasis='quiet')

def detail(id, title, rows, span=1):
    return section(id, title, 'detail', span, fields=[dict(label=k, value=v) for k,v in rows])

def collection(id, title, rows, span=1, ordered=False):
    s = section(id, title, 'collection', span, items=[dict(title=k,summary=v) for k,v in rows]);
    if ordered: s['presentation'] = dict(type='reading-list')
    return s

def proposal(id, name, rationale, tradeoff, layout, cols, ratio, density, font, palette, sections, decision):
    order = [s['id'] for s in sections]
    return dict(schemaVersion='2.0', briefId=brief['context']['id'], track='focused', id=id, name=name, rationale=rationale, tradeoff=tradeoff, sections=sections, primaryFocus='portada', order=order, composition=dict(layout=layout,columns=cols,ratio=ratio,strategy='aligned',density=density,typography=font,tokens=dict(zip(('background','text','accent'),palette.split()))), responsive=dict(breakpoint=760,narrowOrder=order), decisions=[dict(sectionId='portada',ruleId='task-priority',rationale=rationale),dict(sectionId=decision[0],ruleId='hierarchy',rationale=decision[1])])

focus = [proposal('perfil-de-pieza','Perfil de pieza','La pregunta sobre la forma abre un plano de lectura: primero su referencia, después la secuencia de medición.','Explica un proceso, no ofrece una medida de un vehículo concreto.', 'grid',3,'equal','balanced','mono','#102b35 #f1f6eb #a6e4b6',[
    hero('¿Ha cambiado la forma de la pieza?', 'Tras un golpe, el escaneo 3D permite examinar la geometría de una pieza. Para interpretar su forma hace falta una referencia.', 'Seguir la medición', 'medicion', 2),
    detail('referencia','Qué se compara',[('Perfil de la pieza','El contorno de la zona que se examina.'),('Perfil de referencia','La forma con la que tiene sentido compararlo.')]),
    collection('medicion','De la pieza a la comparación',[('Delimitar la zona','Se identifica la parte afectada y qué contorno interesa examinar.'),('Registrar la forma','El escaneo 3D recoge la geometría de esa zona, no los códigos del vehículo.'),('Comparar los perfiles','Una diferencia orienta la revisión; por sí sola no decide si hay que reparar.')],2,True),
    note('consulta','Para la consulta','Anota el vehículo, dónde recibió el golpe y qué cambio aprecias en esa zona.')],('medicion','La lista numerada conserva la secuencia incluso al pasar a una sola columna.')),
proposal('guia-de-indicios','Guía de indicios','El conductor parte de lo que nota y busca la entrada que más se parece a su situación.','Las entradas orientan una conversación, pero no identifican una avería.', 'split',2,'trailing','balanced','system','#fbf4df #262c21 #69500a',[
    hero('¿Qué notas al conducir?', 'No necesitas saber qué pieza falla. Busca la descripción que más se parece a lo que notas para preparar la consulta.', 'Buscar mi síntoma','indicios'),
    collection('indicios','Puntos de partida',[('Oigo un ruido al girar','Describe en qué giro aparece. Ese detalle puede orientar la revisión de la dirección o la suspensión.'),('Veo un aviso en el tablero','Anota el mensaje si lo recuerdas. El diagnóstico electrónico permite consultar códigos y señales del sistema.'),('Noto un cambio tras un golpe','Señala la zona afectada. Si la duda es sobre su forma, el escaneo 3D puede ayudar a examinarla.')]),
    note('consulta','Qué llevar anotado','El vehículo, lo que notas y cuándo empezó. Si no recuerdas algún detalle, déjalo abierto: un síntoma no es un diagnóstico.',2)],('indicios','Tres descripciones en primera persona permiten encontrar una entrada sin dominar vocabulario técnico.')),
proposal('hoja-de-criterio','Hoja de criterio','La decisión se lee como un expediente breve: se formula una pregunta, se elige qué comprobar y se distinguen dos posibles salidas.','La lógica de decisión ocupa más espacio que la descripción de los servicios.', 'grid',4,'equal','spacious','serif','#f9f4ea #262623 #873825',[
    hero('¿Qué justifica una reparación?', 'Ni un código ni una medida bastan para elegir un recambio. La decisión depende de lo que se pueda comprobar en el vehículo.', 'Seguir la decisión','pregunta',4),
    section('pregunta','Acotar la pregunta','narrative',body='El taller parte de lo que has notado: ¿ha cambiado cómo se comporta el vehículo, la forma de una pieza o lo que indica el tablero?'),
    detail('prueba','Elegir la comprobación',[('Comportamiento','Un ruido al girar orienta la revisión mecánica.'),('Forma','El escaneo 3D permite examinar la geometría.'),('Aviso','La lectura electrónica consulta códigos y señales.')]),
    detail('decision','Valorar lo encontrado',[('Si la revisión explica el cambio','El taller puede plantear qué reparar y por qué.'),('Si la causa sigue abierta','Se concreta qué falta por comprobar antes de proponer una reparación.')],2),
    note('consulta','Una pregunta para llevar','«¿Qué habéis comprobado y qué queda por aclarar?»',4)],('decision','La sección más ancha de la secuencia contrapone una propuesta razonada a la necesidad de seguir comprobando.'))]

files = ['01-medir.html','02-sintoma.html','03-decision.html']
styles = ['medir','sintoma','decision']
boards.mkdir(exist_ok=True)
def write_json(p,data):
    p.write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n')
write_json(root/'bundle.json',dict(schemaVersion='2.0',brief=brief,proposals=focus+r2['proposals'][3:]))
write_json(boards/'design.json',dict(title='Taller Eje y Señal',brief=brief['context']['description'],artboards=[dict(file=f,title=p['name'],tradeoff=trade,width=1280,height=900) for f,p,trade in zip(files,focus,['El dibujo ayuda a distinguir los perfiles, pero no representa una pieza medida.','Las tres entradas facilitan el barrido; hay que leer la explicación para interpretar cada una.','La hoja separa las dos salidas de la revisión; no es una orden de reparación.'])]))

# Keep the content and the DOM route identical; the three styles draw independently of the renderer.
css = (work/'boards.css').read_text()
figure = (work/'pieza.svg').read_text()
icons = ['<path d="M6 15q5-8 10 0t10 0M7 21q4-5 8 0t8 0"/>','<path d="M4 20a12 12 0 0 1 24 0v3H4zM16 19l6-7"/><circle cx="16" cy="19" r="1.7"/>','<path d="m3 21 8-10 7 3 11-6M3 25l9-7 6 2 11-7"/>']

def render_body(s, mode):
    if s['kind']=='narrative': return '<p>'+escape(s['body'])+'</p>'
    if s['kind']=='detail':
        return '<dl>'+''.join(f'<div><dt>{escape(r["label"])}</dt><dd>{escape(r["value"])}</dd></div>' for r in s['fields'])+'</dl>'
    ordered='presentation' in s
    tag='ol' if ordered else 'ul'
    out=[]
    for i,r in enumerate(s['items']):
        mark=f'<span class="num" aria-hidden="true">0{i+1}</span>' if ordered else f'<svg aria-hidden="true" viewBox="0 0 32 32">{icons[i]}</svg>'
        out.append(f'<li>{mark}<div><h3>{escape(r["title"])}</h3><p>{escape(r["summary"])}</p></div></li>')
    return f'<{tag}>'+''.join(out)+f'</{tag}>'

for mode,p,f in zip(styles,focus,files):
    s,*rest=p['sections']; a=s['action']; title=escape(s['title']); brand=escape(brief['context']['projectName']); audience=escape(brief['context']['audience'][0])
    logo='<svg aria-hidden="true" viewBox="0 0 30 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M2 18 14 6h12M8 20l8-8h9M15 21l5-5h6"/></svg>'
    mast=f'<header><div class="brand">{logo}{brand}</div><span class="audience">{audience}</span><small>Portada ilustrativa</small></header>'
    link=f'<a class="action" href="#{a["target"]}">{escape(a["label"])} <span aria-hidden="true">↓</span></a>'
    content=f'<section class="hero" id="portada"><h1>{title}</h1>{render_body(s,mode)}{link}</section>'
    for i,s in enumerate(rest):
        ident=s['id']; seq=f'<span class="seq" aria-hidden="true">0{i+1}</span>' if mode=='decision' and ident!='consulta' else ''
        drawing=figure if mode=='medir' and ident=='referencia' else ''
        content+=f'<section id="{ident}" tabindex="-1">{drawing}<div class="heading">{seq}<h2>{escape(s["title"])}</h2></div>{render_body(s,mode)}</section>'
    (boards/f).write_text(f'''<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{title} · {brand}</title><style>{css}</style></head>
<body class="{mode}">{mast}<main>{content}</main></body></html>
''')
