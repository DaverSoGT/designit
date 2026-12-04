# Casa Ferrer · Madrugada — long-brief round: art-direction concepts (T1)

Spec: `odd/tasks/fragrance-long-brief.md` S1–S4, task T1 (phase 1: brief, structured proposals and concepts; no HTML documents yet). The concept fields below are the exact `free.concept` values that T2 will embed in `bundle.json` (they are generated from `work/concepts.json`, and `work/check.ts` runs them through the bundle contract).

## 1. Goal, image sources and guidance

- **Main goal (asked, L2):** *Explorar dirección visual (recomendado)*. The walkthrough would allow model images for this goal, but the human chose «Solo código (SVG, CSS, canvas)» (S3) and this harness has no image model.
- **Image source: code only (`generated-code`).** SVG, CSS and canvas drawn by each document's own markup and script, from the brief's data (hours, notes, origins, sizes, years, questions). No model images, no photographs, no external resources, no provided material and no real people. T2 should keep `free.assets` as `[]`, so no `--assets` directory is needed.
- **Content source of truth:** `structured.json` (nine structured proposals, validated with `importAdaptiveBundle`), generated from `work/content.py`; the Spanish (rioplatense) copy and the single «Aviso» per proposal come from there. Everything is fictional. The human-readable brief is `brief.md`.
- **Guidance untouched (S4 «Probar tal cual primero»):** no change to `src/core/adaptive-guidance.json`, the docs or any source. The length rule is written afterwards, from what this round shows.
- **Visual rule for all nine:** none paper-like or text-dominated; the first viewport is a drawn graphic, text is secondary; each has at least one substantial non-text visual drawn by code and its own interaction. System font stacks only, each design starting with a different display family.

## 2. How much content (compared with the Albarracín round)

Counted on the bundle without `free` objects (leaf values and their text characters, same counter for both rounds):

| | Albarracín (`taller-albarracin-free`) | Fragancia (`structured.json`) | Ratio |
|---|---|---|---|
| Whole bundle: fields / characters | 1248 / 36382 | 4264 / 137741 | 3.4× / 3.8× |
| Brief context: fields / characters | 42 / 1979 | 121 / 6193 | 2.9× / 3.1× |
| One proposal: fields | 112–159 | 416–517 | about 3.4× on average |
| One proposal: characters | 2794–4786 | 13283–16350 | about 3.8× on average |
| Sections per proposal | 6–8 | 12 (the schema maximum) in all nine | |

Section text per proposal is 12.1–15.2 KiB of UTF-8 text in the sections (titles, bodies, items, table cells, fields), against the 64 KiB cap of a free document: the markup, CSS, script and drawing of each design have to fit in what is left. `structured.json` is 251196 bytes indented; with nine documents of up to 64 KiB the final bundle still stays under the 1 MiB import cap, but it should be written compact in T2.

## 3. Nine concepts

Each concept is keyed to the structured proposal whose approach it expresses (same id as in `structured.json`). Names and metaphors differ; the palettes, type pairings, compositions, imagery and interactions are all different (the contract needs at least 3 of 5 per pair). Notes under each concept say how the long content will be held; they are plans for T2, not changes to the guidance.

### C1 · `de-noche-en-orden` — Night river
Structured approach: **De noche, en orden** (focused, stack 1 col, 12 sections).

- **name:** Night river
- **metaphor:** One night on the Río de la Plata, from 22:00 to 05:00, where each note is a light that comes on
- **palette:** Slate #0E1A24, river silver #B9C7D4, sodium amber #FFB347, deep water #16293B
- **typePairing:** Condensed grotesque caps (Avenir Next Condensed, bold) with Menlo for hours and prices
- **composition:** Full-bleed horizontal panorama: skyline and water fill the screen, a time rail runs along the bottom, content cards float over the water
- **imagery:** Code-drawn SVG: skyline, bridge, streetlights with shimmering reflections on the water, a moon and a ferry crossing
- **interaction:** A time slider (22:00 to 05:00) changes the sky and lights the notes of that hour; each hour opens its section
- Main non-text visual (code only): The river panorama: skyline, bridge and streetlights over water, with reflections that shimmer and a sky that darkens or pales with the hour.
- How it holds the long content:
  - Sections (12): portada, cifras, momentos, piramide, hechura (15 items), frasco, formatos, programa, voces (10), preguntas (18), visita (16 fields), aviso.
  - Chapters: the eight stops of the slider (22, 23, 00, 01, 02, 03, 04, 05) are the eight chapters; each groups two or three sections, e.g. 00:00 piramide, 02:00 frasco + formatos, 05:00 visita + aviso.
  - Navigation: the time rail is the table of contents (a keyboard-operable slider with the chapter name as its value text); Home/End jump to the first/last hour.
  - Progressive disclosure: only the active hour's panel is open; inside it the long lists (hechura, preguntas, voces) are one `<details>` per item. Every panel is in the DOM, so without script all chapters read in order.

### C2 · `piramide-primero` — Olfactory score
Structured approach: **La pirámide primero** (focused, split 2 col, 12 sections).

- **name:** Olfactory score
- **metaphor:** The thirteen notes written as a piece of music: high notes above, low notes below, played together as one chord
- **palette:** Deep teal #062B2B, ivory #F2E8D5 for staves, coral #FF6F59 for notes, sea green #2E6F68
- **typePairing:** Italic Palatino for titles with Courier New for note names and tempo marks
- **composition:** Three stacked five-line staves (salida, corazón, fondo) fill the screen; text sits under each stave and the formats close as the final bar
- **imagery:** Code-drawn SVG: staff lines, clefs, bar lines and thirteen note heads sized by how long each one lasts, tied across the staves
- **interaction:** Click or press Enter on a note to hear it (Web Audio generated by code); Play chord sounds the whole pyramid and the arrow keys step through the notes
- Main non-text visual (code only): Staves with five lines, clefs and bar lines, and thirteen note heads whose length is how long each note lasts, tied across the three staves.
- How it holds the long content:
  - Sections (12): portada, concepto, momentos, piramide, origen, frasco, formatos, servicios, programa, preguntas, visita, aviso.
  - Chapters: Salida, Corazón and Fondo are the three staves (the pyramid table and the origen table split by stage under each); Final bar = formatos + servicios; Coda = programa, preguntas, visita, aviso.
  - Navigation: a sticky strip (Salida · Corazón · Fondo · Final · Coda); notes are buttons in a roving-tabindex group, arrow keys move along the stave.
  - Progressive disclosure: a note's description, origin and duration open in a card when selected; the rest of the table stays collapsed behind "Ver la tabla completa". The FAQ and the visit data live in the Coda behind `<details>`.

### C3 · `elegi-y-reserva` — Liquid level
Structured approach: **Elegí y reservá** (focused, split 2 col, 12 sections).

- **name:** Liquid level
- **metaphor:** A glass bottle that fills with perfume as you choose a size and as you scroll the page
- **palette:** Acid lime #C8FF2E ground, ink black #0A0A0A, forest green #0F3D1E, white highlights
- **typePairing:** Heavy condensed display (Impact) with Verdana for prices and form labels
- **composition:** Split screen: a giant bottle fixed on the left, formats, services and the booking form scroll on the right (stacked on narrow screens)
- **imagery:** Code-drawn canvas: liquid with two animated waves inside a bottle outline, plus SVG droplet icons for each size
- **interaction:** Picking 50 ml, 100 ml or a refill raises the liquid level and the price; the bottle tilts toward the pointer; scrolling fills it
- Main non-text visual (code only): A canvas bottle outline filled with liquid and two animated waves; the level, tilt and colour respond to size and scroll.
- How it holds the long content:
  - Sections (12): portada, formatos, reserva, cifras, servicios, piramide, frasco, programa, preguntas, voces, visita, aviso.
  - Chapters (the bottle's level marks): Elegir (formatos + cifras), Reservar (reserva + servicios), Adentro (piramide + frasco), La noche (programa), Dudas (preguntas + voces), Visita (visita + aviso).
  - Navigation: level marks on the bottle's side are links and show the current chapter; on narrow screens the bottle shrinks to a sticky header with the same marks.
  - Progressive disclosure: the form and the format table stay open (the task); the pyramid shows its three stage columns with "Ver todo", and preguntas/voces are collapsed lists of one-line headings.

### C4 · `casa-desde-1938` — Barber pole
Structured approach: **Casa Ferrer, desde 1938** (focused, grid 3 col, 12 sections).

- **name:** Barber pole
- **metaphor:** The 1938 barbershop pole, whose spiral stripes are the timeline of the house
- **palette:** Barber red #C8102E, white #FFFFFF, navy #0E2A5C, chrome grey #C9CED6
- **typePairing:** Slab serif (Rockwell, bold) with Gill Sans for body text and years
- **composition:** A tall vertical pole forms a spine down the left; the sections hang off it as striped bands, alternating sides
- **imagery:** Code-drawn SVG: glass cylinder with a rotating red, white and blue spiral, chrome caps, and a razor and a comb in line art
- **interaction:** The pole turns as you scroll and its stripes mark the section you are in; selecting a stripe jumps to that section
- Main non-text visual (code only): A glass barber pole with a rotating red, white and blue spiral, chrome caps and a razor and comb in line art.
- How it holds the long content:
  - Sections (12): portada, historia (9), cifras, gente (6), hechura (8), piramide, frasco, formatos, sustentabilidad (7), voces (10), visita, aviso.
  - Chapters (one stripe each): Historia, Gente, Madrugada (hechura + piramide + frasco), Comprar (formatos), La casa hoy (sustentabilidad + voces), Visita.
  - Navigation: the pole is the table of contents; the stripe of the current chapter is highlighted and its label is a link. Reduced-motion users get a still pole.
  - Progressive disclosure: timeline entries show year and first sentence and expand on click; people are cards; sustentabilidad and voces are collapsed by default; the nine years are always visible as beads on the spine.

### C5 · `del-origen-al-frasco` — Copper still
Structured approach: **Del origen al frasco** (focused, grid 2 col, 12 sections).

- **name:** Copper still
- **metaphor:** Perfume made like a distillation: raw materials go in, vapour rises and drops fall as top, heart and base
- **palette:** Oxblood #3B0F0A, polished copper #D98A4B, verdigris #2FA38F, warm cream steam #F4E3D0
- **typePairing:** Baskerville titles with American Typewriter labels, like a laboratory notebook
- **composition:** A tall central apparatus runs from flask to condenser; labelled stages sit on both sides in two columns
- **imagery:** Code-drawn SVG: copper pot still, swan-neck pipe, coil condenser and three collecting flasks, with rising vapour and dripping drops
- **interaction:** A heat dial raises the temperature; the matching fraction drips into its flask and lists its notes and origins
- Main non-text visual (code only): A copper pot still with swan-neck pipe, coil condenser and three flasks; vapour rises and drops fall into the flask of the chosen fraction.
- How it holds the long content:
  - Sections (12): portada, origen (7 with a comparison table), piramide, hechura (8), momentos, elementos (6), frasco, sustentabilidad, formatos, cuidado, visita, aviso.
  - Chapters (the apparatus stages): Pot = origen, Neck = hechura, Condenser = piramide + momentos, Flasks = elementos + frasco, Cooling = sustentabilidad + cuidado, Outlet = formatos + visita.
  - Navigation: each stage label on the drawing is a button; the dial and the stage list stay in sync; a stage list below the drawing repeats them as links.
  - Progressive disclosure: one stage panel is open at a time, three items at a time with previous/next; the full origin and pyramid tables sit behind "Ver la tabla".

### C6 · `para-regalar` — Seven facets
Structured approach: **Para regalar** (focused, grid 4 col, 12 sections).

- **name:** Seven facets
- **metaphor:** A faceted bottle you turn in your hand, where each of the seven faces is one decision for a gift
- **palette:** Cobalt #1E3FD8, smoked amber glass #E39A2D, white #FFFFFF, deep blue shadows #0B1D6B
- **typePairing:** Wide geometric sans (Futura, medium caps) with Optima for descriptions
- **composition:** One large heptagonal prism centred on screen; the active face opens as a panel beside it and the other faces stay as a ring of tabs
- **imagery:** Code-drawn SVG and CSS 3D prism of seven glass faces with amber refraction and a brass cap, built by script
- **interaction:** Drag, arrow keys or the tabs rotate the bottle to a face; each face opens its decision (size, engraving, note, shipping)
- Main non-text visual (code only): A seven-faced prism of amber glass with a brass cap, drawn from script and rotated in 3D.
- How it holds the long content:
  - Sections (12): portada, formatos, servicios, concepto, cifras, preguntas, visita, piramide, elementos, programa, voces, aviso.
  - Chapters (the faces): 1 Para quién (concepto + cifras), 2 Qué regalar (formatos), 3 Que salga bien (servicios), 4 A qué huele (piramide), 5 El frasco (elementos), 6 Dudas (preguntas + voces), 7 Visitar y la noche (programa + visita).
  - Navigation: a ring of seven tabs, drag and arrow keys rotate the bottle; the portada and the aviso stay visible around it.
  - Progressive disclosure: only the active face's panel is open and it scrolls inside its own box; long lists (formatos table, preguntas) are paged or collapsed within the face.

### C7 · `preguntas-primero` — Southern Cross
Structured approach: **Primero las preguntas** (exploratory, grid 2 col, 12 sections).

- **name:** Southern Cross
- **metaphor:** Questions as stars: the Southern Cross over Buenos Aires at five in the morning, each star an answer
- **palette:** Wine-black #2A0A2E, pearl #F4EFFF, southern pink #FF4FA3, dim violet #5B2A66
- **typePairing:** Small caps Copperplate for titles with Avenir Next for answers
- **composition:** A radial star chart centred on the Cross; the eighteen questions orbit it and the open answer sits in a clear panel below
- **imagery:** Code-drawn canvas sky: about 400 twinkling stars, the Cross picked out in pink, thin constellation lines linking related questions
- **interaction:** Hover, tap or Tab onto a star to open its question and answer; related stars light up and the arrow keys travel along the lines
- Main non-text visual (code only): A canvas sky of about 400 stars with the Southern Cross picked out in pink and thin lines joining related questions.
- How it holds the long content:
  - Sections (12): portada, preguntas (18: 12 FAQ + 6 care), momentos, piramide, origen, frasco, formatos, servicios, programa, voces, visita, aviso.
  - Chapters: eighteen question-stars orbit the Cross; nine more bright stars outside it are the other sections, reached from a question's "Ver más" link or from a list of nine.
  - Navigation: stars are buttons in tab order grouped by constellation; a plain list of the eighteen questions is always available as the accessible equivalent of the sky.
  - Progressive disclosure: one answer is open at a time in the panel below; the nine other sections are collapsed into five groups (Oler, Origen, Comprar, Ir, Voces) opened from the star or the list.

### C8 · `entrar-por-la-puerta` — House plan
Structured approach: **Entrar por la puerta** (exploratory, grid 3 col, 12 sections).

- **name:** House plan
- **metaphor:** The house in Barracas drawn as an isometric floor plan where every room is a place you can enter
- **palette:** Mustard #E0B04B ground, dark brown #2B1A0E lines, oxide red #6B1D0E accents, warm white #FFF6DD
- **typePairing:** Bold Tahoma caps for room names with Charter for descriptions
- **composition:** Isometric cutaway across the screen with barbershop, laboratory, courtyard and shop as rooms; the entrance door sits at the bottom
- **imagery:** Code-drawn SVG isometric rooms with line-art furniture: three barber chairs, a steel table, tanks, patio lights and an entrance door
- **interaction:** Clicking or focusing a room zooms into it and lists its contents (visit, booking, services, people); Escape returns to the plan
- Main non-text visual (code only): An isometric cutaway of the house with line-art furniture: three barber chairs, a steel table, tanks, patio lights and an entrance door.
- How it holds the long content:
  - Sections (12): portada, visita (16 fields), reserva, programa, evento, servicios, gente, historia, formatos, piramide, preguntas, aviso.
  - Chapters (the rooms): Entrada = portada + visita, Barbería = servicios + gente, Laboratorio = historia + piramide, Patio = programa + evento, Tienda = formatos, Escritorio = reserva, Biblioteca = preguntas.
  - Navigation: the plan is the menu; Tab visits rooms in a fixed order, a breadcrumb shows the room and "Volver al plano" (or Escape) leaves it; rooms are also a plain list below.
  - Progressive disclosure: entering a room zooms in and shows its contents in a panel; inside, long lists (programa, historia, preguntas) are collapsed to headings and open one at a time.

### C9 · `ficha-tecnica` — Evaporation curve
Structured approach: **Ficha técnica** (exploratory, grid 4 col, 12 sections).

- **name:** Evaporation curve
- **metaphor:** The fragrance as a chart: how much of each note you smell over twelve hours
- **palette:** Cool grey #E9EEF4 ground, ink navy #0B1B2B, signal orange #FF5B14, violet #6C3BFF
- **typePairing:** Helvetica Neue Light for titles with tabular Menlo figures for the data
- **composition:** A full-width stacked area chart across the top; the data tables follow in a four-column grid aligned to the chart axes
- **imagery:** Code-drawn SVG stacked areas for the thirteen notes over 0 to 12 h, with axes, gridlines and a moving playhead
- **interaction:** A scrubber moves the playhead through the twelve hours and highlights the notes whose table range includes that time
- Main non-text visual (code only): A stacked area chart of the thirteen notes over twelve hours, with axes, gridlines and a playhead that moves with the scrubber.
- How it holds the long content:
  - Sections (12): portada, cifras, piramide, origen, formatos, servicios, frasco, evento, hechura, preguntas, visita, aviso.
  - Chapters: the chart is a sticky header; below it the tables stay fully open in a four-column grid in the order of the structured proposal (it is the most text-dominated design and keeps the data visible).
  - Navigation: a sticky index of eleven anchors on the left; the playhead position highlights the notes whose range includes that time in the pyramid table and scrolls them into view.
  - Progressive disclosure: only the FAQ and the elaboration steps are collapsed (`<details>`); tables are never hidden, so a reader can print or scan them. This is the design that will approach the 64 KiB cap first.

### Distinctness self-check

Every concept has its own name, metaphor, palette, composition, imagery and interaction wording, so every one of the 36 pairs differs on all five compared axes (`work/check.ts` reports the minimum). The first font family differs in every design, two ground colours are light (C9 cool grey, C3 lime) and the others are dark or saturated, and the compositions are one of: panorama, staves, split with a fixed bottle, vertical spine, apparatus, prism, radial sky, isometric plan or chart plus grid. The rendered check (`npm run check:distinct`) is the real gate and belongs to T2. Possible close pairs to watch there: C1 and C7 (both dark, night sky) on palette, and C5 and C8 (both warm, brown-based) on palette.

## 4. Rebuild and validate

```sh
python3 -I design/generated/fragancia-hombre/work/build.py        # structured.json, brief.md, concepts.md
./node_modules/.bin/tsx design/generated/fragancia-hombre/work/check.ts   # importAdaptiveBundle + concept contract
```
