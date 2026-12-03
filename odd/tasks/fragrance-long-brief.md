# Long-brief trial: men's fragrance landing
Run the agent visual session as it is, with an extensive invented brief, to see how nine free-mode proposals handle much more content.
The observations decide the length rule for the authoring guidance (free-mode-proposals L35).

## Specs
S1. «Probemos ahora nuestra herramienta con un brief más extenso, inventate toda la información, la idea sería hacer una atractiva e innovadora landing page para una nueva fragancia y perfumería para hombre»
S2. Goal: «Explorar dirección visual (recomendado)».
S3. Image sources: «Solo código (SVG, CSS, canvas)».
S4. Length: «Probar tal cual primero» — no guidance change before the round; the length rule is written afterwards from what this round shows.

## Tasks
T1 [S1-S4] Invent the extensive brief and the nine structured proposals, then plan nine diverge-first concepts (code-only imagery). Route: bounded writer. Commit: the T1 commit that records this line (L3).
T2 [S1-S3] Author the nine free documents, validate the contract and pass `npm run check:distinct`. Route: bounded writer after T1. Commit: the T2 commit that records this line (L4).
T3 [S1-S4] Independent verification (distinctness, fidelity to the invented brief, keyboard, axe) plus length measurements (document height at 1280 and 390, sections, bytes against 64 KiB, compared with the Albarracín round); serve the link for human judgment. Route: verifier + parent. Commit: pending.
T4 [S4] Propose the length rule from T3's observations, for the human to approve. Route: parent. Commit: pending.

## Log
L1. «Probemos ahora nuestra herramienta con un brief más extenso, inventate toda la información, la idea sería hacer una atractiva e innovadora landing page para una nueva fragancia y perfumería para hombre»
L2. Goal-first questions: goal «Explorar dirección visual (recomendado)»; images «Solo código (SVG, CSS, canvas)» (no image model configured in Pi); length «Probar tal cual primero». Branch feat/fragrance-long-brief from origin/feat/perceptual-directions (after PR #1 merge d821bff).
L3. T1 (writer mx74lbfa-1-d4oj): invented brief Casa Ferrer (Barracas, 1938), fragrance Madrugada (13-note pyramid, perfumer Elena Quiroga, 7-face bottle, 8 formats in U$S, 8 services, 3 boutiques, launch 13 March 2027, Extrait Nº 1938, 6 fictional testimonials, 4 fictional press quotes, 12 FAQs, care, sustainability, contact, reservation form). Size vs Albarracín: whole bundle 3.4× fields / 3.8× characters; 12 sections per proposal (schema maximum) vs 6-8. Nine structured proposals (6 focused, 3 exploratory) and nine code-only concepts (Night river, Olfactory score, Liquid level, Barber pole, Copper still, Seven facets, Southern Cross, House plan, Evaporation curve), each with a long-content strategy. Writer risks: 12-15 KiB of copy per proposal vs the 64 KiB document cap (ficha-tecnica tightest); bundle must stay under the 1 MiB import cap (write compact); palette pairs C1~C7 and C5~C8 to watch. Parent spot check: work/check.ts exit 0 (import OK, 9/9 unique compositions, min 5 differing concept axes).
L4. T2 (writer mx754je2-2-htqz): nine free documents (31.6-38.8 KB each, 48-59% of 64 KiB; copy 11-15 KB, CSS 5-7 KB, JS 2.5-7.5 KB), all 12 sections and every structured string present, nothing dropped or summarized; bundle 512,669 bytes (48.9% of 1 MiB). check:distinct PASS (closest: de-noche-en-orden~piramide-primero palette 15.6, layout and type differ). Writer axe 0 at 1280/390, keyboard scenarios pass, contrast own sampling 0 failures. Length observation: the cap never binds; what varies is scroll height — linear designs 6.5k-14k px (1280/390) vs panel-based 1-2.3k px per state; last chapter reachable with 1 pointer action, 2-33 keyboard steps (preguntas-primero 33 Tabs). Parent spot check: check:distinct PASS, import OK.
