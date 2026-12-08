import {
  PROJECT_PROFILE_VERSION,
  ProjectProfileSchema,
  type Evidence,
  type ProjectProfile,
} from "../core/project-profile";
import { analyzeComponents } from "./detect/components";
import { clip, compare } from "./detect/common";
import { analyzeManifest } from "./detect/manifest";
import { analyzeRoutes } from "./detect/routes";
import { limitsOf, loadProject, type DetectOptions } from "./detect/scan";
import { analyzeSurface } from "./detect/surface";
import { analyzeTokens } from "./detect/tokens";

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
export { classifyComponent } from "./detect/components";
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
  const manifest = analyzeManifest(project);
  const routes = analyzeRoutes(project, manifest);
  const surface = analyzeSurface(project, manifest, routes);
  const tokens = analyzeTokens(project);
  const components = analyzeComponents(project, manifest);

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
    framework: {
      name: manifest.frameworkName,
      libraries: manifest.libraries
        .sort((a, b) => compare(a.role, b.role) || compare(a.name, b.name))
        .slice(0, 60),
      evidence: manifest.frameworkEvidence.map(clipEvidence),
    },
    screens: routes.screens.slice(0, 200).map(({ name, route, path }) => ({
      name: clip(name, 100),
      ...(route !== undefined ? { route: clip(route, 300) } : {}),
      path,
    })),
    tokens: {
      colors: tokens.colors.slice(0, 100),
      fonts: tokens.fonts.slice(0, 100),
      spacing: tokens.spacing.slice(0, 100),
    },
    components,
    limits: limitsOf(project),
  };
  return ProjectProfileSchema.parse(profile);
}
