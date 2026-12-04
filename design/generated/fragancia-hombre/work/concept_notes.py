"""Per-concept notes for concepts.md (the concept fields themselves live in concepts.json and are not repeated here)."""

NOTES = {
    'de-noche-en-orden': {
        'visual': 'The river panorama: skyline, bridge and streetlights over water, with reflections that shimmer and a sky that darkens or pales with the hour.',
        'holds': [
            'Sections (12): portada, cifras, momentos, piramide, hechura (15 items), frasco, formatos, programa, voces (10), preguntas (18), visita (16 fields), aviso.',
            'Chapters: the eight stops of the slider (22, 23, 00, 01, 02, 03, 04, 05) are the eight chapters; each groups two or three sections, e.g. 00:00 piramide, 02:00 frasco + formatos, 05:00 visita + aviso.',
            'Navigation: the time rail is the table of contents (a keyboard-operable slider with the chapter name as its value text); Home/End jump to the first/last hour.',
            'Progressive disclosure: only the active hour\'s panel is open; inside it the long lists (hechura, preguntas, voces) are one `<details>` per item. Every panel is in the DOM, so without script all chapters read in order.',
        ],
    },
    'piramide-primero': {
        'visual': 'Staves with five lines, clefs and bar lines, and thirteen note heads whose length is how long each note lasts, tied across the three staves.',
        'holds': [
            'Sections (12): portada, concepto, momentos, piramide, origen, frasco, formatos, servicios, programa, preguntas, visita, aviso.',
            'Chapters: Salida, Corazón and Fondo are the three staves (the pyramid table and the origen table split by stage under each); Final bar = formatos + servicios; Coda = programa, preguntas, visita, aviso.',
            'Navigation: a sticky strip (Salida · Corazón · Fondo · Final · Coda); notes are buttons in a roving-tabindex group, arrow keys move along the stave.',
            'Progressive disclosure: a note\'s description, origin and duration open in a card when selected; the rest of the table stays collapsed behind "Ver la tabla completa". The FAQ and the visit data live in the Coda behind `<details>`.',
        ],
    },
    'elegi-y-reserva': {
        'visual': 'A canvas bottle outline filled with liquid and two animated waves; the level, tilt and colour respond to size and scroll.',
        'holds': [
            'Sections (12): portada, formatos, reserva, cifras, servicios, piramide, frasco, programa, preguntas, voces, visita, aviso.',
            'Chapters (the bottle\'s level marks): Elegir (formatos + cifras), Reservar (reserva + servicios), Adentro (piramide + frasco), La noche (programa), Dudas (preguntas + voces), Visita (visita + aviso).',
            'Navigation: level marks on the bottle\'s side are links and show the current chapter; on narrow screens the bottle shrinks to a sticky header with the same marks.',
            'Progressive disclosure: the form and the format table stay open (the task); the pyramid shows its three stage columns with "Ver todo", and preguntas/voces are collapsed lists of one-line headings.',
        ],
    },
    'casa-desde-1938': {
        'visual': 'A glass barber pole with a rotating red, white and blue spiral, chrome caps and a razor and comb in line art.',
        'holds': [
            'Sections (12): portada, historia (9), cifras, gente (6), hechura (8), piramide, frasco, formatos, sustentabilidad (7), voces (10), visita, aviso.',
            'Chapters (one stripe each): Historia, Gente, Madrugada (hechura + piramide + frasco), Comprar (formatos), La casa hoy (sustentabilidad + voces), Visita.',
            'Navigation: the pole is the table of contents; the stripe of the current chapter is highlighted and its label is a link. Reduced-motion users get a still pole.',
            'Progressive disclosure: timeline entries show year and first sentence and expand on click; people are cards; sustentabilidad and voces are collapsed by default; the nine years are always visible as beads on the spine.',
        ],
    },
    'del-origen-al-frasco': {
        'visual': 'A copper pot still with swan-neck pipe, coil condenser and three flasks; vapour rises and drops fall into the flask of the chosen fraction.',
        'holds': [
            'Sections (12): portada, origen (7 with a comparison table), piramide, hechura (8), momentos, elementos (6), frasco, sustentabilidad, formatos, cuidado, visita, aviso.',
            'Chapters (the apparatus stages): Pot = origen, Neck = hechura, Condenser = piramide + momentos, Flasks = elementos + frasco, Cooling = sustentabilidad + cuidado, Outlet = formatos + visita.',
            'Navigation: each stage label on the drawing is a button; the dial and the stage list stay in sync; a stage list below the drawing repeats them as links.',
            'Progressive disclosure: one stage panel is open at a time, three items at a time with previous/next; the full origin and pyramid tables sit behind "Ver la tabla".',
        ],
    },
    'para-regalar': {
        'visual': 'A seven-faced prism of amber glass with a brass cap, drawn from script and rotated in 3D.',
        'holds': [
            'Sections (12): portada, formatos, servicios, concepto, cifras, preguntas, visita, piramide, elementos, programa, voces, aviso.',
            'Chapters (the faces): 1 Para quién (concepto + cifras), 2 Qué regalar (formatos), 3 Que salga bien (servicios), 4 A qué huele (piramide), 5 El frasco (elementos), 6 Dudas (preguntas + voces), 7 Visitar y la noche (programa + visita).',
            'Navigation: a ring of seven tabs, drag and arrow keys rotate the bottle; the portada and the aviso stay visible around it.',
            'Progressive disclosure: only the active face\'s panel is open and it scrolls inside its own box; long lists (formatos table, preguntas) are paged or collapsed within the face.',
        ],
    },
    'preguntas-primero': {
        'visual': 'A canvas sky of about 400 stars with the Southern Cross picked out in pink and thin lines joining related questions.',
        'holds': [
            'Sections (12): portada, preguntas (18: 12 FAQ + 6 care), momentos, piramide, origen, frasco, formatos, servicios, programa, voces, visita, aviso.',
            'Chapters: eighteen question-stars orbit the Cross; nine more bright stars outside it are the other sections, reached from a question\'s "Ver más" link or from a list of nine.',
            'Navigation: stars are buttons in tab order grouped by constellation; a plain list of the eighteen questions is always available as the accessible equivalent of the sky.',
            'Progressive disclosure: one answer is open at a time in the panel below; the nine other sections are collapsed into five groups (Oler, Origen, Comprar, Ir, Voces) opened from the star or the list.',
        ],
    },
    'entrar-por-la-puerta': {
        'visual': 'An isometric cutaway of the house with line-art furniture: three barber chairs, a steel table, tanks, patio lights and an entrance door.',
        'holds': [
            'Sections (12): portada, visita (16 fields), reserva, programa, evento, servicios, gente, historia, formatos, piramide, preguntas, aviso.',
            'Chapters (the rooms): Entrada = portada + visita, Barbería = servicios + gente, Laboratorio = historia + piramide, Patio = programa + evento, Tienda = formatos, Escritorio = reserva, Biblioteca = preguntas.',
            'Navigation: the plan is the menu; Tab visits rooms in a fixed order, a breadcrumb shows the room and "Volver al plano" (or Escape) leaves it; rooms are also a plain list below.',
            'Progressive disclosure: entering a room zooms in and shows its contents in a panel; inside, long lists (programa, historia, preguntas) are collapsed to headings and open one at a time.',
        ],
    },
    'ficha-tecnica': {
        'visual': 'A stacked area chart of the thirteen notes over twelve hours, with axes, gridlines and a playhead that moves with the scrubber.',
        'holds': [
            'Sections (12): portada, cifras, piramide, origen, formatos, servicios, frasco, evento, hechura, preguntas, visita, aviso.',
            'Chapters: the chart is a sticky header; below it the tables stay fully open in a four-column grid in the order of the structured proposal (it is the most text-dominated design and keeps the data visible).',
            'Navigation: a sticky index of eleven anchors on the left; the playhead position highlights the notes whose range includes that time in the pyramid table and scrolls them into view.',
            'Progressive disclosure: only the FAQ and the elaboration steps are collapsed (`<details>`); tables are never hidden, so a reader can print or scan them. This is the design that will approach the 64 KiB cap first.',
        ],
    },
}
