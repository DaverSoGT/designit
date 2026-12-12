// Pure helpers for scripts/release-check.mjs (kept separate so they can be unit
// tested without git, npm or a tarball).

/** Files the release tarball must contain, relative to the package root. */
export const REQUIRED_ENTRIES = [
  "dist-cli/designit.js",
  "dist/index.html",
  "agents/design-concepts.md",
  "agents/design-concepts-fallback.md",
  "agents/design-implementer.md",
  "agents/design-implementer-fallback.md",
  "agents/design-verifier.md",
  "skills/designit/SKILL.md",
  // The license of the axe-core engine embedded in dist-cli/designit.js (MPL-2.0).
  "THIRD_PARTY_NOTICES.md",
];

const SUFFIX_NOTE = "digits only, no prerelease or build suffix";

/**
 * Checks that a release tag is `v` + the package.json version, and that both
 * are plain X.Y.Z (digits only: prerelease and build suffixes are not releases).
 * Keep in step with the `tags:` filter of .github/workflows/release.yml.
 * @param {string} tag
 * @param {string} version
 * @returns {{ ok: true } | { ok: false, message: string }}
 */
export function checkTag(tag, version) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    return {
      ok: false,
      message: `package.json version ${version} must be exactly X.Y.Z (${SUFFIX_NOTE}).`,
    };
  }
  const expected = `v${version}`;
  if (!tag.startsWith("v")) {
    return {
      ok: false,
      message: `Tag ${tag} must start with "v" (expected tag ${expected}).`,
    };
  }
  if (!/^v\d+\.\d+\.\d+$/.test(tag)) {
    return {
      ok: false,
      message: `Tag ${tag} must be exactly vX.Y.Z (${SUFFIX_NOTE}).`,
    };
  }
  if (tag !== expected) {
    return {
      ok: false,
      message: `Tag ${tag} does not match package.json version ${version} (expected tag ${expected}). Run \`npm version\` and push the new tag.`,
    };
  }
  return { ok: true };
}

const PACKAGE_ROOT = "package/";

/**
 * Turns `tar -tzf` output of an `npm pack` tarball into package-relative file
 * paths. Only entries under the npm package root `package/` count (npm strips
 * that first path component on install); anything at the archive root or under
 * another top directory is dropped, as are blank lines and directory entries.
 * Names stay exact, never trimmed.
 * @param {string} listing
 * @returns {string[]}
 */
export function parseTarListing(listing) {
  return listing
    .split("\n")
    .filter((line) => line.startsWith(PACKAGE_ROOT) && !line.endsWith("/"))
    .map((line) => line.slice(PACKAGE_ROOT.length));
}

/**
 * Checks that a `tar -tzf` listing contains every required entry under `package/`.
 * @param {string} listing
 * @returns {{ ok: true } | { ok: false, message: string }}
 */
export function checkTarballEntries(listing) {
  const present = new Set(parseTarListing(listing));
  const missing = REQUIRED_ENTRIES.filter((entry) => !present.has(entry));
  if (missing.length > 0) {
    return {
      ok: false,
      message: `The tarball is missing required entries: ${missing.join(", ")}`,
    };
  }
  return { ok: true };
}
