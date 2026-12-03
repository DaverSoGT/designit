# Adaptive reference brief

These are three exploratory design references, not generated specs, renderer templates, live services, or the nine actual proposals (T4 is pending). Content is fictional and illustrative. No client facts or measured outcomes are implied. No project design sources or system were found at the parent’s design gate; no system sync was performed.

## Fictional contexts

- **Shared workshop:** members need to compare tool availability and plan a reservation. The workspace should prioritize the current task, state and next step, while making clear that these static examples do not reflect real availability or create bookings. Success would be finding a tool and understanding what remains before booking; this is a design intent, not observed research.
- **Public reading archive:** readers need to find and understand a short catalog entry. A readable index, descriptive labels and a recoverable search are more useful than promotional content. Success would be locating an example reading; content and titles are invented for this reference.

## Composition decisions and manual rationale

The contract supports narrative, collection, detail, form and explicit-source metrics; none of these examples invents a metric. The following are design mappings, not claims of rendered schema validation. Local cross-artboard links and prototype scripts are trusted reference navigation/interaction, not contract action values or executable model output.

1. **Availability index:** grid, three equal columns, offset grouping, balanced density, system typography; a primary collection spans two columns, with a secondary narrative in the remaining column. Desktop and narrow order: availability then planning context. The compact aligned rows prioritize comparison (`task-priority`, `hierarchy`); example states are labeled (`truthful-content`). On narrow screens the groups stack without losing status (`adaptive-order`). Tradeoff: fewer reservation details up front.
2. **Reading archive:** one-column aligned stack, equal ratio, spacious density, serif typography; narrative followed by a local search form and primary collection, all start aligned and one column wide. Desktop and narrow order remain the same. Large editorial typography makes the index distinct without delaying the catalog behind imagery (`hierarchy`, `task-priority`). Search retains the query and reports no results (`accessible-interaction`); all records are illustrative (`truthful-content`). Tradeoff: less side-by-side comparison.
3. **Reservation split:** aligned two-column split with leading ratio, balanced density, system typography; primary form and secondary detail each span one column. Desktop and narrow order: form then context. The preview is explicitly local, with required labels and a known outcome (`accessible-interaction`, `truthful-content`); adjacent detail preserves decision context (`task-priority`). Tradeoff: seeing fewer tools at once.

All sections use start alignment; three colors per board represent background, text and accent. The compositions intentionally reuse primitives rather than prescribing three new renderer families. Typography, spacing, borders and local interactions are trusted visual skin, not additional user-adjustable contract fields. Responsive reflow is represented, but the future renderer must implement all accepted contract fields and support arbitrary valid orders, not copy these layouts. No accessibility conformance or usability validation is implied by this rationale.
