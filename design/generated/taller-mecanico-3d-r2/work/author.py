"""Authoring source for this bundle only. Run from repository root."""
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
request = json.loads((root / 'work/request.json').read_text())
assert not request['issues']
brief = request['request']['brief']
proposals = []

def section(kind, id, title, **kw):
    return dict(kind=kind, id=id, title=title, span=1, emphasis='secondary', alignment='start') | kw

def note(id, title, body, **kw):
    return section('narrative', id, title, body=body, **kw)

def detail(id, title, pairs, **kw):
    return section('detail', id, title, fields=[dict(label=k,value=v) for k,v in pairs], **kw)

def entries(id, title, pairs, **kw):
    return section('collection', id, title, items=[dict(title=k,summary=v[0],**({'detailTarget':v[1]} if len(v)>1 else {})) for k,*v in pairs], **kw)

def sheet(id, title, fields, **kw):
    return section('form', id, title, fields=[dict(id=k,label=v,type=t,required=False) for k,v,t in fields], **kw)

def propose(id, name, why, cost, layout, cols, ratio, strategy, density, font, colors, focus, sections, narrow, rules):
    order = [s['id'] for s in sections]
    next(s for s in sections if s['id']==focus)['emphasis']='primary'
    proposals.append(dict(schemaVersion='2.0', id=id, briefId=brief['context']['id'], track='focused' if len(proposals)<6 else 'exploratory', name=name, rationale=why, tradeoff=cost, sections=sections, order=order, primaryFocus=focus, composition=dict(layout=layout,columns=cols,ratio=ratio,strategy=strategy,density=density,typography=font,tokens=dict(zip(('background','text','accent'),colors.split()))), responsive=dict(breakpoint=720,narrowOrder=narrow.split()), decisions=[dict(sectionId=k,ruleId=r,rationale=v) for k,r,v in rules]))

propose('parte-abierto','Parte abierto','Se entra escribiendo, como ante un parte de recepción. Una muestra al margen enseña el grado de detalle útil.','Los campos ocupan el espacio que en otras portadas explica primero el trabajo del taller.',
 'split',2,'leading','aligned','compact','system','#f5f8fa #182831 #005886','parte',[
 sheet('parte','Escribe el parte de tu vehículo',[('vehiculo','¿De qué vehículo se trata?','text'),('cambio','¿Qué cambió?','multiline'),('cuando','¿En qué momento lo notas?','text')]),
 detail('muestra','Al margen · un ejemplo',[('Cambio','«Oigo un ruido».'),('Momento','«Al girar».'),('Lo que sigue abierto','No sabemos qué pieza lo causa.')]),
 note('uso','Del parte a la revisión','Una descripción así sirve para plantear la revisión de la dirección o la suspensión, no para encargar una pieza. Si usas estas notas, cópialas antes de salir: aquí no se guardan.',span=2),
 detail('pruebas','Qué puede añadir una prueba',[('Escaneo 3D','Mide la geometría de una zona, por ejemplo después de un golpe.'),('Diagnóstico electrónico','Permite consultar señales y códigos ante un aviso en el tablero.')],span=2)],
 'parte uso muestra pruebas',[('parte','task-priority','Los campos opcionales abren la página; no es necesario saber la causa para completarlos.'),('muestra','truthful-content','Las comillas y la etiqueta de ejemplo separan la muestra de los datos del visitante.')])

propose('tabla-de-lectura','Tabla de lectura','Una tabla pone a la misma altura dos evaluaciones. Se puede recorrer por filas sin aprender el nombre de cada herramienta de antemano.','La tabla necesita desplazamiento horizontal en un panel estrecho.',
 'grid',3,'equal','aligned','compact','mono','#e9f2ef #172e2b #005a4b','tabla',[
 entries('tabla','Qué se mide y qué se lee',[('Escaneo 3D','Medición geométrica.'),('Diagnóstico electrónico','Lectura del sistema.')],span=3,presentation={'type':'comparison','columns':['Qué examina'],'rows':[{'title':'Escaneo 3D','values':['Geometría']},{'title':'Diagnóstico electrónico','values':['Señales electrónicas']}]}),
 note('decision','¿Y la reparación?','Un golpe puede llevar a revisar la carrocería; un aviso, a comprobar el sistema indicado. Ni una medida ni un código bastan para decidir qué reparar.',span=2),
 detail('apunte','Para la consulta',[('Anota','El vehículo y lo que notas.'),('Añade','La zona del golpe o el aviso, si lo recuerdas.')],emphasis='quiet')],
 'tabla apunte decision',[('tabla','truthful-content','El atributo compartido es el objeto de cada evaluación descrito en el encargo; no se añaden rendimientos ni resultados.'),('apunte','adaptive-order','En una columna, la ayuda para la consulta queda junto a la comparación.')])

propose('guion-de-visita','Guion para la visita','A la izquierda queda el asunto de la visita. A la derecha, una entrevista que la persona puede hacer al taller antes de decidir una reparación.','Da la palabra a quien consulta; no intenta responder sin haber visto el vehículo.',
 'split',2,'trailing','aligned','balanced','serif','#faf3e5 #302a23 #85421f','entrevista',[
 detail('margen','Asunto de la visita',[('Vehículo','El que vas a llevar al taller.'),('Motivo','El cambio que notaste, aunque no sepas explicarlo.')],alignment='end',emphasis='quiet'),
 entries('entrevista','Preguntas para el taller',[('¿Qué pieza conviene revisar?','Si hay un ruido al girar, pregunta por la revisión de dirección y suspensión antes de hablar de recambios.'),('¿Para qué serviría esa prueba?','Si hubo un golpe, pregunta qué forma se quiere medir con el escaneo 3D. Si apareció un aviso, pregunta qué señal se quiere consultar con el diagnóstico electrónico.')],presentation={'type':'reading-list'},action={'label':'Anotar mi pregunta','target':'agenda'}),
 note('cierre','Si queda una duda','Pregunta qué falta por comprobar antes de plantear la reparación. No es necesario entender el nombre de una pieza para pedir una explicación.'),
 sheet('agenda','Mi pregunta pendiente',[('pregunta','Lo que quiero aclarar en la visita','text')])],
 'entrevista agenda margen cierre',[('margen','hierarchy','El asunto identifica el caso; el espacio principal pertenece a las preguntas de la persona.'),('agenda','adaptive-order','En móvil se pasa de leer una pregunta a preparar la propia sin recorrer el margen.')])

propose('lectura-del-testigo','Al encenderse un testigo','Un prospecto de lectura continua separa el aviso, la lectura electrónica y la decisión de reparar. No obliga a rellenar campos.','La ayuda empieza por el tablero; la geometría tras un golpe aparece como contraste, no como punto de entrada.',
 'stack',1,'equal','aligned','balanced','serif','#fffaf1 #302724 #843943','pasajes',[
 entries('pasajes','Cómo leer un aviso del tablero',[('El aviso','Identifica el testigo o el mensaje que viste. Si no lo recuerdas con precisión, dilo así.'),('La lectura','El diagnóstico electrónico consulta códigos y señales. Un código orienta qué comprobar; no es el nombre de una reparación.'),('La decisión','La revisión del sistema ayuda a valorar si hay algo que reparar. No hace falta que llegues al taller con una pieza elegida.')],presentation={'type':'reading-list'}),
 detail('bolsillo','Nota de bolsillo',[('Antes de la consulta','Apunta qué aviso viste y en qué momento apareció. Añade el vehículo al que corresponde.')]),
 note('otro','Un golpe plantea otra pregunta','Si te preocupa la forma de una zona de la carrocería, indícala aparte. La geometría puede examinarse mediante escaneo 3D; no aparece en una lectura de códigos.',emphasis='quiet')],
 'pasajes bolsillo otro',[('pasajes','hierarchy','Cada pasaje tiene una sola idea: distinguir el aviso de lo que se puede concluir.'),('bolsillo','task-priority','Una indicación que se puede copiar a mano sustituye a un formulario sin envío.')])

propose('banco-de-oficios','Banco de oficios','Un banco en tres piezas sitúa la medición entre el trabajo mecánico y la lectura del sistema. Cada pieza tiene una función, no un eslogan.','La pieza central pesa más que las otras dos; no indica que todos los vehículos necesiten un escaneo.',
 'grid',4,'equal','aligned','balanced','system','#eef3fa #192943 #264f91','medir',[
 note('revisar','Revisar piezas','Un ruido o un cambio al girar da pie a examinar la dirección o la suspensión.'),
 detail('medir','Medir una forma',[('Dónde','En la zona que preocupa después de un golpe.'),('Con qué fin','El escaneo 3D ayuda a examinar referencias geométricas antes de plantear una reparación de carrocería.')],span=2),
 note('leer','Leer señales','Ante un testigo, el diagnóstico electrónico ayuda a orientar las comprobaciones del sistema. No mide la carrocería.'),
 sheet('pregunta','¿Qué quieres que se revise?',[('motivo','Describe el motivo sin elegir una herramienta','text')],span=4)],
 'leer medir revisar pregunta',[('medir','hierarchy','La pieza central recibe el doble de ancho para explicar el uso del escaneo sin convertirlo en una promesa.'),('leer','adaptive-order','En una columna las dos evaluaciones se leen seguidas para poder distinguirlas.')])

propose('diccionario-de-mostrador','Diccionario de mostrador','Un índice de dos términos abre sus fichas con retorno al término original. Sirve para consultar una duda sin seguir un itinerario fijo.','Las fichas permanecen en la página: el índice mueve el foco, no filtra ni reemplaza el contenido.',
 'grid',3,'equal','offset','balanced','system','#f3f1fa #29243e #5d3b85','indice',[
 entries('indice','Palabras que oirás en el taller',[('Escaneo 3D','Sobre la forma del vehículo.','geometria'),('Diagnóstico electrónico','Sobre las señales de sus sistemas.','electronica')]),
 detail('geometria','Escaneo 3D',[('En otras palabras','Medición de la forma de una zona del vehículo.'),('Pregunta útil','¿Qué zona conviene medir tras el golpe antes de valorar la reparación de carrocería?')],span=2),
 note('consulta','Una pregunta para llevar','Elige el término que te genera dudas. Anota tu vehículo, lo que observaste y la pregunta de la ficha que te sirva. No necesitas pedir ambas pruebas.',emphasis='quiet'),
 detail('electronica','Diagnóstico electrónico',[('En otras palabras','Consulta de códigos o señales de un sistema.'),('Pregunta útil','Además de leer el aviso, ¿qué se necesita comprobar antes de hablar de reparación?')],span=2)],
 'indice geometria electronica consulta',[('indice','accessible-interaction','Cada término enlaza únicamente a la ficha que explica esa misma evaluación.'),('electronica','adaptive-order','En estrecho las dos definiciones quedan contiguas después del índice.')])

propose('anverso-y-reverso','Anverso y reverso','Dos voces se responden en una tarjeta partida: la persona relata un impacto y el taller formula una pregunta. No hay que girar la tarjeta ni activar nada.','El diálogo ocupa el espacio principal y deja los nombres técnicos para la letra que sigue.',
 'split',2,'equal','aligned','spacious','serif','#222d38 #fff5e5 #ffd69a','voz',[
 note('voz','«Aquí fue el golpe».','Anverso · La persona que conduce señala una zona, no una pieza que haya que cambiar.',alignment='center'),
 note('eco','«¿Qué cambió desde entonces?»','Reverso · La pregunta del taller deja sitio para hablar de la forma de la carrocería, de cómo se siente la dirección o de un aviso en el tablero.',alignment='center'),
 detail('letra','Lo que hay detrás de la pregunta',[('La forma','Si preocupa una deformación, el escaneo 3D ayuda a examinar la geometría de la zona.'),('El comportamiento','Si cambió la dirección, conviene describirlo para orientar la revisión mecánica.'),('El aviso','Si se encendió un testigo, la lectura electrónica orienta otras comprobaciones. Por sí sola no decide la reparación.')],span=2),
 note('copia','Lleva las dos caras de tu historia','Apunta dónde ocurrió el golpe y qué notaste después. Si una parte no la recuerdas, déjala abierta.',span=2,alignment='center',emphasis='quiet')],
 'eco voz copia letra',[('eco','adaptive-order','La pregunta abre la lectura estrecha; la cita funciona entonces como una respuesta posible.'),('voz','truthful-content','Son voces ilustrativas para preparar una conversación, no un testimonio ni una reparación documentada.')])

propose('linea-del-tiempo','Antes / durante / después','La consulta se reconstruye como una línea del tiempo: un antecedente breve, el momento que concentra la atención y una observación posterior.','La cronología exige más esfuerzo de memoria; quien no recuerde una etapa puede omitirla.',
 'grid',3,'equal','offset','compact','mono','#f9f1d5 #2e2b21 #6c4512','durante',[
 detail('antes','Antes',[('Antecedente','¿Hubo un golpe o una reparación que recuerdes?')],emphasis='quiet'),
 sheet('durante','Durante el cambio',[('instante','¿Qué ocurre al girar, frenar o circular?','multiline')]),
 detail('despues','Después',[('Al terminar','¿El ruido, la vibración o el aviso siguen ahí?')],emphasis='quiet'),
 entries('interpretar','Para qué sirve reconstruir el momento',[('Si recuerdas un impacto','Se puede valorar la zona de carrocería y examinar su geometría mediante escaneo 3D.'),('Si recuerdas un aviso','El diagnóstico electrónico permite consultar señales del sistema; un aviso no identifica por sí solo la pieza a reparar.'),('Si notas un cambio al conducir','El momento en que ocurre ayuda a orientar la revisión de frenos, dirección o suspensión.')],span=3)],
 'durante antes despues interpretar',[('durante','task-priority','El único campo se reserva al instante que la persona nota; los márgenes son preguntas de apoyo.'),('antes','adaptive-order','En móvil se empieza por lo más fácil de recordar y luego se recupera el contexto temporal.')])

propose('taller-de-edicion','Tacha la conclusión','Un pequeño ejercicio de edición transforma una suposición sobre la avería en una observación útil. Se lee como una corrección, no como una lista de servicios.','El contraste entre las dos frases podría parecer un diagnóstico; se dice expresamente que son ejemplos y se devuelve la decisión a la revisión.',
 'grid',4,'equal','aligned','spacious','system','#21282c #faf4e8 #f6c99a','correccion',[
 detail('borrador','Borrador · ejemplo',[('«Hay que cambiar la suspensión».','Eso es una conclusión. Todavía no sabemos qué pieza necesita atención.')],span=4,emphasis='quiet'),
 note('correccion','Mejor: «El coche vibra al frenar».','La segunda frase conserva lo que se nota y cuándo sucede. El taller puede partir de ahí para revisar frenos o suspensión sin dar por hecha la reparación.',span=3),
 note('marca','Qué conservar','El cambio que notas. El momento en que aparece. Lo que no sabes también cuenta.',emphasis='quiet'),
 sheet('reescritura','Reescribe tu propia frase',[('version','En mi vehículo noto… cuando…','text')],span=2),
 detail('matices','Si quieres añadir contexto',[('Golpe','Indica la zona. El escaneo 3D puede ayudar a examinar su geometría.'),('Testigo','Describe el aviso. El diagnóstico electrónico lee códigos y señales, no la forma de la carrocería.')],span=2)],
 'borrador correccion reescritura marca matices',[('correccion','hierarchy','La corrección recibe el peso visual, no la conclusión que se quiere evitar.'),('reescritura','adaptive-order','En una columna se puede ensayar la nueva frase inmediatamente después de leer el ejemplo.')])

bundle = dict(schemaVersion='2.0', brief=brief, proposals=proposals)
with (root/'bundle.json').open('x',encoding='utf-8') as target:
    json.dump(bundle,target,ensure_ascii=False,indent=2)
    target.write('\n')
