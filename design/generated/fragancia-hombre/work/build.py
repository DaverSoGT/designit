"""Builds design/generated/fragancia-hombre/structured.json (nine structured proposals, no free artifacts yet) and brief.md.

Source of copy: work/content.py (invented brief, everything fictional). Source of art direction: work/concepts.json
(only checked here, not embedded: free artifacts come in T2). Run: python3 -I design/generated/fragancia-hombre/work/build.py
Validation with the project's own import path: ./node_modules/.bin/tsx design/generated/fragancia-hombre/work/check.ts
"""
from pathlib import Path
import json
import sys

work = Path(__file__).resolve().parent
sys.path.insert(0, str(work))
import content as K  # noqa: E402

root = work.parent
MAX = 500


# ------------------------------------------------------------------ helpers
def lum(hex_):
    def chan(v):
        v /= 255
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
    r, g, b = (int(hex_[i:i + 2], 16) for i in (1, 3, 5))
    return 0.2126 * chan(r) + 0.7152 * chan(g) + 0.0722 * chan(b)


def contrast(a, b):
    la, lb = sorted((lum(a), lum(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


def N(id, title, body, span, emph, align='start', action=None):
    s = {'id': id, 'title': title, 'kind': 'narrative', 'span': span, 'alignment': align, 'emphasis': emph, 'body': body}
    if action:
        s['action'] = {'label': action[0], 'target': action[1]}
    return s


def C(id, title, items, span, emph, align='start', pres=None, action=None):
    s = {'id': id, 'title': title, 'kind': 'collection', 'span': span, 'alignment': align, 'emphasis': emph, 'items': items}
    if pres == 'list':
        s['presentation'] = {'type': 'reading-list'}
    elif pres:
        s['presentation'] = pres
    if action:
        s['action'] = {'label': action[0], 'target': action[1]}
    return s


def table(rows, all_cols, cols=None):
    """rows: (title, summary, values). Returns (items, presentation) with the selected columns."""
    cols = cols or all_cols
    pick = [all_cols.index(c) for c in cols]
    items = [K.item(t, s) for t, s, _ in rows]
    presentation = {'type': 'comparison', 'columns': list(cols),
                    'rows': [{'title': t, 'values': [v[i] for i in pick]} for t, _, v in rows]}
    return items, presentation


def T(id, title, rows, all_cols, span, emph, cols=None, align='start', action=None):
    items, pres = table(rows, all_cols, cols)
    return C(id, title, items, span, emph, align, pres, action)


def D(id, title, fields, span, emph, align='start', action=None):
    s = {'id': id, 'title': title, 'kind': 'detail', 'span': span, 'alignment': align, 'emphasis': emph,
         'fields': [{'label': a, 'value': b} for a, b in fields]}
    if action:
        s['action'] = {'label': action[0], 'target': action[1]}
    return s


def M(id, title, labels, span, emph, align='start'):
    items = []
    for label in labels:
        idx = K.IDX[label]
        items.append({'label': label, 'value': K.PROVIDED[idx][0], 'contentIndex': idx})
    return {'id': id, 'title': title, 'kind': 'metrics', 'span': span, 'alignment': align, 'emphasis': emph, 'items': items}


def F(id, title, span, emph, align='start'):
    return {'id': id, 'title': title, 'kind': 'form', 'span': span, 'alignment': align, 'emphasis': emph,
            'fields': [{'id': a, 'label': b, 'type': c, 'required': d} for a, b, c, d in K.RESERVA_FIELDS]}


def aviso(span, emph='quiet', align='start'):
    return N('aviso', 'Aviso', K.AVISO, span, emph, align)


def portada(title_body, span, emph='primary', align='start', action=None):
    return N('portada', K.PORTADA_H1, title_body, span, emph, align, action)


def dec(section, rule, text):
    return {'sectionId': section, 'ruleId': rule, 'rationale': text}


def boutique_fields(prefix=True):
    out = []
    for b in K.BOUTIQUES:
        short = b['name'].split(' · ')[0]
        out += [(f'{short} · {k}', v) for k, v in b['campos']]
    return out


def visita_fields():
    return boutique_fields() + list(K.CONTACTO[3:])  # 12 boutique fields + correo, reservas, prensa, mensaje


def boutiques_items():
    return [K.item(b['name'], b['resumen']) for b in K.BOUTIQUES]


# ------------------------------------------------------------------ shared pieces
PIR = K.PIRAMIDE
PIR_ROWS = [(t, s, v) for t, s, v in PIR]
FMT_ROWS = K.FORMATOS
SRV_ROWS = K.SERVICIOS
ORI_ROWS = K.ORIGEN
FRASCO_FIELDS = K.FRASCO
EVENTO = K.EVENTO

proposals = []


def add(id, track, name, rationale, tradeoff, sections, order, narrow, focus, comp, breakpoint, decisions):
    ids = [s['id'] for s in sections]
    assert sorted(ids) == sorted(order) == sorted(narrow), (id, sorted(set(ids) ^ set(order)), sorted(set(ids) ^ set(narrow)))
    assert len(ids) <= 12, (id, len(ids))
    proposals.append({
        'schemaVersion': '2.0', 'id': id, 'briefId': K.PROJECT_ID, 'track': track, 'name': name,
        'rationale': rationale, 'tradeoff': tradeoff, 'sections': sections, 'order': order, 'primaryFocus': focus,
        'composition': comp, 'responsive': {'breakpoint': breakpoint, 'narrowOrder': narrow}, 'decisions': decisions,
    })


def comp(layout, cols, ratio, strategy, density, typo, bg, text, accent):
    assert contrast(text, bg) >= 4.5, (layout, 'text', bg, text, contrast(text, bg))
    assert contrast(accent, bg) >= 4.5, (layout, 'accent', bg, accent, contrast(accent, bg))
    return {'layout': layout, 'columns': cols, 'ratio': ratio, 'strategy': strategy, 'density': density,
            'typography': typo, 'tokens': {'background': bg, 'text': text, 'accent': accent}}


# ================================================================== 1 · De noche, en orden (stack)
s = [
    portada(K.PORTADA, 1, 'primary', 'start', ('Ver las trece notas', 'piramide')),
    M('cifras', 'La casa en cifras', ['Año en que Anselmo Ferrer abre la barbería de Barracas', 'Pruebas hasta la fórmula final', 'Notas en la pirámide', 'Duración estimada sobre la piel seca', 'Eau de Parfum de 50 ml', 'Boutiques', 'Lugares en la noche de lanzamiento'], 1, 'secondary'),
    C('momentos', 'A qué huele, hora por hora', K.MOMENTOS, 1, 'secondary', 'start', 'list'),
    T('piramide', 'Las trece notas, de arriba a abajo', PIR_ROWS, K.PIRAMIDE_COLS, 1, 'primary'),
    C('hechura', 'De dónde viene y cómo se hizo', [K.item(t, s_) for t, s_, _ in ORI_ROWS] + K.ELABORACION, 1, 'secondary', 'start', 'list'),
    D('frasco', 'El frasco, de cerca', FRASCO_FIELDS, 1, 'secondary'),
    T('formatos', 'Formatos y precios', FMT_ROWS, K.FORMATOS_COLS, 1, 'primary', ['Contenido', 'Precio', 'Qué incluye']),
    C('programa', 'La Noche de Madrugada, hora por hora', K.PROGRAMA, 1, 'secondary', 'start', 'list', ('Reservar un lugar', 'visita')),
    C('voces', 'Voces (inventadas) y prensa (inventada)', K.VOCES + K.PRENSA, 1, 'quiet', 'start', 'list'),
    C('preguntas', 'Preguntas frecuentes y cuidado', K.FAQ + K.CUIDADO, 1, 'secondary', 'start', 'list'),
    D('visita', 'Boutiques y contacto', visita_fields(), 1, 'secondary'),
    aviso(1),
]
add('de-noche-en-orden', 'focused', 'De noche, en orden',
    'Cuenta Madrugada como una noche que se recorre de principio a fin: primero a qué huele, después de qué está hecho, cómo se hizo, cuánto cuesta y adónde ir. Una sola columna, un tema por pantalla y siempre un salto a la siguiente sección.',
    'Se lee en orden y es largo: quien viene a comprar tiene que pasar la pirámide y el origen antes de ver los precios, y la historia de la casa queda reducida a una línea de la portada.',
    s, [x['id'] for x in s],
    ['portada', 'momentos', 'piramide', 'formatos', 'visita', 'programa', 'cifras', 'hechura', 'frasco', 'preguntas', 'voces', 'aviso'],
    'portada', comp('stack', 1, 'equal', 'aligned', 'spacious', 'system', '#0E1A24', '#E8EEF4', '#FFB347'), 640,
    [dec('portada', 'task-priority', 'El titular, la frase de la casa y la acción hacia las notas abren la página.'),
     dec('piramide', 'hierarchy', 'La pirámide es el centro del recorrido; los momentos de la noche la preparan y el origen la explica.'),
     dec('formatos', 'adaptive-order', 'En pantalla angosta los formatos y la visita suben antes del origen y el frasco: lo que se necesita para decidir va primero.'),
     dec('voces', 'truthful-content', 'Cada opinión y cada cita de prensa dice «ficticia» en su propio título; no se presentan como prueba.')])

# ================================================================== 2 · La pirámide primero (split leading)
s = [
    portada(K.PORTADA, 1, 'primary', 'start', ('Ir a la pirámide', 'piramide')),
    N('concepto', 'La hora que sigue', K.CONCEPTO, 1, 'secondary'),
    C('momentos', 'Cómo cambia sobre la piel', K.MOMENTOS, 1, 'secondary', 'start', 'list'),
    T('piramide', 'Trece notas: etapa, familia, origen y duración', PIR_ROWS, K.PIRAMIDE_COLS, 2, 'primary'),
    T('origen', 'De dónde viene cada ingrediente', ORI_ROWS, K.ORIGEN_COLS, 2, 'secondary', None),
    D('frasco', 'El frasco', FRASCO_FIELDS, 1, 'secondary'),
    T('formatos', 'Formatos y precios', FMT_ROWS, K.FORMATOS_COLS, 1, 'primary', ['Contenido', 'Precio', 'Qué incluye']),
    T('servicios', 'Servicios de la casa', SRV_ROWS, K.SERVICIOS_COLS, 2, 'secondary'),
    C('programa', 'La Noche de Madrugada', K.PROGRAMA, 1, 'secondary', 'start', 'list'),
    C('preguntas', 'Preguntas frecuentes', K.FAQ, 1, 'secondary', 'start', 'list'),
    D('visita', 'Boutiques y contacto', visita_fields(), 2, 'secondary'),
    aviso(2),
]
add('piramide-primero', 'focused', 'La pirámide primero',
    'Para quien ya sabe de perfumes: la tabla de las trece notas, con su origen y su duración, ocupa la columna ancha y todo lo demás la rodea. El concepto y los momentos del día quedan a un lado como traducción para quien no conoce el vocabulario.',
    'Hace de la tabla una puerta de entrada y puede intimidar a quien no sabe qué es una nota de salida; la historia, la gente y las voces quedan afuera de esta propuesta.',
    s, [x['id'] for x in s],
    ['portada', 'concepto', 'momentos', 'piramide', 'origen', 'formatos', 'servicios', 'frasco', 'programa', 'preguntas', 'visita', 'aviso'],
    'piramide', comp('split', 2, 'leading', 'aligned', 'balanced', 'serif', '#062B2B', '#F2E8D5', '#FF6F59'), 780,
    [dec('piramide', 'hierarchy', 'La tabla de notas ocupa la columna ancha y los dos anchos de la rejilla: es el contenido que más pesa.'),
     dec('concepto', 'task-priority', 'El concepto y los momentos traducen la tabla a palabras corrientes antes de llegar a los precios.'),
     dec('piramide', 'accessible-interaction', 'La tabla tiene encabezados de fila y de columna y se desplaza horizontalmente en pantalla angosta.'),
     dec('aviso', 'truthful-content', 'Un único aviso marca que la casa, los orígenes y las cifras son ficticios.')])

# ================================================================== 3 · Elegí y reservá (split trailing)
s = [
    portada(K.PORTADA, 1, 'primary', 'start', ('Elegir un formato', 'formatos')),
    T('formatos', 'Formatos y precios', FMT_ROWS, K.FORMATOS_COLS, 1, 'primary'),
    F('reserva', 'Reservá una consulta olfativa o un lugar en la noche', 1, 'primary'),
    M('cifras', 'Lo que tenés que saber', ['Eau de Parfum de 50 ml', 'Duración estimada sobre la piel seca', 'Menos vidrio al recargar', 'Consulta olfativa', 'Caracteres de grabado', 'Boutiques'], 1, 'secondary'),
    T('servicios', 'Servicios: consulta, grabado, recarga, afeitado y más', SRV_ROWS, K.SERVICIOS_COLS, 2, 'secondary'),
    T('piramide', 'Qué hay adentro: las trece notas', PIR_ROWS, K.PIRAMIDE_COLS, 2, 'secondary', ['Etapa', 'Familia', 'Se siente']),
    D('frasco', 'El frasco', FRASCO_FIELDS, 1, 'secondary'),
    C('programa', 'La Noche de Madrugada: edición Extrait y programa', K.PROGRAMA, 1, 'secondary', 'start', 'list'),
    C('preguntas', 'Preguntas frecuentes', K.FAQ, 1, 'secondary', 'start', 'list'),
    C('voces', 'Voces (inventadas)', K.VOCES, 1, 'quiet', 'start', 'list'),
    D('visita', 'Boutiques y contacto', visita_fields(), 2, 'secondary'),
    aviso(2),
]
add('elegi-y-reserva', 'focused', 'Elegí y reservá',
    'Para quien ya decidió: la portada y los formatos con precio van lado a lado y el formulario de reserva está en la primera pantalla. La pirámide, el frasco y las preguntas quedan debajo como respaldo.',
    'La decisión llega antes que la historia: convence a quien está listo para comprar, pero no le cuenta a quien recién llega por qué importa la casa ni de dónde viene cada ingrediente.',
    s, [x['id'] for x in s],
    ['portada', 'formatos', 'reserva', 'servicios', 'visita', 'cifras', 'programa', 'piramide', 'frasco', 'preguntas', 'voces', 'aviso'],
    'formatos', comp('split', 2, 'trailing', 'aligned', 'compact', 'system', '#C8FF2E', '#0A0A0A', '#0F3D1E'), 720,
    [dec('formatos', 'task-priority', 'Los formatos con precio comparten la primera pantalla con la portada.'),
     dec('reserva', 'accessible-interaction', 'El formulario avisa que es práctica local, nombra cada campo y marca los obligatorios.'),
     dec('servicios', 'hierarchy', 'Los servicios ocupan todo el ancho porque son lo que se hace en la boutique, no una lista de propiedades.'),
     dec('visita', 'adaptive-order', 'En pantalla angosta la visita sube justo después de los servicios y antes de la pirámide.')])

# ================================================================== 4 · Casa Ferrer, desde 1938 (grid 3 aligned)
s = [
    portada(K.PORTADA, 3, 'primary', 'start', ('Ver la historia', 'historia')),
    C('historia', 'De la barbería de 1938 a la noche de Madrugada', K.HISTORIA, 2, 'primary', 'start', 'list'),
    M('cifras', 'La casa en cifras', ['Año en que Anselmo Ferrer abre la barbería de Barracas', 'Pruebas hasta la fórmula final', 'Notas en la pirámide', 'Boutiques', 'Fórmula aprobada'], 1, 'secondary'),
    C('gente', 'Quiénes hacen Casa Ferrer', K.GENTE, 2, 'secondary', 'start', 'list'),
    C('hechura', 'Cómo se hizo Madrugada', K.ELABORACION, 1, 'secondary', 'start', 'list'),
    T('piramide', 'Las trece notas', PIR_ROWS, K.PIRAMIDE_COLS, 3, 'secondary', ['Etapa', 'Familia', 'Origen']),
    D('frasco', 'El frasco', FRASCO_FIELDS, 1, 'secondary'),
    T('formatos', 'Formatos y precios', FMT_ROWS, K.FORMATOS_COLS, 2, 'secondary', ['Contenido', 'Precio', 'Qué incluye']),
    C('sustentabilidad', 'Cómo trabaja la casa', K.SUSTENT, 2, 'secondary', 'start', 'list'),
    C('voces', 'Voces (inventadas) y prensa (inventada)', K.VOCES + K.PRENSA, 1, 'quiet', 'start', 'list'),
    D('visita', 'Venir a la casa', visita_fields(), 1, 'secondary'),
    aviso(3),
]
add('casa-desde-1938', 'focused', 'Casa Ferrer, desde 1938',
    'La marca antes que el producto: la historia de tres generaciones abre la rejilla y presenta a quienes hacen la casa. Madrugada aparece después, como lo último que salió de esa mesa de trabajo.',
    'Tarda en llegar a los precios y a las notas: sirve a quien compra por la casa, no a quien compara perfumes; el servicio de consulta y las preguntas quedan fuera.',
    s, [x['id'] for x in s],
    ['portada', 'historia', 'gente', 'hechura', 'piramide', 'formatos', 'cifras', 'frasco', 'visita', 'sustentabilidad', 'voces', 'aviso'],
    'historia', comp('grid', 3, 'equal', 'aligned', 'spacious', 'serif', '#C8102E', '#FFFFFF', '#FFE08A'), 860,
    [dec('historia', 'hierarchy', 'La línea de tiempo ocupa dos de tres columnas y lleva el mayor peso después de la portada.'),
     dec('gente', 'truthful-content', 'Las personas son ficticias y se presentan con su oficio, sin inventar credenciales verificables.'),
     dec('piramide', 'task-priority', 'Aun en una propuesta de marca, la tabla de notas queda a todo el ancho para quien viene a comparar.'),
     dec('voces', 'truthful-content', 'Opiniones y citas de prensa dicen «ficticia» en cada título y quedan al final, sin peso de evidencia.')])

# ================================================================== 5 · Del origen al frasco (grid 2 aligned)
s = [
    portada(K.PORTADA, 2, 'primary', 'start', ('Ver los orígenes', 'origen')),
    T('origen', 'De dónde viene cada cosa', ORI_ROWS, K.ORIGEN_COLS, 2, 'primary'),
    T('piramide', 'Las trece notas', PIR_ROWS, K.PIRAMIDE_COLS, 2, 'secondary', ['Etapa', 'Origen', 'Se siente']),
    C('hechura', 'Cómo se hizo: 14 meses, 212 pruebas', K.ELABORACION, 1, 'secondary', 'start', 'list'),
    C('momentos', 'Cómo huele con las horas', K.MOMENTOS, 1, 'secondary', 'start', 'list'),
    C('elementos', 'El frasco, pieza por pieza', K.ELEMENTOS, 1, 'secondary', 'start', 'list'),
    D('frasco', 'Ficha del frasco', FRASCO_FIELDS, 1, 'secondary'),
    T('formatos', 'Formatos y precios', FMT_ROWS, K.FORMATOS_COLS, 2, 'secondary', ['Contenido', 'Precio', 'Dónde']),
    C('sustentabilidad', 'Sustentabilidad, sin vueltas', K.SUSTENT, 1, 'secondary', 'start', 'list'),
    C('cuidado', 'Cuidarlo y recargarlo', K.CUIDADO, 1, 'secondary', 'start', 'list'),
    D('visita', 'Boutiques y contacto', visita_fields(), 2, 'secondary'),
    aviso(2),
]
add('del-origen-al-frasco', 'focused', 'Del origen al frasco',
    'Sigue el camino físico del perfume: la mandarina de Entre Ríos, el vetiver de Haití, el laboratorio de Barracas, la maceración, el frasco y la recarga. La tabla de orígenes es lo primero después de la portada.',
    'Confía en que a quien lee le importa el oficio; quien busca precio o una reserva tiene que bajar hasta los formatos, y los servicios, las preguntas y la historia no están.',
    s, [x['id'] for x in s],
    ['portada', 'origen', 'piramide', 'hechura', 'momentos', 'elementos', 'frasco', 'sustentabilidad', 'formatos', 'cuidado', 'visita', 'aviso'],
    'origen', comp('grid', 2, 'equal', 'aligned', 'balanced', 'mono', '#3B0F0A', '#F4E3D0', '#D98A4B'), 800,
    [dec('origen', 'hierarchy', 'La tabla de orígenes abre la rejilla a todo el ancho: es el hilo que ordena el resto.'),
     dec('hechura', 'task-priority', 'La elaboración sigue el orden real de trabajo (pedido, pruebas, maceración, reposo, fórmula).'),
     dec('formatos', 'adaptive-order', 'En pantalla angosta los formatos suben después del frasco: antes de la sustentabilidad y el cuidado.'),
     dec('aviso', 'truthful-content', 'Un único aviso marca que los orígenes, las cooperativas y las cifras son ficticios.')])

# ================================================================== 6 · Para regalar (grid 4)
s = [
    portada(K.PORTADA, 4, 'primary', 'center', ('Elegir un formato', 'formatos')),
    M('cifras', 'Lo esencial', ['Eau de Parfum de 50 ml', 'Duración estimada sobre la piel seca', 'Caracteres de grabado', 'Menos vidrio al recargar', 'Consulta olfativa'], 2, 'secondary'),
    N('concepto', 'Para quién es', K.PARA_QUIEN, 2, 'secondary'),
    T('formatos', 'Qué regalar y cuánto cuesta', FMT_ROWS, K.FORMATOS_COLS, 2, 'primary'),
    T('servicios', 'Servicios para que el regalo salga bien', SRV_ROWS, K.SERVICIOS_COLS, 2, 'primary'),
    T('piramide', 'A qué huele, en trece notas', PIR_ROWS, K.PIRAMIDE_COLS, 4, 'secondary', ['Etapa', 'Familia', 'Se siente']),
    C('elementos', 'El frasco y la caja', K.ELEMENTOS, 2, 'secondary', 'start', 'list'),
    C('programa', 'La Noche de Madrugada', K.PROGRAMA, 2, 'secondary', 'start', 'list'),
    C('voces', 'Voces (inventadas)', K.VOCES, 2, 'quiet', 'start', 'list'),
    C('preguntas', 'Dudas de quien regala', K.FAQ, 2, 'secondary', 'start', 'list'),
    D('visita', 'Boutiques y contacto', visita_fields(), 2, 'secondary'),
    aviso(2),
]
add('para-regalar', 'focused', 'Para regalar',
    'Escrita para quien compra para otro: qué formato conviene, qué servicios hacen que un regalo salga bien (grabado, nota manuscrita, set de descubrimiento) y qué se hace si no le gusta. La pirámide aparece como ayuda para describir el olor, no como centro.',
    'Supone que quien lee no conoce a la persona ni el vocabulario; deja afuera la historia, el origen de los ingredientes y el cuidado, que importan más a quien se queda con el frasco.',
    s, [x['id'] for x in s],
    ['portada', 'formatos', 'servicios', 'concepto', 'cifras', 'preguntas', 'visita', 'piramide', 'elementos', 'programa', 'voces', 'aviso'],
    'formatos', comp('grid', 4, 'equal', 'aligned', 'balanced', 'system', '#1E3FD8', '#FFFFFF', '#FFC24D'), 900,
    [dec('formatos', 'task-priority', 'Los formatos y los servicios ocupan el centro de la rejilla: es lo que decide un regalo.'),
     dec('piramide', 'hierarchy', 'La pirámide va a todo el ancho pero con tres columnas, para describir el olor sin abrumar.'),
     dec('preguntas', 'adaptive-order', 'En pantalla angosta las dudas suben antes de la pirámide: quien regala suele tener preguntas antes que curiosidad.'),
     dec('voces', 'truthful-content', 'Las opiniones se marcan como ficticias en cada título y no justifican la compra.')])

# ================================================================== 7 · Primero las preguntas (grid 2 offset) — exploratory
s = [
    portada(K.PORTADA, 2, 'primary', 'start', ('Ver las preguntas', 'preguntas')),
    C('preguntas', 'Lo que se pregunta antes de comprar', K.FAQ + K.CUIDADO, 2, 'primary', 'start', 'list'),
    C('momentos', 'A qué huele, hora por hora', K.MOMENTOS, 1, 'secondary', 'start', 'list'),
    T('piramide', 'Las trece notas', PIR_ROWS, K.PIRAMIDE_COLS, 2, 'secondary', ['Etapa', 'Origen', 'Se siente']),
    C('origen', 'De dónde viene', [K.item(t, s_) for t, s_, _ in ORI_ROWS], 1, 'secondary', 'start', 'list'),
    D('frasco', 'El frasco', FRASCO_FIELDS, 1, 'secondary'),
    T('formatos', 'Formatos y precios', FMT_ROWS, K.FORMATOS_COLS, 1, 'secondary', ['Contenido', 'Precio']),
    T('servicios', 'Servicios', SRV_ROWS, K.SERVICIOS_COLS, 2, 'secondary', ['Duración', 'Costo']),
    C('programa', 'La Noche de Madrugada', K.PROGRAMA, 1, 'secondary', 'start', 'list'),
    C('voces', 'Voces (inventadas) y prensa (inventada)', K.VOCES + K.PRENSA, 1, 'quiet', 'start', 'list'),
    D('visita', 'Boutiques y contacto', visita_fields(), 2, 'secondary'),
    aviso(1),
]
add('preguntas-primero', 'exploratory', 'Primero las preguntas',
    'Arranca por lo que la gente pregunta, no por lo que la casa quiere contar: dieciocho preguntas y cuidados abren la página y cada respuesta remite a la sección que la desarrolla. El relato de la casa queda como respaldo.',
    'Pone la duda antes que el deseo: sirve a quien compara y duda, pero le corta el relato a quien viene a enamorarse del perfume, y la historia y la gente no aparecen.',
    s, [x['id'] for x in s],
    ['portada', 'preguntas', 'formatos', 'servicios', 'visita', 'momentos', 'piramide', 'origen', 'frasco', 'programa', 'voces', 'aviso'],
    'preguntas', comp('grid', 2, 'equal', 'offset', 'compact', 'serif', '#2A0A2E', '#F4EFFF', '#FF4FA3'), 760,
    [dec('preguntas', 'task-priority', 'Las preguntas frecuentes y el cuidado abren la página y ocupan el doble de ancho que cualquier otro bloque.'),
     dec('preguntas', 'accessible-interaction', 'Cada pregunta es un título corto seguido de su respuesta; no depende de pasar el mouse.'),
     dec('piramide', 'hierarchy', 'La pirámide se reduce a tres columnas: etapa, origen y duración, que son las que más se preguntan.'),
     dec('visita', 'adaptive-order', 'En pantalla angosta formatos, servicios y visita suben antes de las secciones de relato.')])

# ================================================================== 8 · Entrar por la puerta (grid 3 offset) — exploratory
s = [
    portada(K.PORTADA, 3, 'primary', 'start', ('Ver cómo llegar', 'visita')),
    D('visita', 'Venir a la casa: tres boutiques', visita_fields(), 2, 'primary'),
    F('reserva', 'Reservá tu lugar', 1, 'primary'),
    C('programa', 'La Noche de Madrugada: sábado 13 de marzo, de 21 a 3', K.PROGRAMA, 2, 'secondary', 'start', 'list'),
    D('evento', 'La noche en datos', EVENTO, 1, 'secondary'),
    T('servicios', 'Qué se hace en la boutique', SRV_ROWS, K.SERVICIOS_COLS, 3, 'secondary'),
    C('gente', 'A quién vas a encontrar', K.GENTE, 1, 'secondary', 'start', 'list'),
    C('historia', 'La casa, de 1938 a hoy', K.HISTORIA, 2, 'secondary', 'start', 'list'),
    T('formatos', 'Qué te podés llevar', FMT_ROWS, K.FORMATOS_COLS, 2, 'secondary', ['Contenido', 'Precio', 'Qué incluye']),
    T('piramide', 'A qué huele', PIR_ROWS, K.PIRAMIDE_COLS, 3, 'secondary', ['Etapa', 'Familia', 'Se siente']),
    C('preguntas', 'Preguntas frecuentes', K.FAQ, 1, 'secondary', 'start', 'list'),
    aviso(1),
]
add('entrar-por-la-puerta', 'exploratory', 'Entrar por la puerta',
    'Empieza en la puerta de la casa y no en el frasco: dónde, cuándo, con quién y qué se hace adentro. El perfume se cuenta después, como lo que te vas a encontrar al entrar.',
    'Pone la visita antes que el perfume: sirve a quien ya decidió ir, pero deja el concepto, el origen y el frasco muy abajo, y quien no puede ir a una boutique encuentra poco para decidir desde casa.',
    s, [x['id'] for x in s],
    ['portada', 'visita', 'reserva', 'programa', 'evento', 'servicios', 'gente', 'historia', 'formatos', 'piramide', 'preguntas', 'aviso'],
    'visita', comp('grid', 3, 'equal', 'offset', 'spacious', 'system', '#E0B04B', '#2B1A0E', '#6B1D0E'), 840,
    [dec('visita', 'task-priority', 'Las tres boutiques, con dirección, horario y teléfono, abren la página y comparten pantalla con la reserva.'),
     dec('reserva', 'accessible-interaction', 'El formulario avisa que es una práctica local, y cada campo lleva su etiqueta.'),
     dec('programa', 'adaptive-order', 'En pantalla angosta los datos de la noche suben junto al programa; la historia y la pirámide quedan al final.'),
     dec('aviso', 'truthful-content', 'Un único aviso marca que las boutiques, las fechas y los datos de contacto son ficticios.')])

# ================================================================== 9 · Ficha técnica (grid 4 compact mono) — exploratory
s = [
    portada(K.PORTADA, 2, 'primary', 'start', ('Ver las trece notas', 'piramide')),
    M('cifras', 'Datos de la casa y del perfume', ['Año en que Anselmo Ferrer abre la barbería de Barracas', 'Pruebas hasta la fórmula final', 'De formulación', 'Notas en la pirámide', 'Duración estimada sobre la piel seca', 'De maceración', 'Voluntarios en la prueba de piel', 'Fórmula aprobada'], 2, 'secondary'),
    T('piramide', 'Pirámide olfativa', PIR_ROWS, K.PIRAMIDE_COLS, 4, 'primary'),
    T('origen', 'Origen de las materias primas', ORI_ROWS, K.ORIGEN_COLS, 4, 'secondary'),
    T('formatos', 'Formatos', FMT_ROWS, K.FORMATOS_COLS, 2, 'secondary'),
    T('servicios', 'Servicios', SRV_ROWS, K.SERVICIOS_COLS, 2, 'secondary'),
    D('frasco', 'Frasco y estuche', FRASCO_FIELDS, 2, 'secondary'),
    D('evento', 'Noche de Madrugada', EVENTO, 2, 'secondary'),
    C('hechura', 'Elaboración', K.ELABORACION, 2, 'secondary', 'start', 'list'),
    C('preguntas', 'Preguntas frecuentes', K.FAQ, 2, 'secondary', 'start', 'list'),
    D('visita', 'Boutiques y contacto', visita_fields(), 2, 'secondary'),
    aviso(2),
]
add('ficha-tecnica', 'exploratory', 'Ficha técnica',
    'Todo en forma de ficha: tablas y pares de datos con la menor cantidad de relato posible. Una sola pasada de arriba abajo da la pirámide, los orígenes, los formatos, los servicios, el frasco, el evento y los datos de contacto.',
    'Sirve a quien compara datos y le sobra el relato; pierde la emoción del perfume y de la casa, y no cuenta la historia ni las voces de nadie.',
    s, [x['id'] for x in s],
    ['portada', 'cifras', 'piramide', 'formatos', 'servicios', 'visita', 'origen', 'frasco', 'evento', 'hechura', 'preguntas', 'aviso'],
    'piramide', comp('grid', 4, 'equal', 'aligned', 'compact', 'mono', '#E9EEF4', '#0B1B2B', '#B23A0B'), 920,
    [dec('piramide', 'hierarchy', 'La pirámide y los orígenes ocupan todo el ancho: son las dos tablas que justifican el resto.'),
     dec('cifras', 'truthful-content', 'Las cifras de la casa se marcan como ilustrativas y no se muestran como resultados medidos.'),
     dec('formatos', 'accessible-interaction', 'Cada tabla tiene encabezados de fila y de columna y se desplaza horizontalmente en pantalla angosta.'),
     dec('visita', 'adaptive-order', 'En pantalla angosta formatos, servicios y visita suben antes del origen y el frasco.')])

# ------------------------------------------------------------------ assemble + assertions
bundle = {'schemaVersion': '2.0', 'brief': {'schemaVersion': '2.0', 'context': K.BRIEF}, 'proposals': proposals}

too_long = []


def walk(o, path=''):
    if isinstance(o, dict):
        for k, v in o.items():
            walk(v, f'{path}.{k}')
    elif isinstance(o, list):
        for i, v in enumerate(o):
            walk(v, f'{path}[{i}]')
    elif isinstance(o, str) and len(o) > MAX:
        too_long.append((path, len(o)))


walk(bundle)
assert not too_long, too_long

# concepts: only checked here (embedded in T2)
concepts_path = work / 'concepts.json'
if concepts_path.exists():
    concepts = json.loads(concepts_path.read_text())
    assert sorted(concepts) == sorted(p['id'] for p in proposals), sorted(set(concepts) ^ {p['id'] for p in proposals})

target = root / 'structured.json'
tmp = root / '.structured.json.tmp'
tmp.write_text(json.dumps(bundle, ensure_ascii=False, indent=1) + '\n')
tmp.replace(target)


def stats(o, skip=()):
    fields = chars = 0
    if isinstance(o, dict):
        for k, v in o.items():
            if k in skip:
                continue
            f, c = stats(v, skip)
            fields += f
            chars += c
    elif isinstance(o, list):
        for v in o:
            f, c = stats(v, skip)
            fields += f
            chars += c
    else:
        fields, chars = 1, len(str(o))
    return fields, chars


print('wrote', target, target.stat().st_size, 'bytes')
print('total leaf fields / text chars:', stats(bundle))
print('brief:', stats(bundle['brief']))
for p in proposals:
    print(f"  {p['id']:22} {p['track']:11} sections={len(p['sections']):2} fields/chars={stats(p)}")


# ------------------------------------------------------------------ brief.md (human-readable copy of the invented brief)
def md_items(items):
    return ''.join(f"- **{i['title']}** — {i['summary']}\n" for i in items)


def md_rows(rows, cols):
    head = '| Ítem | ' + ' | '.join(cols) + ' |\n|---|' + '---|' * len(cols) + '\n'
    return head + ''.join(f"| {t} | " + ' | '.join(v) + ' |\n' for t, _, v in rows)


c = K.BRIEF
parts = [
    '# Casa Ferrer · Madrugada — brief inventado (todo ficticio)\n',
    'Generado por `work/build.py` desde `work/content.py`. Es el contenido que las nueve propuestas de `structured.json` organizan de nueve maneras distintas. '
    'Todo es inventado: la casa, el perfume, las personas, las boutiques, los precios (U$S), las fechas, las opiniones, las citas de prensa y las cifras.\n',
    f"## Proyecto\n{c['description']}\n",
]
for key, title in [('clientRequests', 'Pedidos del cliente'), ('projectNeeds', 'Necesidades'), ('audience', 'Público'), ('tasks', 'Tareas'),
                   ('entities', 'Entidades'), ('views', 'Vistas'), ('constraints', 'Restricciones'), ('successGoals', 'Metas de éxito')]:
    parts.append(f'## {title}\n' + ''.join(f'- {x}\n' for x in c[key]))
parts.append('## Contenido provisto (todo ilustrativo)\n' + ''.join(f'- `{t}` — {l}\n' for t, l in K.PROVIDED))
parts += [
    f'## Portada\n**{K.PORTADA_H1}**\n\n{K.PORTADA}\n',
    f'## Concepto\n{K.CONCEPTO}\n\n{K.PARA_QUIEN}\n\n### Cómo cambia sobre la piel\n' + md_items(K.MOMENTOS),
    '## Pirámide olfativa\n' + md_rows(K.PIRAMIDE, K.PIRAMIDE_COLS) + '\n' + ''.join(f'- **{t}**: {s_}\n' for t, s_, _ in K.PIRAMIDE),
    '## Origen de los ingredientes\n' + md_rows(K.ORIGEN, K.ORIGEN_COLS) + '\n' + ''.join(f'- **{t}**: {s_}\n' for t, s_, _ in K.ORIGEN),
    '## Elaboración (14 meses, 212 pruebas)\n' + md_items(K.ELABORACION),
    '## Frasco y estuche\n' + ''.join(f'- **{a}:** {b}\n' for a, b in K.FRASCO) + '\n' + md_items(K.ELEMENTOS),
    '## Formatos y precios (U$S)\n' + md_rows(K.FORMATOS, K.FORMATOS_COLS) + '\n' + ''.join(f'- **{t}**: {s_}\n' for t, s_, _ in K.FORMATOS),
    '## Servicios\n' + md_rows(K.SERVICIOS, K.SERVICIOS_COLS) + '\n' + ''.join(f'- **{t}**: {s_}\n' for t, s_, _ in K.SERVICIOS),
    '## Boutiques\n' + ''.join(f"### {b['name']}\n" + ''.join(f'- **{k}:** {v}\n' for k, v in b['campos']) for b in K.BOUTIQUES),
    f'## Noche de Madrugada\n{K.LANZAMIENTO}\n\n' + ''.join(f'- **{a}:** {b}\n' for a, b in K.EVENTO) + '\n### Programa\n' + md_items(K.PROGRAMA) + f'\n### Edición\n{K.EDICION}\n',
    '## Historia\n' + md_items(K.HISTORIA) + '\n## Gente\n' + md_items(K.GENTE),
    '## Voces (inventadas)\n' + md_items(K.VOCES) + '\n## Prensa (inventada)\n' + md_items(K.PRENSA),
    '## Preguntas frecuentes\n' + md_items(K.FAQ) + '\n## Cuidado\n' + md_items(K.CUIDADO) + '\n## Sustentabilidad\n' + md_items(K.SUSTENT),
    '## Contacto\n' + ''.join(f'- **{a}:** {b}\n' for a, b in K.CONTACTO) + '\n### Formulario de reserva (práctica local)\n' + ''.join(
        f"- {l} ({t}{', obligatorio' if r else ''})\n" for _, l, t, r in K.RESERVA_FIELDS),
    f'## Aviso\n{K.AVISO}\n',
]
(root / 'brief.md').write_text('\n'.join(parts))
print('wrote', root / 'brief.md')


# ------------------------------------------------------------------ concepts.md (generated from concepts.json + concept_notes.py)
from concept_notes import NOTES  # noqa: E402

albarracin = json.loads((root.parent / 'taller-albarracin-free' / 'bundle.json').read_text())
alb_fields, alb_chars = stats(albarracin, skip=('free',))
tot_fields, tot_chars = stats(bundle)
brief_fields, brief_chars = stats(bundle['brief'])
alb_brief = stats(albarracin['brief'])
alb_props = [stats(p, skip=('free',)) for p in albarracin['proposals']]
mine = [stats(p) for p in proposals]
def text_bytes(o):
    if isinstance(o, dict):
        return sum(text_bytes(v) for v in o.values())
    if isinstance(o, list):
        return sum(text_bytes(v) for v in o)
    return len(str(o).encode())


sections_bytes = [text_bytes(p['sections']) for p in proposals]

order_ids = [p['id'] for p in proposals]
lines = [
    '# Casa Ferrer · Madrugada — long-brief round: art-direction concepts (T1)\n',
    'Spec: `odd/tasks/fragrance-long-brief.md` S1–S4, task T1 (phase 1: brief, structured proposals and concepts; no HTML documents yet). '
    'The concept fields below are the exact `free.concept` values that T2 will embed in `bundle.json` (they are generated from `work/concepts.json`, and `work/check.ts` runs them through the bundle contract).\n',
    '## 1. Goal, image sources and guidance\n',
    '- **Main goal (asked, L2):** *Explorar dirección visual (recomendado)*. The walkthrough would allow model images for this goal, but the human chose «Solo código (SVG, CSS, canvas)» (S3) and this harness has no image model.',
    '- **Image source: code only (`generated-code`).** SVG, CSS and canvas drawn by each document\'s own markup and script, from the brief\'s data (hours, notes, origins, sizes, years, questions). No model images, no photographs, no external resources, no provided material and no real people. T2 should keep `free.assets` as `[]`, so no `--assets` directory is needed.',
    '- **Content source of truth:** `structured.json` (nine structured proposals, validated with `importAdaptiveBundle`), generated from `work/content.py`; the Spanish (rioplatense) copy and the single «Aviso» per proposal come from there. Everything is fictional. The human-readable brief is `brief.md`.',
    '- **Guidance untouched (S4 «Probar tal cual primero»):** no change to `src/core/adaptive-guidance.json`, the docs or any source. The length rule is written afterwards, from what this round shows.',
    '- **Visual rule for all nine:** none paper-like or text-dominated; the first viewport is a drawn graphic, text is secondary; each has at least one substantial non-text visual drawn by code and its own interaction. System font stacks only, each design starting with a different display family.\n',
    '## 2. How much content (compared with the Albarracín round)\n',
    f'Counted on the bundle without `free` objects (leaf values and their text characters, same counter for both rounds):\n',
    '| | Albarracín (`taller-albarracin-free`) | Fragancia (`structured.json`) | Ratio |',
    '|---|---|---|---|',
    f'| Whole bundle: fields / characters | {alb_fields} / {alb_chars} | {tot_fields} / {tot_chars} | {tot_fields / alb_fields:.1f}× / {tot_chars / alb_chars:.1f}× |',
    f'| Brief context: fields / characters | {alb_brief[0]} / {alb_brief[1]} | {brief_fields} / {brief_chars} | {brief_fields / alb_brief[0]:.1f}× / {brief_chars / alb_brief[1]:.1f}× |',
    f'| One proposal: fields | {min(a for a, _ in alb_props)}–{max(a for a, _ in alb_props)} | {min(a for a, _ in mine)}–{max(a for a, _ in mine)} | about {sum(a for a, _ in mine) / sum(a for a, _ in alb_props):.1f}× on average |',
    f'| One proposal: characters | {min(c_ for _, c_ in alb_props)}–{max(c_ for _, c_ in alb_props)} | {min(c_ for _, c_ in mine)}–{max(c_ for _, c_ in mine)} | about {sum(c_ for _, c_ in mine) / sum(c_ for _, c_ in alb_props):.1f}× on average |',
    f'| Sections per proposal | 6–8 | 12 (the schema maximum) in all nine | |',
    '',
    f'Section text per proposal is {min(sections_bytes) / 1024:.1f}–{max(sections_bytes) / 1024:.1f} KiB of UTF-8 text in the sections (titles, bodies, items, table cells, fields), against the 64 KiB cap of a free document: the markup, CSS, script and drawing of each design have to fit in what is left. '
    f'`structured.json` is {(root / "structured.json").stat().st_size} bytes indented; with nine documents of up to 64 KiB the final bundle still stays under the 1 MiB import cap, but it should be written compact in T2.\n',
    '## 3. Nine concepts\n',
    'Each concept is keyed to the structured proposal whose approach it expresses (same id as in `structured.json`). Names and metaphors differ; the palettes, type pairings, compositions, imagery and interactions are all different (the contract needs at least 3 of 5 per pair). Notes under each concept say how the long content will be held; they are plans for T2, not changes to the guidance.\n',
]
for n, pid in enumerate(order_ids, 1):
    c = json.loads(concepts_path.read_text())[pid]
    p = next(x for x in proposals if x['id'] == pid)
    lines += [
        f"### C{n} · `{pid}` — {c['name']}",
        f"Structured approach: **{p['name']}** ({p['track']}, {p['composition']['layout']} {p['composition']['columns']} col, {len(p['sections'])} sections).\n",
        f"- **name:** {c['name']}",
        f"- **metaphor:** {c['metaphor']}",
        f"- **palette:** {c['palette']}",
        f"- **typePairing:** {c['typePairing']}",
        f"- **composition:** {c['composition']}",
        f"- **imagery:** {c['imagery']}",
        f"- **interaction:** {c['interaction']}",
        f"- Main non-text visual (code only): {NOTES[pid]['visual']}",
        '- How it holds the long content:',
    ] + [f'  - {h}' for h in NOTES[pid]['holds']] + ['']
lines += [
    '### Distinctness self-check\n',
    'Every concept has its own name, metaphor, palette, composition, imagery and interaction wording, so every one of the 36 pairs differs on all five compared axes (`work/check.ts` reports the minimum). '
    'The first font family differs in every design, two ground colours are light (C9 cool grey, C3 lime) and the others are dark or saturated, and the compositions are one of: panorama, staves, split with a fixed bottle, vertical spine, apparatus, prism, radial sky, isometric plan or chart plus grid. '
    'The rendered check (`npm run check:distinct`) is the real gate and belongs to T2. Possible close pairs to watch there: C1 and C7 (both dark, night sky) on palette, and C5 and C8 (both warm, brown-based) on palette.\n',
    '## 4. Rebuild and validate\n',
    '```sh',
    'python3 -I design/generated/fragancia-hombre/work/build.py        # structured.json, brief.md, concepts.md',
    './node_modules/.bin/tsx design/generated/fragancia-hombre/work/check.ts   # importAdaptiveBundle + concept contract',
    '```\n',
]
(root / 'concepts.md').write_text('\n'.join(lines))
print('wrote', root / 'concepts.md')
