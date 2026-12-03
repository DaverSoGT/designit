"""Invented brief and master content for Casa Ferrer · Madrugada (everything is fictional).

Source of truth for the copy of the nine structured proposals (see build.py). Spanish, rioplatense voice.
Every string is at most 500 characters (the schema limit); build.py asserts it.
"""

PROJECT_ID = 'casa-ferrer-madrugada'

# ---------------------------------------------------------------- brief context
PROVIDED = [
    ('1938', 'Año en que Anselmo Ferrer abre la barbería de Barracas'),
    ('212', 'Pruebas hasta la fórmula final'),
    ('14 meses', 'De formulación'),
    ('13', 'Notas en la pirámide'),
    ('7 caras', 'Del frasco'),
    ('12 h', 'Duración estimada sobre la piel seca'),
    ('1.938', 'Frascos numerados del Extrait'),
    ('U$S 118', 'Eau de Parfum de 50 ml'),
    ('62 %', 'Menos vidrio al recargar'),
    ('3', 'Boutiques'),
    ('45 min', 'Consulta olfativa'),
    ('14', 'Caracteres de grabado'),
    ('180', 'Lugares en la noche de lanzamiento'),
    ('6 semanas', 'De maceración'),
    ('40', 'Voluntarios en la prueba de piel'),
    ('Versión 117', 'Fórmula aprobada'),
]
IDX = {label: i for i, (_, label) in enumerate(PROVIDED)}

BRIEF = {
    'id': PROJECT_ID,
    'projectName': 'Casa Ferrer · Madrugada',
    'description': (
        'Landing de lanzamiento de Madrugada, el primer perfume de hombre de Casa Ferrer, una perfumería-barbería ficticia de '
        'Barracas (Buenos Aires) con boutiques en Barracas, Palermo y Montevideo. La página cuenta la casa, la fragancia, sus '
        'notas y su origen, el frasco, los formatos y precios, los servicios, la noche de lanzamiento, las voces, las preguntas y cómo visitarla.'
    ),
    'clientRequests': [
        'Hacer una landing page atractiva e innovadora para una nueva fragancia y perfumería para hombre, con un brief extenso y toda la información inventada.',
        'Que se sienta como entrar a la casa a las tres de la mañana, no como el catálogo de una perfumería.',
        'Que alguien que no sabe de perfumes entienda la pirámide olfativa sin vocabulario técnico.',
        'Mostrar el origen de cada ingrediente con orgullo, sin exagerar y sin promesas imposibles.',
        'Que formatos, precios y servicios se vean enteros, sin tener que escribir para preguntarlos.',
        'Que se pueda reservar una consulta olfativa y un lugar en la noche de lanzamiento desde la misma página.',
        'Que el frasco y la casa se muestren dibujados, sin fotos de producto ni de modelos.',
    ],
    'projectNeeds': [
        'Presentar Madrugada, su concepto y cómo cambia sobre la piel desde que se rocía hasta el día siguiente.',
        'Explicar la pirámide olfativa de trece notas, con origen y duración de cada una, en lenguaje llano.',
        'Contar de dónde viene cada ingrediente y cómo se compra (cooperativas, cosechas, un acorde sin tala).',
        'Presentar a la perfumista Elena Quiroga y el proceso de 14 meses y 212 pruebas hasta la fórmula 117.',
        'Mostrar el frasco (siete caras, latón, imán), el estuche y la recarga, con medidas y materiales.',
        'Listar formatos, contenidos y precios en una sola moneda (dólares estadounidenses) y qué incluye cada uno.',
        'Presentar los servicios de las boutiques: consulta olfativa, grabado, recarga, afeitado, mezcla a medida, regalo y muestras.',
        'Presentar las tres boutiques (Barracas, Palermo y Montevideo) con dirección, horarios y teléfonos.',
        'Anunciar la Noche de Madrugada del 13 de marzo de 2027, con programa hora por hora y la edición Extrait Nº 1938.',
        'Mostrar opiniones y citas de prensa claramente ficticias, sin presentarlas como evidencia.',
        'Responder las preguntas frecuentes y explicar el cuidado del perfume y las prácticas de sustentabilidad.',
        'Contar la historia de Casa Ferrer, de la barbería de 1938 al laboratorio de hoy, y quiénes la hacen.',
        'Cerrar con contacto y formas de reservar, y con un único aviso de que todo es ficticio.',
    ],
    'audience': [
        'Hombres de 25 a 55 años que ya usan perfume y quieren algo distinto de lo que se ve en cualquier perfumería.',
        'Quienes empiezan a usar perfume y no conocen el vocabulario (notas, acorde, extrait).',
        'Personas que compran un regalo para un hombre y necesitan elegir sin conocer sus gustos.',
        'Aficionados a la perfumería que quieren saber origen, fórmula, concentración y precio antes de comprar.',
        'Vecinos de Barracas, Palermo y Ciudad Vieja que ya conocen la casa y quieren ir a la boutique o a la noche de lanzamiento.',
    ],
    'tasks': [
        'Entender qué es Madrugada y a qué huele, sin saber de perfumes',
        'Leer las trece notas y saber cuáles se sienten al principio, a la hora y al final',
        'Saber de dónde viene cada ingrediente',
        'Conocer a Elena Quiroga y cómo se hizo la fórmula',
        'Ver el frasco, sus materiales y la recarga',
        'Elegir un formato y saber cuánto cuesta (U$S)',
        'Elegir un servicio: consulta, grabado, recarga, afeitado o mezcla a medida',
        'Encontrar la boutique más cercana, su horario y su teléfono',
        'Reservar un lugar en la Noche de Madrugada',
        'Pedir una consulta olfativa o el set de descubrimiento',
        'Resolver una duda en las preguntas frecuentes',
        'Saber cómo cuidar y recargar el frasco',
    ],
    'entities': [
        'Casa Ferrer', 'Madrugada (Eau de Parfum)', 'Extrait Nº 1938', 'Colonia Ferrer 1938', 'Nota de salida',
        'Nota de corazón', 'Nota de fondo', 'Acorde', 'Ingrediente', 'Origen', 'Productor o cooperativa',
        'Fórmula (versión 117)', 'Prueba', 'Perfumista', 'Frasco', 'Estuche', 'Recarga (cápsula)', 'Formato',
        'Precio (U$S)', 'Set de descubrimiento', 'Servicio', 'Boutique', 'Noche de Madrugada', 'Programa',
        'Opinión (ficticia)', 'Cita de prensa (ficticia)', 'Pregunta frecuente', 'Reserva',
    ],
    'views': [
        'Portada con titular y cifras de la casa',
        'Fragancia: concepto, momentos y pirámide de notas',
        'Origen y elaboración',
        'Frasco, formatos y precios',
        'Boutiques, servicios y reserva',
        'Noche de lanzamiento, voces y preguntas',
    ],
    'constraints': [
        'Todo el texto en español rioplatense. Casa Ferrer, Madrugada, las personas, las boutiques, las direcciones, los teléfonos, los precios, las fechas, las citas y las cifras son ficticios: se avisa una sola vez por propuesta (sección Aviso), no en cada bloque.',
        'Se admiten ilustraciones y gráficos dibujados por código (SVG, CSS, canvas); no hay fotografías, imágenes generadas por modelo ni recursos externos. Los dibujos ilustran y no son fotos del frasco real.',
        'Las opiniones de clientes y las citas de prensa son inventadas y se marcan como ficticias junto a cada una.',
        'Todos los precios están en una sola moneda, dólares estadounidenses (U$S), y son ficticios.',
        'Las afirmaciones sobre la piel (duración, alérgenos, cuidado) son ilustrativas; no hay promesas médicas ni de resultados.',
        'La página es extensa: tiene que ser navegable, con secciones claras, un modo de saltar entre ellas y detalle bajo demanda donde un bloque sea largo.',
        'Sin métricas de ventas, premios ni certificaciones reales: las cifras de la casa son ilustrativas y se identifican como tales.',
        'Cada propuesta cuenta el mismo contenido con otra estructura; ninguna agrega hechos que no estén en el brief.',
    ],
    'successGoals': [
        'Quien llega entiende en la primera pantalla que Madrugada es un perfume de hombre de una casa de barbería de 1938.',
        'Quien no sabe de perfumes puede explicar con sus palabras cómo cambia Madrugada durante el día.',
        'Quien quiere comprar sabe qué formato elegir y cuánto cuesta sin salir de la página.',
        'Quien quiere ir sabe a qué boutique, a qué hora y cómo reservar una consulta o un lugar en la noche de lanzamiento.',
        'Quien duda encuentra su pregunta en las preguntas frecuentes o en el cuidado del perfume.',
        'La página larga se puede recorrer: nadie se pierde entre las secciones y siempre puede saltar a la que busca.',
    ],
    'providedContent': [{'text': text, 'provenance': 'illustrative'} for text, _ in PROVIDED],
}


def item(title, summary):
    return {'title': title, 'summary': summary}


# ---------------------------------------------------------------- master content
PORTADA_H1 = 'Madrugada. El perfume de la hora en que la ciudad se calla.'
PORTADA = (
    'Un perfume de hombre que huele a las tres de la mañana en la costanera: río frío, piedra mojada, cuero de asiento y una hoja '
    'de tabaco que se apagó hace un rato. Lo hizo Casa Ferrer, la barbería de Barracas que mezcla colonias desde 1938.'
)
CONCEPTO = (
    'Madrugada no huele a salida de boliche: huele a la hora que sigue. La ciudad ya se calló, el río está frío y alguien vuelve '
    'caminando o sale a trabajar. Es fresco por arriba, oscuro por abajo, con cuero y tabaco sin humo de cenicero.'
)
PARA_QUIEN = (
    'Está hecho para quien se pone perfume para sí mismo: el que vuelve de noche y el que sale antes de que amanezca. No tiene edad, '
    'ni traje, ni estación: se siente más en abril y en octubre, y aguanta el calor de enero sin empalagar.'
)
EDICION = (
    'Extrait Nº 1938: una edición de 1.938 frascos numerados, uno por cada número que la casa lleva en la puerta. Los números del 1 al 100 '
    'se entregan en la noche de lanzamiento, ya reservados; el resto se reserva en las boutiques, en orden de llegada.'
)
AVISO = (
    'Casa Ferrer, Madrugada, las personas, las boutiques, las direcciones, los teléfonos, los precios, las fechas, las opiniones, las citas de '
    'prensa y las cifras de esta página son ficticios. Los dibujos ilustran y no son fotos de un frasco real.'
)

HISTORIA = [
    item('1938 · La barbería de Iriarte', 'Anselmo Ferrer abre una barbería de tres sillones en Barracas y mezcla en la trastienda su propia colonia: alcohol de caña, bergamota y laurel. Se vende en frasquitos de 60 ml y la gente la pide por el olor del local.'),
    item('1951 · Colonia Ferrer Nº 1', 'La mezcla de la trastienda se vuelve fórmula escrita y etiqueta. Es el primer perfume de la casa y sigue en el catálogo: se hizo para cuello recién afeitado, no para salir a la noche.'),
    item('1967 · Una vidriera en Defensa', 'Rodolfo, el hijo de Anselmo, lleva la colonia a una vidriera de la calle Defensa y a tres farmacias de barrio. Es la primera vez que Casa Ferrer se huele fuera de Barracas.'),
    item('1983 · La sudestada', 'Una sudestada inunda el laboratorio de la trastienda y se pierden los cuadernos de fórmulas. La colonia se rehace de memoria, en la cocina de la familia, durante un año entero.'),
    item('2009 · Vuelve Renata', 'Renata Ferrer, nieta de Anselmo, regresa de dos años de estudio de perfumería en Grasse y reabre el laboratorio en el fondo de la barbería, con una mesa de acero y doce frascos de muestra.'),
    item('2016 · Colonias de barbero', 'Sale la primera línea propia: tres colonias frescas de barbero (cítrica, de lavanda y de laurel) y el bálsamo para después de afeitar. Siguen a la venta en las tres boutiques.'),
    item('2023 · Llega Elena', 'Elena Quiroga, maestra perfumista con veinte años de oficio, se suma a la casa. El primer pedido de Renata cabe en una línea: «un perfume para la hora en que la ciudad se calla».'),
    item('2025 · Versión 117', 'Después de 14 meses y 212 pruebas, Elena aprueba la fórmula 117. El concentrado macera seis semanas más antes de que exista un solo frasco.'),
    item('2027 · Noche de Madrugada', 'El sábado 13 de marzo la casa abre de noche, de las 21 a las 3, para presentar el perfume. Es el primer lanzamiento de Casa Ferrer que se huele a la hora para la que fue hecho.'),
]

GENTE = [
    item('Anselmo Ferrer (1908–1979) · fundador', 'Barbero y mezclador de colonias. Decía que un perfume de hombre tiene que oler a algo que se hizo y no a algo que quiere parecer.'),
    item('Rodolfo Ferrer (1936–2011) · segunda generación', 'Llevó la colonia a las vidrieras y escribió a mano los cuadernos de fórmulas. Los que se salvaron de la sudestada están hoy en una vitrina de la casa de Barracas.'),
    item('Renata Ferrer · dirección creativa', 'Nieta de Anselmo. Pidió Madrugada, eligió el frasco y escribe cada texto de la casa. Atiende las tardes de sábado en Barracas y se acuerda de cómo te llamás.'),
    item('Elena Quiroga · maestra perfumista', 'Formada en Grasse, vive en Buenos Aires desde 2019. Hizo Madrugada: 212 pruebas y trece notas. Huele cada lote antes de que salga de la casa.'),
    item('Tomás Ibáñez · maestro barbero', 'Jefe de la boutique de Barracas, lleva 18 años en la casa. Afeita con colonia vieja y es el que te dice, con paciencia, cuántas pulsaciones son demasiadas.'),
    item('Sofía Ledesma · consultora olfativa', 'Hace las consultas de la boutique de Ciudad Vieja, en Montevideo. Te hace oler seis cosas, no sesenta, y te manda a casa con dos muestras.'),
]

MOMENTOS = [
    item('En el frasco · antes de rociar', 'Cítrico y frío, con un golpe de pimienta de molle. Es el único momento en que Madrugada se parece a una colonia.'),
    item('Los primeros diez minutos', 'La mandarina verde y la bergamota salen primero y se van rápido. Queda la piedra mojada: ese olor a lluvia sobre el cordón que no sabés de dónde viene.'),
    item('A la hora', 'El vetiver, el iris y la hoja de tabaco ocupan el centro. Es seco, terroso, un poco polvoroso. Acá se decide si te gusta.'),
    item('A las cuatro horas', 'Aparecen el cuero de montura y el cedro. Se acerca a la piel y se vuelve íntimo: lo huele quien se te acerca, no quien pasa.'),
    item('Al día siguiente', 'En la camisa queda la base: haba tonka, ámbar y un resto de quebracho. Hay clientes que reconocen su campera por el olor.'),
]

# note, description, [etapa, familia, origen, se siente]
PIRAMIDE = [
    ('Mandarina verde', 'Cítrica y jugosa, con un costado amargo de hoja. Abre el perfume en los primeros minutos.', ['Salida', 'Cítrica', 'Concordia, Entre Ríos', '0–15 min']),
    ('Bergamota de Calabria', 'La más fina de las frutas ácidas, con algo de flor. Le da brillo a la mandarina.', ['Salida', 'Cítrica', 'Calabria, Italia', '0–20 min']),
    ('Pimienta de molle', 'Picante y aromática, con algo de resina. Es la baya rosada del árbol molle, que crece en las sierras.', ['Salida', 'Especiada', 'Sierras de Córdoba', '0–30 min']),
    ('Lluvia sobre piedra', 'Acorde de composición propia: el olor de la lluvia que cae sobre cemento seco. Mineral, frío, apenas dulce.', ['Salida a corazón', 'Mineral', 'Laboratorio de la casa, Barracas', '10 min–2 h']),
    ('Vetiver de Haití', 'Raíz terrosa, verde y un poco ahumada. Es el eje del perfume y lo que hace que dure.', ['Corazón', 'Terrosa', 'Les Cayes, Haití', '1–6 h']),
    ('Iris pallida', 'Polvo de raíz y cierta frialdad, como un lápiz labial de otra época. Suaviza el vetiver.', ['Corazón', 'Polvorienta', 'Florencia, Italia', '1–6 h']),
    ('Hoja de tabaco', 'Tabaco curado sin humo: hoja seca, heno y miel oscura. No huele a cigarrillo.', ['Corazón', 'Tabacosa', 'Salta', '1–8 h']),
    ('Cuero de montura', 'Acorde de abedul y quinolina: cuero de asiento y de montura, ni nuevo ni gastado.', ['Corazón a fondo', 'Cuero', 'Acorde armado en Grasse', '2–10 h']),
    ('Cedro de Virginia', 'Madera seca, como un lápiz recién sacado de punta. Ordena el fondo.', ['Fondo', 'Amaderada', 'Virginia, Estados Unidos', '4–12 h']),
    ('Quebracho', 'Acorde de la madera roja del Chaco: tánico, seco, con un recuerdo de humo. Se reconstruye sin talar un solo árbol.', ['Fondo', 'Amaderada y tánica', 'Acorde de laboratorio, sin tala', '4–12 h']),
    ('Haba tonka', 'Almendra, vainilla seca y heno. Pone calidez sin dulzor.', ['Fondo', 'Seca y cálida', 'Pará, Brasil', '5 h–1 día']),
    ('Ámbar y almizcle blanco', 'Piel limpia y tibia, apenas salada. Es lo que queda en la camisa.', ['Fondo', 'Ambarada', 'Síntesis, Grasse', '6 h–1 día']),
    ('Musgo de roble', 'Bosque húmedo y corteza. Da el cierre oscuro del perfume.', ['Fondo', 'Musgosa', 'Macizo Central, Francia', '6 h–1 día']),
]
PIRAMIDE_COLS = ['Etapa', 'Familia', 'Origen', 'Se siente']

# title, summary, [origen, cuándo, cómo se consigue]
ORIGEN = [
    ('Concordia, Entre Ríos · mandarina verde', 'La familia Peralta cosecha en abril, cuando la cáscara todavía tiene verde. Se prensa en frío dentro de las 48 horas, para que el aceite no se cocine. Casa Ferrer compra la cosecha de 40 hileras.', ['Concordia, Entre Ríos', 'Abril', 'Prensado en frío, 48 h']),
    ('Les Cayes, Haití · vetiver', 'Una cooperativa de 120 familias deja la raíz 18 meses en la tierra y la destila 14 horas. Casa Ferrer paga por adelantado, antes de la cosecha, para que el precio no dependa del mercado.', ['Les Cayes, Haití', 'Cosecha a los 18 meses', 'Destilación de 14 h']),
    ('Sierras de Córdoba · pimienta de molle', 'Se recolecta a mano en febrero, rama por rama. Es un árbol de acá, el mismo molle de las plazas y las rutas de montaña, que nadie había usado en un perfume de hombre.', ['Sierras de Córdoba', 'Febrero', 'Recolección a mano']),
    ('Salta · hoja de tabaco', 'Hoja curada al aire durante 60 días en un galpón de adobe. El absoluto se extrae en Grasse, pero la hoja viaja entera hasta allá.', ['Salta', 'Cura de 60 días', 'Absoluto, extraído en Grasse']),
    ('Barracas · lluvia sobre piedra', 'Elena armó este acorde en 31 pruebas, con moléculas minerales y una gota de mandarina verde. Es la única nota que no sale de un ingrediente natural.', ['Laboratorio de la casa', 'Todo el año', 'Acorde de síntesis, 31 pruebas']),
    ('El Chaco · quebracho', 'El árbol tarda 200 años en crecer, así que Casa Ferrer no lo tala: el acorde se reconstruye en el laboratorio con moléculas de síntesis y un poco de aserrín de descarte de una carpintería.', ['Acorde de laboratorio', 'Todo el año', 'Reconstrucción, sin tala']),
    ('Tucumán · alcohol de caña', 'El alcohol de 96° es de caña de azúcar tucumana y no de maíz importado. Es más neutro y deja que las notas se abran sin que el alcohol se huela.', ['Tucumán', 'Zafra de invierno', 'Destilería de alcohol de caña']),
]
ORIGEN_COLS = ['Dónde', 'Cuándo', 'Cómo se consigue']

ELABORACION = [
    item('El pedido', 'Renata le pidió a Elena una sola cosa: oler la hora en que la ciudad se calla. No hubo lista de notas ni de perfumes de referencia.'),
    item('Doscientas doce pruebas', 'Elena mojó tiras de papel durante catorce meses, cambiando un gramo por vez. Las primeras cincuenta pruebas fueron todas cítricas y todas descartadas.'),
    item('La semana de la lluvia', 'Para el acorde de lluvia sobre piedra salió a oler cordones mojados con cuatro frascos de muestra. Tardó treinta y una pruebas en dar con el olor que recordaba.'),
    item('Cuero sin sillón', 'El cuero se hizo sin cuero de verdad: abedul, quinolina y una gota de tabaco. Elena descartó una versión que olía a tapizado de auto nuevo.'),
    item('Maceración de seis semanas', 'El concentrado reposa seis semanas en un tanque de acero a oscuras, con el alcohol, a 14 °C. Cada semana Elena lo huele y anota.'),
    item('Reposo en frío', 'Antes del llenado, 14 días a 4 °C y un filtrado. Es lo que le da nitidez a la salida.'),
    item('Prueba de piel', 'Cuarenta voluntarios de la casa lo usaron una semana, en tres climas. Lo que se ajustó: menos pimienta y más haba tonka.'),
    item('Versión 117', 'La fórmula 117 se firma en un cuaderno de tapa dura, como los de Rodolfo. Es la que se llena hoy en los frascos.'),
]

FRASCO = [
    ('Vidrio', 'Ámbar humo, soplado y cortado en siete caras, una por cada hora entre las 22 y las 5.'),
    ('Tapa', 'Latón cepillado con baño de níquel negro y un imán interno que la cierra con un clic.'),
    ('Peso', '310 g el de 50 ml y 380 g el de 100 ml: tiene que sentirse en la mano.'),
    ('Atomizador', 'Bomba de 0,07 ml por pulsación. Spray fino, sin gota.'),
    ('Etiqueta', 'Papel de algodón con relieve seco y el número de lote escrito a mano.'),
    ('Base', 'Grabada a láser con el número de serie; en el Extrait, con el número de la edición.'),
    ('Estuche', 'Cartón gris entelado en lino negro, cinta de lino y un sobre con la historia del perfume.'),
    ('Medidas', '12,4 cm de alto y 5,1 cm de ancho el de 50 ml; 14,8 cm de alto el de 100 ml.'),
    ('Diseño', 'Estudio Taller Pampa, de Bruno Salvatierra, con dirección de Renata Ferrer.'),
    ('Hecho en', 'Vidrio de la Vidriería Hurlingham, latón de un taller de Barracas, estuches armados en la casa.'),
]
ELEMENTOS = [
    item('Siete caras', 'Cada cara corresponde a una hora de la noche, de las 22 a las 5. Además de lindo, el corte da donde apoyar el pulgar con la mano mojada.'),
    item('El peso', 'Un perfume de hombre que pesa como un buen reloj: 310 g con el frasco lleno. No se te cae del botiquín por una vibración.'),
    item('El clic del imán', 'La tapa de latón se cierra sola con un clic seco. Es el sonido de la casa: se oye en la boutique cada vez que alguien lo prueba.'),
    item('La etiqueta escrita', 'El número de lote lo escribe una persona de la casa, a mano, con birome negra. No hay dos iguales.'),
    item('La caja que se guarda', 'El estuche entelado está pensado para quedarse: guarda el frasco, el atomizador de viaje y el sobre con la historia.'),
    item('Recarga sin tirar el frasco', 'En las boutiques se vuelve a llenar con una cápsula de aluminio sellada. Usa un 62 % menos de vidrio que comprar un frasco nuevo.'),
]

# title, summary, [contenido, precio, qué incluye, dónde]
FORMATOS = [
    ('Madrugada · Eau de Parfum 50 ml', 'El formato de todos los días y el primero que se llevan quienes ya lo probaron en el set.', ['50 ml', 'U$S 118', 'Frasco, estuche y sobre con la historia', 'Boutiques y página']),
    ('Madrugada · Eau de Parfum 100 ml', 'Para quien ya sabe que lo va a usar. Trae un atomizador de viaje para no cargar con el frasco.', ['100 ml', 'U$S 172', 'Frasco, estuche y atomizador de viaje de 10 ml', 'Boutiques y página']),
    ('Recarga · cápsula de 100 ml', 'Para volver a llenar un frasco de la casa. Se hace en la estación de recarga, en diez minutos.', ['100 ml', 'U$S 142', 'Cápsula de aluminio sellada y recarga del frasco', 'Estaciones de recarga de las boutiques']),
    ('Extrait Nº 1938 · edición numerada', 'Más concentrado, más oscuro y más quieto. Solo 1.938 frascos, cada uno con su número grabado en la base.', ['30 ml', 'U$S 265', 'Frasco numerado, estuche de madera de paraíso, grabado incluido', 'Barracas y lista de reserva']),
    ('Set de descubrimiento', 'Tres muestras para probar en tu piel antes de elegir. Se descuenta de la primera compra de un frasco.', ['3 × 5 ml', 'U$S 38', 'Madrugada EDP, Extrait y Colonia Ferrer 1938', 'Boutiques y página']),
    ('Atomizador de viaje', 'Un frasco de aluminio recargable para el bolso o la valija. Se llena desde cualquier frasco de la casa.', ['10 ml', 'U$S 34', 'Atomizador recargable de aluminio', 'Boutiques y página']),
    ('Bálsamo para después de afeitar', 'Calma la cara y deja un recuerdo de Madrugada. No lleva alcohol.', ['100 ml', 'U$S 46', 'Frasco de vidrio y tapa de latón', 'Boutiques y página']),
    ('Jabón de barbero', 'Para brocha: espuma densa y olor a laurel y bergamota, como el de la barbería de 1938.', ['90 g', 'U$S 18', 'Barra de jabón en caja de cartón', 'Boutiques y página']),
]
FORMATOS_COLS = ['Contenido', 'Precio', 'Qué incluye', 'Dónde']

# title, summary, [duración, costo, dónde]
SERVICIOS = [
    ('Consulta olfativa', 'Te hacemos oler seis perfumes, no sesenta. Elegís dos y te los llevás de muestra. Hay que sacar turno.', ['45 min', 'Sin costo', 'Las tres boutiques']),
    ('Grabado del frasco', 'Hasta 14 caracteres en la base: un nombre, una fecha, un número. Se hace en el día o a las 24 horas.', ['24 h', 'Sin costo', 'Las tres boutiques']),
    ('Recarga', 'Volvés con tu frasco y lo llenamos en la estación de recarga. Cuesta lo mismo que la cápsula de 100 ml.', ['10 min', 'U$S 142', 'Las tres boutiques']),
    ('Afeitado con colonia', 'El servicio de la barbería original, con Tomás: toalla caliente, navaja y la colonia de la casa al final.', ['40 min', 'U$S 22', 'Barracas']),
    ('Mezcla a medida «Tu Nº»', 'Tres sesiones con Elena para armar un perfume propio de 50 ml, con tu número en la base. Se entrega a las seis semanas.', ['3 sesiones, 6 semanas', 'U$S 640', 'Barracas y Montevideo']),
    ('Regalo con nota manuscrita', 'Envolvemos con cinta de lino y escribimos la nota que nos dictes, con la letra de la casa.', ['5 min', 'Sin costo', 'Boutiques y página']),
    ('Muestras a domicilio', 'Te mandamos el set de descubrimiento sin costo de envío a CABA, Gran Buenos Aires y Montevideo.', ['3 a 5 días', 'Sin costo de envío', 'Página']),
    ('Revisión del atomizador', 'Limpiamos y probamos la bomba de tu frasco. Si falla dentro del año, la cambiamos.', ['10 min', 'Sin costo', 'Las tres boutiques']),
]
SERVICIOS_COLS = ['Duración', 'Costo', 'Dónde']

BOUTIQUES = [
    {
        'name': 'Casa Barracas · la casa madre',
        'campos': [
            ('Dirección', 'Iriarte 2045, Barracas, Ciudad de Buenos Aires. Puerta verde con el número 1938 en bronce.'),
            ('Horario', 'Martes a sábado de 10 a 20; viernes hasta las 22. Domingo y lunes cerrado.'),
            ('Teléfono', '(011) 5550-0147'),
            ('Qué tiene', 'Barbería, laboratorio a la vista, estación de recarga, grabado, consulta olfativa y reserva del Extrait Nº 1938.'),
        ],
        'resumen': 'Iriarte 2045, Barracas. Martes a sábado de 10 a 20, viernes hasta las 22. Tel. (011) 5550-0147. Barbería, laboratorio a la vista, recarga, grabado, consulta y Extrait.',
    },
    {
        'name': 'Boutique Palermo',
        'campos': [
            ('Dirección', 'Gorriti 5280, Palermo, Ciudad de Buenos Aires.'),
            ('Horario', 'Lunes a sábado de 11 a 20; domingo de 13 a 19.'),
            ('Teléfono', '(011) 5550-0151'),
            ('Qué tiene', 'Consulta olfativa, grabado, estación de recarga y todos los formatos de Madrugada.'),
        ],
        'resumen': 'Gorriti 5280, Palermo. Lunes a sábado de 11 a 20, domingo de 13 a 19. Tel. (011) 5550-0151. Consulta, grabado, recarga y todos los formatos.',
    },
    {
        'name': 'Boutique Montevideo',
        'campos': [
            ('Dirección', 'Sarandí 612, Ciudad Vieja, Montevideo.'),
            ('Horario', 'Martes a sábado de 11 a 19.'),
            ('Teléfono', '+598 2555 0136'),
            ('Qué tiene', 'Consulta olfativa con Sofía, grabado en 48 horas, recarga y mezcla a medida.'),
        ],
        'resumen': 'Sarandí 612, Ciudad Vieja. Martes a sábado de 11 a 19. Tel. +598 2555 0136. Consulta con Sofía, grabado en 48 horas, recarga y mezcla a medida.',
    },
]

LANZAMIENTO = (
    'La Noche de Madrugada es el sábado 13 de marzo de 2027, de las 21 a las 3, en la casa de Barracas. La entrada es libre con reserva y hay 180 lugares. '
    'Es la primera vez que la casa abre de noche, a la hora para la que el perfume fue hecho.'
)
EVENTO = [
    ('Fecha', 'Sábado 13 de marzo de 2027.'),
    ('Horario', 'De 21 a 3 de la mañana.'),
    ('Lugar', 'Casa Barracas, Iriarte 2045.'),
    ('Entrada', 'Libre con reserva previa. Hay 180 lugares.'),
    ('Cómo llegar', 'Los colectivos 25 y 45 paran a una cuadra. La casa no tiene estacionamiento propio.'),
    ('Accesibilidad', 'Rampa en la entrada y baño adaptado en planta baja.'),
    ('Vestimenta', 'Sin código: venite como volverías a casa.'),
]
PROGRAMA = [
    item('21:00 · Se abre la puerta', 'Se abren el patio y la barbería. Hay vermut de la casa, agua con gas y limón.'),
    item('21:30 · Recorrida del laboratorio', 'Elena muestra la mesa de acero y los tanques, en grupos de 15 personas.'),
    item('22:30 · Presentación de Madrugada', 'Renata y Elena huelen el perfume en vivo, nota por nota, con trece tiras de papel.'),
    item('23:30 · Afeitados de medianoche', 'Tomás afeita en los tres sillones originales, por orden de llegada.'),
    item('00:00 · Trío Costanera', 'Un trío de jazz toca en el patio hasta la una de la mañana.'),
    item('01:00 · Consulta olfativa exprés', 'Diez minutos con Renata o con Elena para elegir entre Madrugada y el set de descubrimiento.'),
    item('02:00 · Se entregan los números', 'Se entregan los 100 primeros Extrait Nº 1938, ya reservados, con su grabado.'),
    item('03:00 · Se camina hasta el río', 'Se cierra la puerta y se sale en grupo a la costanera, donde se rocía el primer Madrugada al aire libre.'),
]

VOCES = [
    item('Gonzalo T., arquitecto · opinión ficticia', '«Lo probé en la consulta y me quedé con el olor a lluvia en la muñeca todo el viaje a casa. No sabía que quería eso.»'),
    item('Marcos D., cocinero · opinión ficticia', '«No huele a nada que ya conozca. El primer día pensé que era raro; al tercero no me lo quería lavar.»'),
    item('Ismael P., chofer de colectivo · opinión ficticia', '«Me lo puse a las cuatro de la mañana para salir a laburar y llegó al mediodía. A mis compañeros les gustó y eso que son duros.»'),
    item('Federico R., profesor de física · opinión ficticia', '«Lo que más me gusta es que no grita. Se acerca de a poco y el que se acerca lo encuentra.»'),
    item('Joaquín S., traductor · opinión ficticia', '«Compré la recarga y el frasco ya está en mi escritorio: es lindo de mirar, no solo de usar.»'),
    item('Nicolás V., músico · opinión ficticia', '«Me grabaron mi apellido en la base. Parece poco, pero lo uso distinto desde entonces.»'),
]
PRENSA = [
    item('Cuaderno de Fragancias · cita de prensa ficticia', '«Un perfume que le debe más a la barbería que a la publicidad.»'),
    item('Revista Nota Alta · cita de prensa ficticia', '«El acorde de lluvia sobre piedra es lo más original que se huele hoy en una perfumería de acá.»'),
    item('El Boletín del Perfume · cita de prensa ficticia', '«Fresco arriba, oscuro abajo y sin gritar.»'),
    item('Gaceta de la Costanera · cita de prensa ficticia', '«El frasco pesa como un buen reloj y suena como una buena puerta.»'),
]

FAQ = [
    item('¿Cuánto dura sobre la piel?', 'En piel seca, hasta 12 horas en la prueba interna de la casa; en piel muy seca, algo menos. Rociá donde sientas el pulso: cuello, muñecas y pecho.'),
    item('¿Para qué momento y estación es?', 'Se siente más en otoño y primavera y de noche, pero aguanta el calor de verano sin empalagar. No es un perfume de oficina ni de boliche: es de todas las horas.'),
    item('¿Es solo para hombres?', 'Está pensado para hombre, pero no tiene dueño: lo que cambia es cómo huele sobre cada piel. Si te gusta, es tuyo.'),
    item('¿Cuántas pulsaciones me pongo?', 'Dos o tres: cuello, pecho y nuca. Con más se vuelve nube, y la gracia de Madrugada es que lo huele quien se acerca.'),
    item('¿Tiene alérgenos?', 'Declara los alérgenos que exige la norma. Si tenés piel sensible, pedí el set de descubrimiento y probalo 48 horas en el antebrazo antes de comprar.'),
    item('¿Se prueba en animales?', 'No. La fórmula 117 no se prueba en animales ni contiene ingredientes de origen animal. La prueba de piel la hicieron 40 voluntarios de la casa.'),
    item('¿Cómo funciona la recarga?', 'Llevás tu frasco a cualquier boutique y lo llenamos en la estación con una cápsula de 100 ml. Te llevás la cápsula vacía para que la devolvamos al proveedor.'),
    item('¿Puedo grabar el frasco?', 'Sí, hasta 14 caracteres y sin costo. En Barracas y Palermo se hace en el día; en Montevideo, en 48 horas.'),
    item('¿Hacen envíos?', 'A todo el país en 3 a 6 días hábiles y a Montevideo en 5 a 8. El envío no tiene costo desde U$S 150 de compra.'),
    item('¿Puedo devolverlo?', 'Dentro de los 30 días si el frasco está sin abrir. Si ya lo abriste, lo cambiamos por otro formato en la boutique.'),
    item('¿Y si no me gusta?', 'Por eso existe el set de descubrimiento: lo probás en tu piel y el precio se descuenta de tu primera compra. Una consulta olfativa también sirve.'),
    item('¿Cuándo sale?', 'Se presenta la noche del 13 de marzo de 2027 y desde el lunes siguiente está en las boutiques y en la página.'),
]
CUIDADO = [
    item('Guardalo en su estuche', 'La luz y el calor lo cansan. En el estuche y en un cajón fresco, un frasco dura años sin perder nitidez.'),
    item('Lejos del baño', 'La humedad y los cambios de temperatura estropean el perfume. No lo dejes sobre la bacha ni cerca de la ducha.'),
    item('Rociá a 15 centímetros', 'Un brazo de distancia casi, sin frotar. Frotar rompe la salida y apaga las notas de arriba.'),
    item('Piel hidratada', 'Sobre piel seca se va antes. Una crema sin perfume en el pecho y las muñecas le da más tiempo.'),
    item('Para viajar, el atomizador', 'El de 10 ml entra en el bolso y se recarga desde tu frasco. El frasco de vidrio, en el equipaje de bodega envuelto.'),
    item('Volvé a llenarlo', 'Cuando se acabe, no lo tires: la recarga es más barata y usa 62 % menos de vidrio.'),
]
SUSTENT = [
    item('Un frasco para toda la vida', 'La recarga evita el vidrio nuevo: se usa un 62 % menos que al comprar otro frasco.'),
    item('Alcohol de caña tucumana', 'No usamos maíz importado: el alcohol sale de la caña de azúcar de Tucumán, de una destilería a 1.200 kilómetros de Barracas.'),
    item('Vidrio con 40 % reciclado', 'La Vidriería Hurlingham funde parte del vidrio de otras botellas en cada frasco, y el color ámbar lo esconde.'),
    item('Cartón sin plástico', 'Los estuches son de cartón con certificación forestal y lino; no llevan film ni espuma. La cinta se puede reusar.'),
    item('Vetiver pago por adelantado', 'La cooperativa de Les Cayes cobra antes de la cosecha. Así el precio de la raíz no depende del mercado de cada año.'),
    item('Quebracho sin talar', 'El acorde se reconstruye en el laboratorio. No se tala un árbol de 200 años para un perfume.'),
    item('Cajas que vuelven', 'Los envíos van en cajas que se devuelven en la boutique. Si volvés una, te descontamos U$S 3 de la próxima compra.'),
]

CONTACTO = [
    ('Casa Barracas', 'Iriarte 2045, Barracas, Ciudad de Buenos Aires.'),
    ('Horario de atención', 'Martes a sábado de 10 a 20; viernes hasta las 22.'),
    ('Teléfono', '(011) 5550-0147'),
    ('Correo', 'hola@casaferrer.example'),
    ('Reservas', 'reservas@casaferrer.example'),
    ('Prensa', 'prensa@casaferrer.example'),
    ('Atención por mensaje', 'De lunes a viernes de 10 a 18; respondemos en el día.'),
]
RESERVA_FIELDS = [
    ('nombre', 'Tu nombre', 'text', True),
    ('correo', 'Tu correo', 'text', True),
    ('boutique', 'Boutique (Barracas, Palermo o Montevideo)', 'text', True),
    ('dia', 'Día que preferís', 'text', False),
    ('personas', 'Cantidad de personas', 'number', False),
    ('perfumes', '¿Qué perfumes usás hoy?', 'multiline', False),
]
