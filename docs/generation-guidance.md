# Manual-guided real generation

The real OpenAI provider sends a compact, versioned selection of [manual](ui-ux-manual.md) criteria in its system prompt. The model is instructed to choose criteria for the supplied brief and plan meaningful differences within the existing engine; this is guidance, not a usability assessment.

## Separate conversation workflow

The adaptive request pack embeds the independently versioned `adaptive-manual-1` catalog from `src/core/adaptive-guidance.json`, supported primitives and runtime JSON Schema. A user supplies it to their conversation agent; Studio does not call that agent. The six-direction provider prompt below is unchanged. See [adaptive workflow](adaptive-engine.md). Its optional free mode adds a diverge-first step (nine art-direction concepts before any content, with a validated no-repeat check) and three image sources (code-drawn SVG, project material, model-generated images marked illustrative); see [authoring free-mode proposals](agent-visual-walkthrough.md#authoring-free-mode-proposals).

## What reaches the model

`server/prompts/v1/generation.json` is the local catalog and identifies the manual headings behind its criteria. The provider sends it alongside the existing DesignSpec JSON Schema and the unchanged serialized generation request, including retry constraints. It does not read the full manual at runtime, browse external sources, classify tasks by keywords, or make an additional model call. The demo and custom providers do not receive this provider-specific prompt.

| Manual heading                         | Curated emphasis                                                                                |
| -------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Task-first non-negotiables             | Interpret the audience, job, constraints and content; prioritize work and truthful labels.      |
| Build the hierarchy                    | Group information and adjust emphasis and density to the task.                                  |
| Choose a pattern for the job           | Consider comparison, recognition and contextual editing with their tradeoffs.                   |
| Make directions meaningfully different | Plan hierarchy, grouping, navigation and action differences rather than palette-only variation. |
| Adaptive behavior and accessibility    | Consider narrow widths, readable content, keyboard access, focus and contrast.                  |
| Design the states                      | Consider relevant feedback without claiming unsupported behavior.                               |

## Boundaries and review

The six controlled presentations and existing schema remain the capability limit. The prompt does not add UI behavior, output fields, renderers or evidence of usability. Core validation, diversity evaluation and the bounded retry remain in force; model task-fit judgments cannot replace human review or accessibility testing. Mock provider tests verify the sent instructions and request, not the quality of real model output.

When updating the manual, review the curated prompt and its version separately; there is no automatic synchronization. External sources inform manual curation, not individual generation requests.
