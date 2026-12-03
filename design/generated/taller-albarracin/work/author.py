"""Nine Taller Albarracín directions for the agent visual session. Run from repository root."""
from pathlib import Path
import json

work = Path(__file__).resolve().parent
root = work.parent
request = json.loads((work / 'request.json').read_text())
assert request['issues'] == []
brief = request['request']['brief']
BID = brief['context']['id']
content = [c['text'] for c in brief['context']['providedContent']]

# ---------- primitives ----------
def sec(id, title, kind, span=1, emphasis='secondary', alignment='start', **attrs):
    return dict(id=id, title=title, kind=kind, span=span, alignment=alignment, emphasis=emphasis) | attrs

def narrative(id, title, body, span=1, emphasis='secondary', action=None, alignment='start'):
    extra = {'action': dict(label=action[0], target=action[1])} if action else {}
    return sec(id, title, 'narrative', span, emphasis, alignment, body=body, **extra)

def detail(id, title, rows, span=1, emphasis='secondary'):
    return sec(id, title, 'detail', span, emphasis, fields=[dict(label=k, value=v) for k, v in rows])

def collection(id, title, rows, span=1, emphasis='secondary', reading=False, action=None):
    s = sec(id, title, 'collection', span, emphasis, items=[dict(title=k, summary=v) for k, v in rows])
    if reading:
        s['presentation'] = dict(type='reading-list')
    if action:
        s['action'] = dict(label=action[0], target=action[1])
    return s

def table(id, title, columns, rows, span=1, emphasis='secondary'):
    """rows: (title, summary, [values...])"""
    s = sec(id, title, 'collection', span, emphasis, items=[dict(title=t, summary=m) for t, m, _ in rows])
    s['presentation'] = dict(type='comparison', columns=columns, rows=[dict(title=t, values=v) for t, _, v in rows])
    return s

def metrics(id, title, pairs, span=1, emphasis='secondary'):
    items = []
    for label, value in pairs:
        assert value in content, value
        items.append(dict(label=label, value=value, contentIndex=content.index(value)))
    return sec(id, title, 'metrics', span, emphasis, items=items)

# ---------- shared Albarracín content (exact wording from design/taller-golpe-referencia) ----------
H1 = 'Después de un golpe, la forma también cuenta.'
CTA = 'Ver cómo se revisa una pieza'
INTRO = ('En el taller Albarracín no decimos «se ve bien». Escaneamos la pieza golpeada, la superponemos sobre su '
         'perfil de referencia y leemos cuántos milímetros se movió. Recién ahí se decide si se repara o se cambia.')
AVISO = ('El taller Albarracín, las personas, direcciones, teléfonos, órdenes y mediciones de esta página son ficticios. '
         'La lectura de la pieza ilustra el método de trabajo y no representa una medición real.')

PASOS = [
    ('Se escucha el golpe y se limpia la pieza', 'Antes del escáner, la conversación: qué rueda pegó, a qué velocidad aproximada, qué ruido hizo. Después se quita barro y grasa de las zonas de medición, porque el láser lee la mugre como si fuera metal.'),
    ('Se apoya en tres puntos, A, B y C', 'La pieza se desmonta y se apoya sobre los mismos tres puntos que usa el plano del fabricante. En estructura soldada, el auto se ancla a la bancada por sus puntos de referencia. Todo lo que se mida depende de esta elección.'),
    ('Se escanea dos veces', 'Un brazo articulado con láser barre la pieza en unos 90 s y devuelve alrededor de 1,2 millones de puntos. Se hace una segunda pasada: si las dos difieren más de 0,1 mm, algo se movió durante el escaneo y se repite.'),
    ('Se superpone sobre la referencia por A, B y C', 'La nube de puntos se acomoda al perfil del fabricante apoyándola en los tres puntos, nunca por «mejor ajuste». El mejor ajuste reparte el error por toda la pieza y esconde justo el doblez que hay que encontrar.'),
    ('Se lee punto por punto y se firma', 'Se mide el desvío en cada unión: eje de buje, asiento de rótula, flexión del brazo. Con la tolerancia de ±1,0 mm, cada punto queda dentro o fuera. La hoja sale con la pieza superpuesta y los números, para que el cliente la lea con su propio ojo.'),
]
LECTURA = [
    ('Asiento de la rótula', 'Punto 1 de la hoja 4127.', ['4,4 mm', 'Fuera']),
    ('Flexión del brazo inferior', 'Punto 2 de la hoja 4127.', ['4,3 mm', 'Fuera']),
    ('Eje del buje trasero', 'Punto 3 de la hoja 4127.', ['1,5 mm', 'Fuera']),
    ('Eje del buje delantero', 'Punto 4 de la hoja 4127.', ['0,3 mm', 'Dentro']),
]
REGLA = [
    ('Se deja', 'La pieza queda donde está y el cliente se lleva el informe. Si el auto hacía ruido, la causa se busca en otro lado.', ['Δ ≤ 1,0 mm en todos los puntos de unión', 'Cualquiera']),
    ('Se cambia', 'Una pieza de suspensión doblada no se endereza: perdió su temple justo donde se dobló. La nueva se escanea antes de montarla, porque también llegan piezas nuevas fuera de forma.', ['Δ > 1,0 mm', 'Atornillada: brazo, mangueta, barra']),
    ('Se estira y se remide', 'Se tracciona en la bancada y se vuelve a escanear. Si no cierra a ≤ 1,0 mm, o aparece una fisura, se cambia el sector. Nunca se entrega sin la segunda hoja.', ['Δ > 1,0 mm', 'Soldada: larguero, torre, cuna']),
]
ORDENES = [
    ('Orden 4127', 'Cordón a 38 km/h, rueda delantera izquierda. «Se veía derecho», dijo el dueño.', ['Brazo de control inferior', '4,4 mm, asiento de rótula', 'Se cambió']),
    ('Orden 4093', 'Bache en Juan B. Justo, con ruido seco al doblar. Venía a cambiar la mangueta; el ruido era de la cazoleta del amortiguador.', ['Mangueta delantera derecha', '0,7 mm, eje de la maza', 'Se dejó']),
    ('Orden 4061', 'Toque lateral al estacionar, puerta trasera trabada. Dos hojas: antes y después de la bancada.', ['Larguero trasero derecho', '6,2 → 0,8 mm tras estirar', 'Se estiró y se remidió']),
]
CODIGOS = [
    ('C0051', 'Sensor de ángulo de dirección: centro corrido 3,2°.', ['Sensor de ángulo de dirección', 'Centro corrido 3,2°', 'Recalibrado, 0,0°']),
    ('C0035', 'Sensor de rueda delantera izquierda: señal intermitente a 40 km/h.', ['Sensor de rueda delantera izq.', 'Señal intermitente a 40 km/h', 'Conector reemplazado']),
    ('U0121', 'Módulo ABS: comunicación perdida, histórico.', ['Módulo ABS', 'Comunicación perdida, histórico', 'Borrado, sin reaparición']),
]
BANCO2_INTRO = ('Otra mesa, otra persona y otro informe. Después de medir, Tomás conecta el auto y le pregunta a sus módulos '
                'qué registraron en el golpe y si siguen interpretando bien lo que sienten.')
BANCO2_LISTA = [
    ('Sensores de rueda (ABS)', 'Se mira la señal de cada rueda en marcha; un conector golpeado pierde pulsos a ciertas velocidades.'),
    ('Sensor de ángulo de dirección', 'Con una geometría nueva, el cero del volante cambia. Si no se recalibra, el testigo vuelve a encender.'),
    ('Memoria de eventos de airbag', 'Se lee qué desaceleración registró el módulo, aunque no haya habido despliegue.'),
    ('Cámara y radar de asistencia', 'Si se tocó el eje o el parabrisas, se calibran contra un blanco a distancia fija.'),
]
SEPARADO = 'Medir la forma y leer la electrónica se hacen por separado: un auto bien alineado puede seguir con el testigo encendido.'
HISTORIA = [
    ('1974 · Un garaje en Gurruchaga', 'Ernesto Albarracín abre un taller de alineación con un banco de hilos, una plomada y paciencia.'),
    ('1991 · Primera bancada de estirado', 'El taller pasa del tren delantero a la carrocería: las estructuras también se miden.'),
    ('2016 · Lucía toma la dirección', 'Ingeniera mecánica de la UTN, llevaba diez años midiendo en una planta de autopartes.'),
    ('2021 · Entra el brazo de escaneo', 'La hoja de medición deja de ser una planilla y pasa a ser la pieza superpuesta.'),
    ('2023 · Se abre el Banco 2', 'El diagnóstico electrónico ocupa su propia mesa y su propio informe.'),
]
GENTE = [
    ('Lucía Albarracín', 'Dirección. Lee cada hoja de medición antes de que salga.'),
    ('Ernesto Albarracín', 'Fundador. Los martes hace la primera mirada de los autos que llegan.'),
    ('Tomás Ferreyra', 'Electrónica y calibración de asistencias, en el Banco 2.'),
    ('Marcela Duarte', 'Recepción y presupuestos. Explica la hoja a quien la recibe.'),
]
CITA = 'Mi viejo alineaba con hilo y plomada. Yo mido con láser. La pregunta es la misma: ¿dónde debería estar esto? — Lucía Albarracín'
VISITA_BODY = ('No lo laves ni lo muevas más de lo necesario: la forma del golpe es parte de la información. La medición de una '
               'pieza se presupuesta antes y se descuenta si la reparación la hacemos acá.')
VISITA = [
    ('Dirección', 'Gurruchaga 1840, Villa Crespo, Ciudad de Buenos Aires. Entrada de autos por Gurruchaga, portón verde.'),
    ('Horario', 'Lunes a viernes de 8:30 a 17:30. Sábados hasta las 12:30.'),
    ('Teléfono', '(011) 5550-0142'),
    ('Correo', 'taller@albarracin.example'),
]

def aviso(span=1):
    return narrative('aviso', 'Aviso', AVISO, span, 'quiet')

def proposal(id, track, name, rationale, tradeoff, sections, primary, comp, narrow, breakpoint, decisions):
    order = [s['id'] for s in sections]
    assert sorted(narrow) == sorted(order) and narrow[0] == primary, id
    layout, cols, ratio, strategy, density, font, palette = comp
    p = dict(schemaVersion='2.0', id=id, briefId=BID, track=track, name=name, rationale=rationale,
             sections=sections, order=order, primaryFocus=primary,
             composition=dict(layout=layout, columns=cols, ratio=ratio, strategy=strategy, density=density,
                              typography=font, tokens=dict(zip(('background', 'text', 'accent'), palette.split()))),
             responsive=dict(breakpoint=breakpoint, narrowOrder=narrow),
             decisions=[dict(sectionId=s, ruleId=r, rationale=t) for s, r, t in decisions])
    if tradeoff:
        p['tradeoff'] = tradeoff
    for s in sections:
        assert s['span'] <= cols, (id, s['id'])
    return p

AV = ('aviso', 'truthful-content', 'Un único aviso marca que el taller y las mediciones son ficticios, sin repetirlo en cada bloque.')

P = []

# 1. Focused — the measurement sheet itself is the cover.
P.append(proposal('hoja-4127', 'focused', 'Hoja de medición Nº 4127',
    'La portada es la hoja que el cliente se lleva: titular, tres cifras de la casa y la lectura punto por punto de un brazo golpeado. El método viene después, como explicación de esos números.',
    'Sin el plano dibujado, la lectura depende de la tabla; quien no conoce las partes de la suspensión necesita llegar a los pasos.',
    [narrative('portada', H1, INTRO, 2, 'primary', (CTA, 'revision')),
     metrics('casa', 'La casa mide así', [('Tolerancia en puntos de unión', '±1,0 mm'), ('Pasadas de escáner por pieza', '2'), ('Hoja de medición firmada en', '48 h')], 2),
     table('lectura', 'Lectura de la hoja · golpe de cordón a 38 km/h', ['Desvío', 'Estado'], LECTURA, 4),
     collection('revision', 'Cómo se revisa una pieza golpeada', PASOS, 3, reading=True),
     table('regla', 'Repara o se cambia: la regla de la casa', ['Cuándo', 'Tipo de pieza'], REGLA, 1),
     detail('visita', 'Traé el auto como quedó', VISITA, 2),
     aviso(2)],
    'portada', ('grid', 4, 'equal', 'aligned', 'compact', 'mono', '#f2eee3 #1b2433 #a3241c'),
    ['portada', 'lectura', 'casa', 'revision', 'regla', 'visita', 'aviso'], 880,
    [('portada', 'task-priority', 'El titular y la acción hacia la revisión abren la página.'),
     ('lectura', 'hierarchy', 'La lectura ocupa todo el ancho porque es la prueba de lo que promete el titular.'),
     ('lectura', 'adaptive-order', 'En pantalla angosta la lectura sube antes que las cifras de la casa: primero el caso, después la regla general.'),
     AV]))

# 2. Focused — decision rule first.
P.append(proposal('regla-de-la-casa', 'focused', 'La regla de la casa',
    'Quien llega con el auto golpeado quiere saber qué le va a pasar a su pieza. La regla de tres salidas se lee primero; el número medido es lo que la dispara.',
    'Pone la decisión antes que el método: convence a quien quiere certeza, pero el escaneo aparece recién en segundo plano.',
    [narrative('portada', 'Con la hoja leída, la decisión no depende de quién esté de turno.', 'Depende de cuánto se corrió la pieza y de qué tipo de pieza es. ' + H1, 1, 'primary', ('Ver la regla', 'regla')),
     table('regla', 'Repara o se cambia', ['Cuándo', 'Tipo de pieza'], REGLA, 1, 'primary'),
     collection('revision', 'De dónde sale el número', PASOS, 1, reading=True),
     narrative('banco2', 'La electrónica, aparte', SEPARADO, 1, 'quiet'),
     detail('visita', 'Traé el auto como quedó', VISITA, 2),
     aviso(2)],
    'portada', ('split', 2, 'leading', 'aligned', 'balanced', 'serif', '#faf7f0 #22201c #8c2f1b'),
    ['portada', 'regla', 'revision', 'banco2', 'visita', 'aviso'], 760,
    [('portada', 'task-priority', 'La pregunta del cliente —qué pasa con mi pieza— abre la página.'),
     ('regla', 'hierarchy', 'La regla comparte el énfasis principal: es la respuesta directa.'),
     AV]))

# 3. Focused — the order ledger.
P.append(proposal('libro-de-ordenes', 'focused', 'Libro de órdenes',
    'Tres golpes de este año, tal como los medimos. Los casos concretos —incluido uno donde no se cambió nada— prueban el criterio mejor que una lista de servicios.',
    'El método queda resumido; quien quiera saber cómo se mide tiene que bajar.',
    [narrative('portada', 'Tres golpes de este año, tal como los medimos.', INTRO, 1, 'primary', ('Ver las órdenes', 'ordenes')),
     table('ordenes', 'Libro de órdenes', ['Pieza', 'Desvío máx.', 'Resultado'], ORDENES, 1, 'primary'),
     narrative('dicho', 'Decimos el número, no «se ve bien».', 'Si la pieza está dentro de ±1,0 mm, lo escribimos aunque no cobremos el cambio. La hoja siempre muestra la pieza superpuesta. Se puede discutir con ella en la mano.', 1),
     collection('revision', 'Cómo se revisa una pieza', PASOS, 1, reading=True),
     detail('visita', 'Visitarnos', VISITA, 1),
     aviso(1)],
    'portada', ('stack', 1, 'equal', 'aligned', 'balanced', 'system', '#ffffff #111418 #0b5394'),
    ['portada', 'ordenes', 'dicho', 'revision', 'visita', 'aviso'], 640,
    [('portada', 'task-priority', 'El titular presenta los casos como prueba.'),
     ('ordenes', 'truthful-content', 'Cada orden incluye su resultado, también la que se dejó sin cambiar.'),
     AV]))

# 4. Focused — two tables, shape vs electronics.
P.append(proposal('dos-mesas', 'focused', 'Dos mesas, dos informes',
    'La forma y la electrónica se miden en mesas distintas y salen en informes distintos. Las dos columnas iguales hacen visible esa separación antes de leer nada.',
    'La simetría da el mismo peso a las dos mesas aunque el oficio central del taller es la forma.',
    [narrative('portada', H1, SEPARADO, 2, 'primary', (CTA, 'mesa1')),
     table('mesa1', 'Mesa 1 · La forma: hoja 4127', ['Desvío', 'Estado'], LECTURA, 1),
     table('banco2', 'Banco 2 · La electrónica: orden 4127', ['Módulo', 'Lectura', 'Acción'], CODIGOS, 1),
     narrative('lucia', 'Lucía Albarracín · dirección y medición', 'Lee cada hoja de medición antes de que salga.', 1, 'quiet'),
     narrative('tomas', 'Tomás Ferreyra · Banco 2', BANCO2_INTRO, 1, 'quiet'),
     detail('visita', 'Traé el auto como quedó', VISITA, 2),
     aviso(2)],
    'portada', ('grid', 2, 'equal', 'aligned', 'balanced', 'system', '#eef1ec #14211b #1f5f3f'),
    ['portada', 'mesa1', 'lucia', 'banco2', 'tomas', 'visita', 'aviso'], 820,
    [('portada', 'task-priority', 'La frase que separa forma y electrónica funciona como titular secundario.'),
     ('banco2', 'hierarchy', 'Cada mesa lleva su informe y su responsable en la misma columna.'),
     ('mesa1', 'adaptive-order', 'En pantalla angosta cada informe queda pegado a la persona que lo firma.'),
     AV]))

# 5. Focused — visit first.
P.append(proposal('traelo-como-quedo', 'focused', 'Traelo como quedó',
    'Para quien ya decidió venir: la instrucción contraintuitiva —no lo laves— y los datos de visita abren la página, y el método explica por qué.',
    'Convierte la portada en una ficha práctica; el criterio del taller se descubre al bajar.',
    [narrative('portada', 'Traé el auto como quedó.', VISITA_BODY, 1, 'primary', ('Por qué importa la forma', 'revision')),
     detail('visita', 'Gurruchaga 1840, portón verde', VISITA, 1, 'primary'),
     narrative('golpe', H1, INTRO, 2),
     collection('revision', 'Qué hacemos con la pieza', PASOS, 2, reading=True),
     table('regla', 'Qué decidimos después', ['Cuándo', 'Tipo de pieza'], REGLA, 2),
     aviso(2)],
    'portada', ('split', 2, 'trailing', 'aligned', 'compact', 'system', '#fdfaf3 #1d1d1b #2d6a2e'),
    ['portada', 'visita', 'golpe', 'revision', 'regla', 'aviso'], 700,
    [('portada', 'task-priority', 'La instrucción de visita es la tarea principal de esta dirección.'),
     ('visita', 'accessible-interaction', 'Los datos de contacto se leen como pares etiqueta–valor, sin depender de un mapa.'),
     AV]))

# 6. Focused — the five steps as the spine.
P.append(proposal('cinco-pasos', 'focused', 'Cinco pasos y una firma',
    'La revisión es el producto. Los cinco pasos ocupan el centro y el número de cada uno —A, B, C, dos pasadas, ±1,0 mm— explica por qué se mide antes de opinar.',
    'Lectura larga y lineal; los casos y el Banco 2 quedan como cierre.',
    [narrative('portada', 'Medir sin un punto de partida compartido es opinar con números.', 'Un brazo, una mangueta o un larguero pueden verse derechos y estar corridos cuatro milímetros. Por eso la revisión no empieza mirando: empieza fijando de dónde se mide.', 3, 'primary', (CTA, 'revision')),
     collection('revision', 'Cómo se revisa una pieza golpeada', PASOS, 2, 'primary', reading=True),
     metrics('cifras', 'Las cifras del método', [('Puntos por pasada', '1,2 millones'), ('Pasadas por pieza', '2'), ('Tolerancia', '±1,0 mm')], 1),
     table('regla', 'Y después, la regla', ['Cuándo', 'Tipo de pieza'], REGLA, 3),
     narrative('banco2', 'Banco 2', SEPARADO, 1, 'quiet'),
     detail('visita', 'Visitarnos', VISITA, 1),
     aviso(1)],
    'portada', ('grid', 3, 'equal', 'aligned', 'spacious', 'serif', '#f7f4ec #1e2630 #1f4f8a'),
    ['portada', 'revision', 'cifras', 'regla', 'banco2', 'visita', 'aviso'], 900,
    [('portada', 'task-priority', 'La frase de la casa encabeza y la acción baja directo a los pasos.'),
     ('revision', 'hierarchy', 'Los pasos ocupan dos tercios; las cifras quedan al costado como referencia.'),
     AV]))

# 7. Exploratory — Banco 2 at night: the whole page as an instrument panel.
P.append(proposal('banco-2', 'exploratory', 'Banco 2, de noche',
    'Toma la estética del panel de diagnóstico para toda la página: fondo oscuro, monoespaciada, ámbar. Empieza por la pregunta que el resto de los talleres no hace: la pieza volvió a su forma, ¿lo sabe el auto?',
    'Invierte el orden del oficio: la electrónica abre y la medición de la forma queda como antecedente. Arriesga confundir al cliente que viene por chapa.',
    [narrative('portada', 'La pieza volvió a su forma. ¿Lo sabe el auto?', BANCO2_INTRO, 2, 'primary', ('Ver la lectura', 'codigos')),
     metrics('estado', 'Estado final', [('Códigos activos', '0')], 1),
     table('codigos', 'Banco 2 · Orden 4127 · lectura tras el cambio de brazo', ['Módulo', 'Lectura', 'Acción'], CODIGOS, 3, 'primary'),
     collection('que-se-lee', 'Qué se le pregunta al auto', BANCO2_LISTA, 2),
     narrative('antes', 'Antes, la forma', SEPARADO + ' ' + H1, 1, 'quiet', ('Ver la regla de la forma', 'regla')),
     table('regla', 'La regla de la Mesa 1', ['Cuándo', 'Tipo de pieza'], REGLA, 3),
     aviso(3)],
    'portada', ('grid', 3, 'equal', 'offset', 'compact', 'mono', '#0e1714 #d9f2e3 #f2b33d'),
    ['portada', 'codigos', 'estado', 'que-se-lee', 'antes', 'regla', 'aviso'], 780,
    [('portada', 'task-priority', 'La pregunta del Banco 2 reemplaza al titular de la forma.'),
     ('codigos', 'hierarchy', 'La tabla de códigos es el instrumento central, a todo el ancho.'),
     ('estado', 'accessible-interaction', 'El estado final se expresa en texto y número, no solo con color.'),
     AV]))

# 8. Exploratory — one number.
P.append(proposal('un-numero', 'exploratory', 'Un solo número',
    'Toda la página gira alrededor de 4,4 mm: el desvío que tenía un brazo que «se veía derecho». La cifra, centrada y sola, hace el trabajo que antes hacía el plano.',
    'Muy memorable y muy poco explicativo arriba; si el número no se entiende, el lector tiene que bajar hasta la regla.',
    [metrics('numero', '«Se veía derecho», dijo el dueño.', [('Asiento de la rótula, orden 4127', '4,4 mm')], 1, 'primary'),
     narrative('portada', H1, INTRO, 1, 'secondary', (CTA, 'revision'), 'center'),
     table('regla', 'Más de ±1,0 mm en una pieza atornillada: se cambia.', ['Cuándo', 'Tipo de pieza'], REGLA, 1),
     collection('revision', 'Cómo se llegó a ese número', PASOS, 1, reading=True),
     narrative('visita', 'Traé el auto como quedó', VISITA_BODY + ' Gurruchaga 1840, Villa Crespo. (011) 5550-0142.', 1, 'quiet', None, 'center'),
     aviso(1)],
    'numero', ('stack', 1, 'equal', 'aligned', 'spacious', 'serif', '#f4efe6 #1a1a1a #9e2a1f'),
    ['numero', 'portada', 'regla', 'revision', 'visita', 'aviso'], 600,
    [('numero', 'hierarchy', 'Un único dato con el máximo énfasis; todo lo demás lo explica.'),
     ('numero', 'truthful-content', 'El número es de una orden ilustrativa y está marcado como tal en el aviso.'),
     AV]))

# 9. Exploratory — Ernesto's notebook: history leads to method.
P.append(proposal('hilo-y-plomada', 'exploratory', 'De hilo y plomada a láser',
    'Cuenta el método como herencia: de 1974 a 2023 cambia el instrumento, no la pregunta. La voz de Lucía y la línea de tiempo abren, desfasadas como un cuaderno.',
    'Prioriza la identidad sobre la tarea: quien llega apurado con un golpe tiene que atravesar la historia antes de ver la regla.',
    [narrative('cita', 'Medimos como se medía antes, con instrumentos de ahora.', CITA, 2, 'primary', (CTA, 'revision')),
     collection('historia', 'Cincuenta años en Gurruchaga', HISTORIA, 1, reading=True),
     collection('gente', 'Quién hace qué', GENTE, 1),
     narrative('portada', H1, INTRO, 1),
     collection('revision', 'La pregunta de siempre, medida hoy', PASOS, 2, reading=True),
     table('ordenes', 'Del libro de órdenes', ['Pieza', 'Desvío máx.', 'Resultado'], ORDENES, 3),
     detail('visita', 'Visitarnos', VISITA, 2),
     aviso(1)],
    'cita', ('grid', 3, 'equal', 'offset', 'balanced', 'serif', '#efe6d2 #2a2117 #6b3a12'),
    ['cita', 'portada', 'revision', 'historia', 'gente', 'ordenes', 'visita', 'aviso'], 860,
    [('cita', 'hierarchy', 'La voz de quien dirige el taller ocupa el lugar del titular comercial.'),
     ('portada', 'adaptive-order', 'En pantalla angosta el método sube antes que la historia para no demorar la tarea.'),
     AV]))

assert [p['track'] for p in P].count('focused') == 6 and len(P) == 9

# Contrast gate (mirrors the importer's ≥4.5 check) so failures show here first.
def lum(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    c = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
def ratio(a, b):
    a, b = sorted((lum(a), lum(b)), reverse=True)
    return (a + 0.05) / (b + 0.05)
for p in P:
    t = p['composition']['tokens']
    r1, r2 = ratio(t['text'], t['background']), ratio(t['accent'], t['background'])
    assert r1 >= 4.5 and r2 >= 4.5, (p['id'], r1, r2)
    print(f"{p['id']:20} text {r1:5.2f} accent {r2:5.2f} sections {len(p['sections'])}")

(root / 'bundle.json').write_text(json.dumps(dict(schemaVersion='2.0', brief=brief, proposals=P), indent=2, ensure_ascii=False) + '\n')
print('wrote', root / 'bundle.json')
