# Perceptually distinct employee design directions
Objective: replace generic preview variants with six visual/UX directions; branch feat/perceptual-directions, baseline 5994452.
Delivery: auto-chain / feature-branch-chain (retained human choice), local behavior commits only; no publishing. Forecast 4,000–5,000 authored lines including six artboards; runners Vitest, Playwright, typecheck/build.

## Specs
### S1 — Human feedback and authorization
> Veo visualmente en las seis opciones que son muy genéricas e incluso similares

> Adelante

The approval accepts the immediately preceding redesign proposal, not unrelated features or review consent.

### S2 — Accepted six directions (verbatim proposal)
> Consola operativa | Alta densidad, acciones en filas y trabajo frecuente con teclado.
> Reporte editorial | Jerarquía tipográfica fuerte y composición orientada a interpretar información.
> Directorio humano | Personas y equipos como protagonistas, no una tabla como centro de todo.
> Tablero por estados | Organización visual de empleados por estado, con acciones contextuales.
> Panorama analítico | Resumen y desgloses útiles derivados de datos ficticios, sin métricas decorativas.
> Maestro–detalle | Selección de personas y panel contextual real, conservando la lista visible.

### S3 — Accepted approach (verbatim proposal)
> Todas conservarían las capacidades requeridas, pero **no tendrían que mostrar los mismos componentes de la misma manera y al mismo tiempo**.

> Mi recomendación es diseñar primero las seis alternativas en propuestas visuales revisables y después trasladarlas al renderizador, manteniendo el núcleo y las exportaciones que ya funcionan.

### S4 — Retained original acceptance
> La IA propone **datos estructurados**, no código arbitrario que se ejecute a ciegas. Las vistas se renderizan a partir de componentes controlados.

> Componentes interactivos: menú/navegación, filtro, búsqueda o formulario de demostración; evita botones sin respuesta.

> Acción de seleccionar una dirección y exportar **JSON de `DesignSpec`, tokens JSON y CSS variables**.

> Vistas **desktop, tablet y mobile**, con cambio de ancho sin romper el layout.

> No confundas originalidad con extravagancia: cada alternativa debe tener una hipótesis UX y conservar legibilidad y accesibilidad.

All unchanged original v0.1 intent remains in AI_Design_Engine_Prompt_Maestro.md and odd/tasks/ai-design-engine.md. Preserve legacy DesignSpec acceptance, safe exports and offline demo; do not weaken functional/axe checks or present screenshot differences as creativity certification.

## Tasks
- T1 | S1–S4 | parent (explicit bounded continuation after worker stalls) | in_progress | Preserve existing Night Shift/Status Flow drafts; finish remaining four artboards and verify all six desktop/mobile/interactions before canvas. Up to two corrections per observed failure as explicitly proposed/approved. No worker relaunch or toolchain changes. Commit: pending.
- T2 | S2–S4 | foundation worker | pending | Additive optional presentation contract, compatibility, fictional data, shared per-preview state and reusable controls. Risk: item 3 (shared schema/renderer contracts). Commit: pending.
- T3 | S2–S4 | parallel disjoint family writers | pending | Implement all six production families from artboards using shared controller, no duplicated business state. Commit: pending.
- T4 | S1–S4 | integration worker + parent | pending | Wire routing/fallback, Stage presentation/compare copy, behavioral E2E, screenshots and visual diversity evidence; docs. Risk: item 3 (shared preview consumers). Commit: pending.
- T5 | S1–S4 | parent + independent verifier | pending | Full functional checks, isolated compatibility/security verification, final visual inspection and report. Risk: items 2 and 3 (untrusted spec and shared contracts). Commit: pending.

## Log
- L1: Original feedback: "Veo visualmente en las seis opciones que son muy genéricas e incluso similares".
- L2: Approval: "Adelante" to six visual directions first, then controlled-renderer redesign. Prior v0.1 functional PASS remains valid but did not establish perceptual design quality. No new model/network/assets/install requirement.
- L3: Read-only review of all six existing desktop screenshots confirmed repeated white bordered panels/table/form/nav and weak interaction distinction. No design sources/system detected by gentle_design list; skip system sync and do not invent existing brand tokens. Canvas initially absent.
- L4: Explorer mapped seams: preserve DesignPreview({spec}) API, optional validated presentation discriminator for legacy fallback, enrich fictional records, centralize controller; six modules differ by representation/interaction, not palette alone. Shared tests currently assume identical toolkits and three employees; update tests deliberately, retain schema/escaping/exports/independence/axe checks.
- L5: Implementation decisions (not added user requirements): keep schemaVersion1.0 and old shapes; add optional presentation enum and additive actual structure values with presentation/structure consistency. Legacy missing presentation uses unchanged old renderer. Demo chooses one each of operations-console/editorial-report/people-directory/status-board/workforce-analytics/master-detail. No pipeline-weight changes; fingerprint remains a metadata heuristic, not visual proof. Use twelve explicitly fictional people with role/location/joined data; board statuses Active/On leave/Onboarding; analytics derives all counts from records. No charts library, external images/fonts, drag/drop, persistence or provider/security redesign. Artboards are self-contained system fonts/inline SVG/JS and must be distinguishable without their labels. New UI uses actual contextual add, status-board move, selected-person inspector and data-derived graphics; preserve all capabilities via meaningful secondary controls instead of permanently duplicated form cards.
- L6: Parallel workers mwk4zs5u-9-zqaf and mwk4zs5w-a-sza1 both ended timed_out, each stalled four minutes generating tool arguments after3turns/7toolcalls. Both report extension warnings, not a proven root cause. No correction/testing verdict returned. Actual Git state: only design/ and this feature doc untracked; drafts01-night-shift.html and04-status-flow.html exist. No production files changed. No child active/uncertain after result/list read. No retry/relaunch, toolchain repair, extra verification or replacement writer performed. T1 blocked for explicit parent-executor continuation; prior baseline5994452 preserved.
- L7: Human "Adelante" accepted the preceding scoped continuation: parent completes remaining four proposals, checks all six desktop/mobile and opens canvas before Studio changes, up to two corrections per proven failure. Confirmed no active/uncertain child; preserved both draft files. No production source mutation in this first part.
