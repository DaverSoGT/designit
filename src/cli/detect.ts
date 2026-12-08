import {
  PROJECT_PROFILE_VERSION,
  ProjectProfileSchema,
  type Evidence,
  type ProjectProfile,
} from "../core/project-profile";
import { clip } from "./detect/common";
import { limitsOf, loadProject, type DetectOptions } from "./detect/scan";

/**
 * `designit detect [--root <dir>]`: reads an existing project and prints a
 * `ProjectProfile` (see src/core/project-profile.ts) as one JSON line: the
 * probable surface kind, the framework and libraries, the screens, the design
 * tokens and the component inventory, each with the file and reason behind it.
 *
 * One module per concern in src/cli/detect/:
 *   scan        the safe filesystem walk, what may be opened, the read caps
 *   manifest    framework and libraries from package.json / pubspec.yaml
 *   routes      screens and routes
 *   surface     signals and scoring of the surface kind
 *   tokens      design tokens (literal.ts reads config object literals)
 *   components  the component inventory
 *   cli         usage text and arguments
 * This file composes them. Everything is deterministic and offline: names,
 * manifests and a few regular expressions; no network, no code execution.
 */

export * from "./detect/cli";
export { DetectError, isSecretName, type DetectOptions } from "./detect/scan";

const clipEvidence = (item: Evidence): Evidence => ({
  path: clip(item.path, 500),
  reason: clip(item.reason, 500),
});

export async function detectProject(
  rootInput: string,
  options: DetectOptions = {},
): Promise<ProjectProfile> {
  const project = await loadProject(rootInput, options);
  // Slice (a): only the safe scan exists; the analyzers land in the next slices.
  const surface: ProjectProfile["surface"] = {
    kind: "unknown",
    confidence: "low",
    alternatives: [],
    evidence: [{ path: ".", reason: "no analysis yet" }],
  };

  const profile: ProjectProfile = {
    schemaVersion: PROJECT_PROFILE_VERSION,
    root: project.realRoot,
    surface: {
      ...surface,
      evidence: surface.evidence.map(clipEvidence),
      alternatives: surface.alternatives.map((item) => ({
        kind: item.kind,
        evidence: item.evidence.map(clipEvidence),
      })),
    },
    framework: { name: "unknown", libraries: [], evidence: [] },
    screens: [],
    tokens: { colors: [], fonts: [], spacing: [] },
    components: [],
    limits: limitsOf(project),
  };
  return ProjectProfileSchema.parse(profile);
}
