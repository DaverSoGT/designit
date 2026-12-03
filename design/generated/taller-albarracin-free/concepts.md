# Taller Albarracín — free-mode round: art-direction concepts (T6)

Spec: `odd/tasks/free-mode-proposals.md` S1–S4. Phase 1 planned nine concepts; after the human chose «Seguir solo con SVG por código» (L24) the six model images became code-drawn SVG. This file is the plan the documents follow; the concept fields below are the exact `free.concept` values of `bundle.json` (generated from `work/concepts.json`).

## 1. Goal and image sources

- **Main goal (asked, L21):** *Explorar dirección visual*. Per S4 that would allow model images, but this harness has no image model and the human chose not to use any external service (L24).
- **Project material:** none. The human answered «No, seguí sin material»; the repo has no workshop photos. No `provided` assets, no real photos, no real people.
- **Image source used: code-drawn SVG/canvas only (`generated-code`).** Everything is drawn from the Albarracín data (deviations, steps, codes, years, orders) inside each HTML document: inline `<svg>` plus SVG built by the page's own script. There are **no model-generated images**, **no external or network references**, and **no separate asset files**: every proposal's `free.assets` is `[]`, so no `--assets` directory is needed.
- **Content source of truth:** the nine structured proposals of `design/generated/taller-albarracin/bundle.json`, unchanged (same ids, sections, rationale, decisions, tradeoff). Spanish (rioplatense) copy comes from those sections; the fictitious-business «Aviso» stays once per proposal. Every number shown (±1,0 mm, 4,4 / 4,3 / 1,5 / 0,3 mm, 0,7 mm, 6,2 → 0,8 mm, 2 pasadas, 48 h, 1,2 millones, 1974–2023, C0051 / C0035 / U0121, orders 4127 / 4093 / 4061) is taken from that content. Drawn shapes are marked as illustrative in each document (visible caption and accessible description) and kept apart from the facts, which come from the structured content; no facts are added.
- **Brief constraint reworded:** «Sin imágenes ni fotografías: el renderer no admite gráficos…» now reads that code-drawn illustrations and graphics are allowed, with no photographs, no model-generated images and no external resources.
- **Fonts:** system stacks only (no font assets), each starting with a different first family so the typography differs by design; every stack has a generic fallback. Rendering differs by OS, so layouts do not depend on one face's metrics.
- **Visual rule for all nine:** none paper-like or text-dominated; the first viewport is a graphic, text is secondary; each has at least one non-text visual and its own interaction (JavaScript runs isolated; nothing is requested over the network).

## 2. Nine concepts

### C1 · `hoja-4127` — Point cloud
- **name:** Point cloud
- **metaphor:** A laser scan that rebuilds the damaged part out of dots
- **palette:** Near-black #0A0F0D, laser green #38FFA8, deep teal #0E3B34, ghost white #E6FFF4, alert coral #FF6B5B
- **typePairing:** Condensed grotesque caps (Avenir Next Condensed, bold) with Menlo for readings
- **composition:** Full-bleed scan field; the control arm fills the screen, text in a narrow left rail
- **imagery:** Code-drawn SVG: about 2,000 dots of the arm over a dashed reference outline, tolerance rings around the four sheet points drawn at scale from the deviations
- **interaction:** A slider morphs the cloud between reference and scan; each point shows its deviation and in/out state
- Main non-text visual: the dot-cloud arm over its dashed reference outline.

### C2 · `regla-de-la-casa` — Metro map
- **name:** Metro map
- **metaphor:** The repair-or-replace rule as a transit network with three terminals
- **palette:** Ultramarine #1B2FD0 ground, white #FFFFFF, line colours red #FF4D4D, yellow #FFD60A, green #19C37D
- **typePairing:** Heavy geometric sans (Futura, 800) with Avenir for station notes, two sizes only
- **composition:** One-screen route diagram with 45° lines; stations are the checks, terminals are Se deja / Se cambia / Se estira y se remide
- **imagery:** Code-drawn SVG network built from the rule table (Δ ≤ 1,0 mm; bolted vs welded), stations as rings and terminals as filled discs
- **interaction:** A stepper sets the deviation in mm and a switch sets the type of part; the matching route lights up to its terminal
- Main non-text visual: the transit-style route diagram with a moving train dot.

### C3 · `traelo-como-quedo` — Green gate
- **name:** Green gate
- **metaphor:** The garage's green roller gate rolling up to reveal the visit details
- **palette:** Gate green #1F5C3A, stencil white #F2F2EC, rust #A8531F, oil black #14110F
- **typePairing:** Slab-serif stencil caps (Rockwell) for the headline, Verdana for body
- **composition:** Full-width corrugated slats that roll up in steps; address, hours, phone and email wait behind the gate
- **imagery:** Code-drawn SVG gate: corrugated slats, rivets, rust streaks and a drum, plus line icons for pin, clock, phone and mail
- **interaction:** A handle (click, tap or key) rolls the gate up in four steps and reveals the address, hours, phone and email
- Main non-text visual: the corrugated gate with rust and rivets, then a line-drawn car and icons behind it.

### C4 · `banco-2` — Dashboard telltales
- **name:** Dashboard telltales
- **metaphor:** The Banco 2 report as a car instrument cluster at night
- **palette:** Instrument black #050506, amber #FF9F1C, warning red #FF3B30, cool cyan #26C6FF
- **typePairing:** Wide extended black sans (Arial Black, tracked caps) with Segoe UI captions and drawn seven-segment numerals
- **composition:** Centred radial cluster of round gauges with the three fault codes as lit telltales; text only as small captions
- **imagery:** Code-drawn SVG gauges, needles, glow rings and telltale icons for C0051, C0035 and U0121 with a seven-segment counter
- **interaction:** Clicking a telltale shows the reading and the action taken, then switches it off; the counter of unreviewed records ends at 0, matching the report's final state of 0 active codes
- Main non-text visual: three gauges and a seven-segment counter with lit telltales.

### C5 · `un-numero` — One millimetre to scale
- **name:** One millimetre to scale
- **metaphor:** A single number so large it becomes the room
- **palette:** Vermilion #FF4B1F, black #0A0A0A, white #FFFFFF
- **typePairing:** Ultra-light high-contrast display serif (Didot) at ~46vw for numerals, Helvetica Neue small caps for labels
- **composition:** One giant cropped «4,4» bleeding off the frame; two bars below at true proportion (1,0 mm tolerance vs 4,4 mm deviation)
- **imagery:** Type used as graphic plus code-drawn SVG proportional bars on a ±1,0 mm band, 1 mm = fixed width
- **interaction:** The numeral counts up from 0 to 4,4 on load; scrolling grows the deviation bar against the fixed ±1,0 mm band, then reveals the quote and the rule
- Main non-text visual: the giant cropped numeral and the true-scale bars.

### C6 · `hilo-y-plomada` — Plumb line
- **name:** Plumb line
- **metaphor:** A plumb bob on a string; the shop's history hangs from the line
- **palette:** Concrete grey #A7B0B5, ink navy #14233B, brass #D9A441, off-white #F3F5F6
- **typePairing:** Humanist sans (Gill Sans) for years and events, Optima for body, Georgia italic for Lucía's quote
- **composition:** One vertical thread down the centre; the years 1974–2023 hang left and right as beads, people at the foot
- **imagery:** Code-drawn SVG thread, knotted beads and a shaded brass plumb bob with highlights; no photographs
- **interaction:** The plumb bob swings and settles when scrolling; hovering or focusing a bead opens its year and text
- Main non-text visual: the thread with brass beads and a swinging shaded plumb bob.

### C7 · `libro-de-ordenes` — Display case
- **name:** Display case
- **metaphor:** Three damaged parts exhibited like museum pieces
- **palette:** Aubergine #2B1B3D, spotlight peach #FFC794, lilac #CDB8F0, plinth black #120B1A
- **typePairing:** Ultra-light wide-tracked geometric caps (Century Gothic) with Lucida Grande body and Menlo for order numbers
- **composition:** Three tall spotlit columns in a row, one per order (4127, 4093, 4061); the active column widens
- **imagery:** Code-drawn SVG spotlight cones, plinths and silhouettes of the control arm, knuckle and rail with a ghost outline for the stretched rail
- **interaction:** Selecting a column widens it and reveals the part, the deviation and the result; the rail has a before/after sheet toggle (6,2 → 0,8 mm)
- Main non-text visual: three spotlit cases with part silhouettes.

### C8 · `dos-mesas` — Sliding partition
- **name:** Sliding partition
- **metaphor:** A movable wall between two benches that do different jobs
- **palette:** Daylight blue #8EC5FF with navy #0B1F44 (left); graphite #17181C with signal magenta #FF2E93 (right)
- **typePairing:** Tight bold neo-grotesque (Helvetica) on the left, Monaco monospace on the right
- **composition:** Vertical split screen with a draggable divider (stacked on narrow screens); Mesa 1 (forma, Lucía) on the left, Banco 2 (electrónica, Tomás) on the right
- **imagery:** Code-drawn SVG: part outline with dimension ticks and four numbered points (left); circuit traces with three code chips (right)
- **interaction:** Dragging the divider reveals more of one table and dims the other; arrow keys move it in steps
- Main non-text visual: the part outline with numbered points beside the circuit board, split by a movable partition.

### C9 · `cinco-pasos` — Tape measure
- **name:** Tape measure
- **metaphor:** The five steps laid out along a pulled-out steel tape
- **palette:** Steel #5C6770 ground, tape yellow #F5C400, tick black #111111, case red #D63B2F
- **typePairing:** Bold Trebuchet MS for step titles with American Typewriter for tick labels and numbers
- **composition:** Horizontal-scroll strip with a full-width ruler along the bottom; the steps sit at tick marks and the signature closes the tape
- **imagery:** Code-drawn SVG tape with ticks, red case, hook end, support pegs A, B and C, and a drawn signature
- **interaction:** Dragging or the arrow keys pull the tape out of its case; pegs A, B and C can be selected to reveal their step
- Main non-text visual: the yellow tape with ticks, the red case, pegs A/B/C and the drawn signature.

### Distinctness self-check

Every concept has a different name, metaphor, palette, composition, imagery and interaction wording, so any two differ in all five compared axes (the contract needs at least 3). The rendered check (`npm run check:distinct`) is the real gate: every design uses a different first font family for display and body, so typography always differs; two dark designs (C1 and C4) are close on palette only, and their composition and typography differ.

## 3. Serving

No assets directory is required. Serve with the bundle alone (see `docs/agent-visual-walkthrough.md` for the session protocol):
`./node_modules/.bin/tsx scripts/agent-visual-session.ts serve < design/generated/taller-albarracin-free/bundle.json`

Rebuild the bundle after editing a document or `work/concepts.json`: `python3 -I design/generated/taller-albarracin-free/work/build.py` (documents live in `documents/<proposal-id>.html`; shared copy placeholders are filled from the source bundle).
