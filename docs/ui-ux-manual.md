# UI/UX manual: design for the task

Use this guide to develop and review task-focused interface directions, informed by references rather than copied from them.
It is advisory repository guidance for people and agents. The real provider includes a compact, versioned selection of criteria derived from this manual in its prompt; it does **not** read or inject the full manual at runtime. See [generation guidance](generation-guidance.md) for the integration and its limits.
Legacy v1 remains bounded to six controlled compositions. The separate adaptive workflow accepts nine proposals composed from bounded stack, split and grid primitives; neither workflow promises arbitrary generated interfaces. An adaptive proposal may additionally carry an optional free-mode document. Today it is only stored and validated and the workspace shows the structured proposal; any renderer must isolate it in a sandbox, and the structured spec remains the source of truth for its copy.
See the [Studio guide](studio.md) for what the existing previews actually do.

## Quick path

1. Name the audience, primary job, success condition, constraints and likely content ranges.
2. Choose a task pattern and sketch the information and interaction hierarchy before selecting a visual treatment.
3. Consult a few relevant sources; record what transfers, what does not and what still needs verification.
4. Develop distinct, coherent directions within the actual product and engine constraints.
5. Check representative content, states, adaptive behavior and accessibility; report unverified assumptions.

## Task-first non-negotiables

- Put the user's current work and its normal next action ahead of decoration.
  An introductory surface may need a prominent explanation; an operational workspace usually needs the work itself visible.
- Use meaningful labels and truthful content. Do not invent customers, metrics, claims, screenshots or evidence.
  Mark illustrative data as such.
- Keep actions near their objects and make consequential outcomes clear before commitment.
- Reuse applicable brand, component and platform conventions. Explain exceptions rather than treating a trend as a rule.
- Give each direction a reasoned visual idea that supports its job, not just a different palette or font.
- Treat references as prompts for judgment, not proof that a pattern will work for this audience.

## Build the hierarchy

Start with the information needed to act, compare or understand. Separate the page title, section headings,
body copy, labels and primary action into recognizable roles. Place related information together; use alignment,
spacing and headings before adding boundaries. Show important status and identifying information where decisions occur.
Reserve strongest emphasis for the current task, not every element. Density should reflect frequency and consequence:
a repeated expert workflow can be compact, while an unfamiliar decision may need context and breathing room.

### Typography, color and layout

- Start with existing type and spacing tokens. Choose readable measure, line height and contrast for the actual content;
  let long headings and labels wrap rather than forcing fixed line counts.
- Use color for meaningful roles and states; pair status colors with text or another cue. Keep focus distinguishable from selection.
- As accessibility targets, normal text generally needs 4.5:1 contrast, large text 3:1, and necessary control and state
  indicators generally 3:1 against adjacent colors, subject to WCAG exceptions. Ratios alone do not establish conformance.
- Align comparable values and units; choose boundaries, cards and elevation when they reveal real relationships.
- Use authentic, authorized imagery where it explains something. A purposeful text-led layout is preferable to misleading imagery.

## Choose a pattern for the job

These are starting points, not universal aesthetic rules. One surface may combine patterns; make the leading job clear.

| Pattern                    | Job and fit                                                                | Tradeoff to manage                                                                 |
| -------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Aligned list or table      | Scan and compare records with shared attributes.                           | Dense columns can be difficult on narrow screens; preserve key values and actions. |
| Search and filter results  | Find an item in a sizable collection; show scope, sort and active filters. | Filtering can hide results; retain criteria and offer clear recovery.              |
| Preview or card collection | Recognize visual items or scan summaries with a shared structure.          | Cards can weaken attribute comparison and consume space.                           |
| Master–detail              | Select a record and inspect or edit it while retaining context.            | Split views need a deliberate small-screen transition and return path.             |
| Board or lanes             | Track items through meaningful states or stages.                           | Long lanes and state changes need accessible controls and scrolling.               |
| Focused form or action     | Complete a specific operation with clear inputs and consequences.          | Over-simplification can hide dependencies, validation or recovery.                 |
| Editorial or narrative     | Read, understand or decide using a guided explanation.                     | A long introduction can delay routine work; make wayfinding and next steps clear.  |
| Analytical overview        | Interpret trustworthy measures and act on a question.                      | Metrics require clear scope and freshness; decorative or invented figures mislead. |

For large result sets, choose pagination, explicit loading or continuous scrolling according to the job and return behavior.
Preserve query, filters, sort and place on return where supported; keep essential controls reachable and state honest.

## Make directions meaningfully different

Compare directions by what they put first, how information is grouped, how the user navigates and acts,
and how much detail appears at once. For example, a roster may prioritize aligned comparison, a directory recognition,
and a master–detail view contextual editing. Each can use the same brand while making a different task tradeoff.
Vary composition, information hierarchy and interaction when the job justifies it; changing only colors is not structural diversity.
Do not force variety at the cost of clarity, fabricate capabilities, or imply that these examples add engine compositions.

## Adaptive behavior and accessibility

- Reorganize navigation and content for available space rather than simply shrinking a desktop layout.
  Retain the primary action, identifying information and decision-critical values.
- Support long content, translated labels and text at 200% zoom without clipping essential information.
  Keep reading and keyboard order meaningful when the visual layout changes.
- Use semantic links, buttons and labeled inputs. Make essential actions keyboard accessible without hover;
  provide visible focus and accessible names, including for icon-only controls.
- Move focus appropriately into overlays and return it to the trigger when possible; make dismissal and unsaved work understandable.
- Aim for comfortable touch targets. WCAG 2.2 AA includes a 24 by 24 CSS-pixel minimum with spacing and other exceptions;
  target dimensions alone do not prove accessibility.
- Respect reduced-motion preferences. Never make animation or color the only signal of a change.
- Verify against the applicable WCAG criteria and actual implementation; automated checks and token ratios are not certification.

## Design the states

| State                     | Useful response                                                                                       |
| ------------------------- | ----------------------------------------------------------------------------------------------------- |
| Empty collection          | Explain what belongs here and offer an available first action.                                        |
| No results                | Retain the query and filters; offer a way to broaden or clear them.                                   |
| Loading                   | Identify what is loading and preserve useful context where possible.                                  |
| Partial, stale or missing | Identify the limitation or known update time; distinguish missing data from a real zero.              |
| Error                     | Say what failed, whether work was saved and how to recover; retain input when possible.               |
| Disabled or unavailable   | Explain the reason and a path forward where possible, without relying on focus of a disabled control. |
| Success or changed status | Confirm only known outcomes and expose relevant feedback to assistive technology.                     |

## Source library

Use a source for its role, not as an interchangeable authority. Standards define criteria; research informs hypotheses;
practice and editorial articles suggest techniques; galleries provide visual and interaction inspiration, not usability proof.
Check publication dates, context, licensing and applicability before adapting a reference.

| Source                                                    | Type and useful role                                           | Limitation                                                                                              |
| --------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| [WCAG 2.2](https://www.w3.org/TR/WCAG22/)                 | Standard: accessibility success criteria and definitions.      | Applying individual examples or ratios is not a conformance assessment.                                 |
| [Nielsen Norman Group](https://www.nngroup.com/articles/) | Research-oriented usability articles and principles.           | Findings depend on study context; check the underlying evidence and fit.                                |
| [Smashing Magazine](https://www.smashingmagazine.com/)    | Practice/editorial articles on web design, development and UX. | Individual advice varies by author, date and implementation context.                                    |
| [UX Collective](https://uxdesign.cc/)                     | Editorial community perspectives on UX practice.               | Contributor opinions are not necessarily research or broadly validated.                                 |
| [Adobe XD Ideas](https://xd.adobe.com/ideas/)             | Editorial design, prototyping and technology ideas.            | Product-specific context and age may limit relevance; no recent update is assumed.                      |
| [Justinmind](https://www.justinmind.com/blog/)            | Practice-oriented tutorials and prototyping ideas.             | Vendor perspective and tool-specific steps may not transfer.                                            |
| [Flywheel's Layout Blog](https://getflywheel.com/layout/) | Editorial how-tos and design/UX ideas.                         | The supplied URL returned WP Engine Blog content; verify the current destination and article relevance. |
| [Awwwards](https://www.awwwards.com/)                     | Inspiration: awarded visual and interaction examples.          | Awards and polished presentation do not establish accessibility or task success.                        |
| [Dribbble](https://dribbble.com/)                         | Inspiration: visual concepts and designer portfolios.          | Landing-page extraction failed; static shots may omit real states, behavior and usability.              |
| [Behance](https://www.behance.net/)                       | Inspiration: portfolios and project presentations.             | Landing page returned 403; case studies may be curated and omit constraints or outcomes.                |
| [Mobbin](https://mobbin.com/)                             | Inspiration: existing product flows and interface patterns.    | Access and coverage may vary; screenshots alone do not validate a pattern or license reuse.             |

This is an initial curated list, not a completed research review. Access observations above describe the supplied landing-page
checks, not every linked article or the current availability of each service. No visual or screenshot validation was performed.
Do not infer that a source was fully reviewed or that a design is validated because it appears in a gallery.

## Reference analysis template

Use one entry per actual reference; leave unknown fields explicit rather than inventing a completed analysis.

```text
Reference title / URL:
Author or organization:
Publication or update date (if known):
Access date:
Observed lesson and context:
Adaptation for this task and audience:
Tradeoff or limitation:
Verification needed / evidence available:
```

## Agent workflow

1. Read the brief and relevant product conventions; identify the job, audience, constraints and what is unknown.
2. Pick candidate patterns based on fit and tradeoffs, then consult relevant sources using the template above.
3. Propose directions with distinct hierarchy, composition and interaction where useful; explain why each serves the task.
4. Map realistic content, core actions, states, narrow layouts and keyboard behavior. Flag unsupported capabilities.
5. Review against the checklist and distinguish observed checks from recommendations or assumptions.
6. Work within the applicable contract: six controlled legacy v1 compositions or the adaptive contract's bounded primitives and nine-proposal bundle. Neither permits arbitrary layout in the tool's own page; a free-mode document is authored layout that, once a renderer exists, must only be rendered inside an isolated sandbox (see `docs/adaptive-engine.md`) and must still meet this manual and the accessibility checklist.

## Acceptance checklist

- [ ] The primary job, audience, success condition and constraints are explicit.
- [ ] The main information and action are easy to find; labels and content are truthful.
- [ ] Pattern choices include fit and tradeoffs, not an aesthetic ban or a single default for every task.
- [ ] Directions differ meaningfully in hierarchy, composition or interaction when the task supports it.
- [ ] Realistic content, loading, empty, no-results, error and relevant feedback states are considered.
- [ ] Narrow layouts, keyboard access, focus, contrast and reduced motion are addressed and verification gaps stated.
- [ ] References are attributed; observations, adaptations and limitations are separated from evidence of success.
- [ ] Claims match checks actually performed; advisory guidance is not presented as an implemented runtime rule.
