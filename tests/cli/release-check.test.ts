import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  REQUIRED_ENTRIES,
  checkTag,
  checkTarballEntries,
  parseTarListing,
  // @ts-expect-error plain ESM script helper, no declaration file
} from "../../scripts/release-check-lib.mjs";

const root = process.cwd();
const script = join(root, "scripts", "release-check.mjs");
const version: string = JSON.parse(
  readFileSync(join(root, "package.json"), "utf8"),
).version;

/** A listing as `tar -tzf` prints it for an `npm pack` tarball. */
const FULL_LISTING = REQUIRED_ENTRIES.map(
  (entry: string) => `package/${entry}`,
);

describe("checkTag", () => {
  it("passes when the tag is v + the package version", () => {
    expect(checkTag("v0.1.0", "0.1.0")).toEqual({ ok: true });
    expect(checkTag("v12.3.45", "12.3.45")).toEqual({ ok: true });
  });

  it("fails with both versions in the message when they differ", () => {
    expect(checkTag("v0.2.0", "0.1.0")).toEqual({
      ok: false,
      message:
        "Tag v0.2.0 does not match package.json version 0.1.0 (expected tag v0.1.0). Run `npm version` and push the new tag.",
    });
  });

  it("fails when the tag has no v prefix", () => {
    expect(checkTag("0.1.0", "0.1.0")).toEqual({
      ok: false,
      message: 'Tag 0.1.0 must start with "v" (expected tag v0.1.0).',
    });
  });

  it.each([
    "v0.2.0-rc.1",
    "v0.2.0+build.5",
    "vfoo.bar.baz",
    "v1.2",
    "v1.2.3.4",
    "v01.2.x",
  ])("rejects %s: only vX.Y.Z tags are releases", (tag) => {
    expect(checkTag(tag, "0.2.0")).toEqual({
      ok: false,
      message: `Tag ${tag} must be exactly vX.Y.Z (digits only, no prerelease or build suffix).`,
    });
  });

  it("rejects a prerelease tag even when it equals the package version", () => {
    expect(checkTag("v0.2.0-rc.1", "0.2.0-rc.1")).toEqual({
      ok: false,
      message:
        "package.json version 0.2.0-rc.1 must be exactly X.Y.Z (digits only, no prerelease or build suffix).",
    });
  });

  it("rejects a package version that is not X.Y.Z", () => {
    expect(checkTag("v1.0", "1.0")).toEqual({
      ok: false,
      message:
        "package.json version 1.0 must be exactly X.Y.Z (digits only, no prerelease or build suffix).",
    });
  });

  it("fails on an empty tag", () => {
    expect(checkTag("", "0.1.0")).toEqual({
      ok: false,
      message: 'Tag  must start with "v" (expected tag v0.1.0).',
    });
  });
});

describe("release workflow trigger", () => {
  it("fires only on vX.Y.Z tags (the same shape checkTag accepts)", () => {
    const yaml = readFileSync(
      join(root, ".github", "workflows", "release.yml"),
      "utf8",
    );
    const entries = [
      ...yaml.matchAll(/^\s*tags:\s*\n((?:\s+-\s+.+\n)+)/gm),
    ].flatMap((m) =>
      (m[1] ?? "")
        .split("\n")
        .map((l) => l.replace(/^\s*-\s+["']?(.*?)["']?\s*$/, "$1"))
        .filter(Boolean),
    );
    expect(entries).toEqual(["v[0-9]+.[0-9]+.[0-9]+"]);
  });
});

describe("release workflow jobs", () => {
  const yaml = readFileSync(
    join(root, ".github", "workflows", "release.yml"),
    "utf8",
  );
  const buildStart = yaml.indexOf("\n  build:\n");
  const publishStart = yaml.indexOf("\n  publish:\n");
  const head = yaml.slice(0, buildStart);
  const build = yaml.slice(buildStart, publishStart);
  const publish = yaml.slice(publishStart);

  it("has exactly two jobs, build then publish", () => {
    expect(buildStart).toBeGreaterThan(-1);
    expect(publishStart).toBeGreaterThan(buildStart);
    const jobs = yaml.slice(yaml.indexOf("\njobs:\n"));
    expect(jobs.match(/^ {2}[a-z][\w-]*:\s*$/gm)).toEqual([
      "  build:",
      "  publish:",
    ]);
  });

  it("grants nothing but read access at the workflow level", () => {
    expect(head).toMatch(/^permissions:\n {2}contents: read\n/m);
    expect(head).not.toMatch(/: write/);
  });

  it("keeps the per-tag concurrency without cancelling", () => {
    expect(head).toContain("group: release-${{ github.ref }}");
    expect(head).toContain("cancel-in-progress: false");
  });

  describe("build job (runs repository code, read-only)", () => {
    it("has read-only contents permission and no write access", () => {
      expect(build).toMatch(/^ {4}permissions:\n {6}contents: read\n/m);
      expect(build).not.toMatch(/: write/);
    });

    it("checks out without persisting the credential", () => {
      expect(build.match(/actions\/checkout@/g)).toHaveLength(1);
      expect(build).toMatch(
        /actions\/checkout@v4\n\s+with:\n\s+persist-credentials: false/,
      );
    });

    it("never touches gh, the release or the token", () => {
      expect(build).not.toContain("gh release");
      expect(build).not.toContain("GH_TOKEN");
      expect(build).not.toContain("github.token");
    });

    it("runs the gates in order, then records outputs and uploads", () => {
      const order = [
        "release-check.mjs tag",
        "npm ci",
        "npm run typecheck",
        "npx vitest run",
        "npm pack",
        "release-check.mjs tarball",
        "git rev-parse HEAD",
        "actions/upload-artifact@v4",
      ].map((text) => build.indexOf(text));
      expect(order.every((i) => i >= 0)).toBe(true);
      expect([...order].sort((x, y) => x - y)).toEqual(order);
    });

    it("exposes the built commit and the tarball name as outputs", () => {
      expect(build).toMatch(/^ {4}outputs:\n(?: {6}.+\n)*? {6}built_sha: /m);
      expect(build).toMatch(/^ {4}outputs:\n(?: {6}.+\n)*? {6}tarball: /m);
      expect(build).toContain('echo "sha=$(git rev-parse HEAD)"');
      expect(build.match(/git rev-parse HEAD/g)).toHaveLength(1);
      expect(build).not.toContain("$GITHUB_SHA");
    });

    it("uploads the tarball as a short-lived artifact that must exist", () => {
      const upload = build.slice(build.indexOf("actions/upload-artifact@v4"));
      expect(upload).toMatch(/if-no-files-found: error/);
      expect(upload).toMatch(/retention-days: \d+/);
      expect(upload).toMatch(/name: release-tarball/);
      expect(upload).toContain("path: ${{ steps.built.outputs.tarball }}");
    });
  });

  describe("publish job (writes, runs no repository code)", () => {
    it("needs build and is the only place with write access", () => {
      expect(publish).toMatch(/^ {4}needs: build$/m);
      expect(publish).toMatch(/^ {4}permissions:\n {6}contents: write\n/m);
      expect(yaml.match(/contents: write/g)).toHaveLength(1);
    });

    it("has no checkout, npm, node or repository scripts", () => {
      expect(publish).not.toContain("actions/checkout");
      expect(publish).not.toContain("actions/setup-node");
      expect(publish).not.toMatch(/\bnpm\b|\bnpx\b|\bnode\b/);
      expect(publish).not.toContain("scripts/");
      expect(publish).not.toContain("git rev-parse");
    });

    it("downloads the tarball artifact the build job uploaded", () => {
      expect(publish).toContain("actions/download-artifact@v4");
      expect(publish).toMatch(/name: release-tarball/);
    });

    it("passes expressions through env, never into shell source", () => {
      const run = [...publish.matchAll(/run: \|\n((?: {10}.*\n|\n)+)/g)]
        .map((m) => m[1])
        .join("");
      expect(run).not.toContain("${{");
      expect(publish).toContain(
        "BUILT_SHA: ${{ needs.build.outputs.built_sha }}",
      );
      expect(publish).toContain("TARBALL: ${{ needs.build.outputs.tarball }}");
    });

    it("creates a draft, never lets gh create or delete the tag", () => {
      expect(publish).toMatch(
        /gh release create "\$TAG"[^\n]*\\\n(?:.*\\\n)*.*--verify-tag/,
      );
      expect(publish).toMatch(
        /gh release create "\$TAG"[^\n]*\\\n(?:.*\\\n)*.*--draft/,
      );
      expect(yaml).not.toContain("--cleanup-tag");
    });

    it("targets the built commit from the build output, not the default branch", () => {
      expect(publish).toMatch(
        /gh release create "\$TAG"[^\n]*\\\n(?:.*\\\n)*.*--target "\$BUILT_SHA"/,
      );
      expect(publish).not.toMatch(/BUILT_SHA=/);
      expect(yaml).not.toContain("$GITHUB_SHA");
    });

    it("targets the repository explicitly since there is no checkout", () => {
      const calls = publish.match(/gh release (create|delete|edit)/g) ?? [];
      expect(calls).toHaveLength(3);
      expect(publish.match(/-R "\$GITHUB_REPOSITORY"/g)).toHaveLength(3);
    });

    it("reads and peels the tag through the authenticated API", () => {
      expect(yaml).not.toContain("git ls-remote");
      expect(publish).not.toContain("origin");
      expect(publish).toContain(
        'gh api "repos/${GITHUB_REPOSITORY}/git/ref/tags/${TAG}"',
      );
      expect(publish).toContain(
        'gh api "repos/${GITHUB_REPOSITORY}/git/tags/${sha}"',
      );
      expect(publish).toContain('"$type" = tag');
      expect(publish).toContain('"$type" = commit');
    });

    it("checks the tag before the draft, again after it, then publishes", () => {
      const calls = [...publish.matchAll(/\$\(remote_tag_sha\)/g)].map(
        (m) => m.index,
      );
      const create = publish.indexOf("gh release create");
      expect(calls).toHaveLength(2);
      expect(calls[0]).toBeLessThan(create);
      expect(calls[1]).toBeGreaterThan(create);
      expect(publish.match(/!= "\$BUILT_SHA"/g)).toHaveLength(2);
    });

    it("deletes only the draft when the tag moved, fails there, and publishes only after", () => {
      const create = publish.indexOf("gh release create");
      const del = publish.indexOf('gh release delete "$TAG"');
      const edit = publish.indexOf('gh release edit "$TAG"');
      expect(publish).toContain(
        'gh release delete "$TAG" -R "$GITHUB_REPOSITORY" --yes',
      );
      expect(publish).toContain(
        'gh release edit "$TAG" -R "$GITHUB_REPOSITORY" --draft=false',
      );
      expect(del).toBeGreaterThan(create);
      expect(edit).toBeGreaterThan(del);
      // The branch that holds the delete call: from the call to its closing `fi`.
      const branch = publish.slice(del, publish.indexOf("\n          fi", del));
      expect(branch).toContain("exit 1");
      expect(branch).not.toContain("--cleanup-tag");
      expect(branch).not.toContain("gh release edit");
    });
  });
});

describe("parseTarListing", () => {
  it("keeps names exact: no trimming of spaces", () => {
    expect(parseTarListing("package/a.md \npackage/ b.md\n")).toEqual([
      "a.md ",
      " b.md",
    ]);
  });

  it("drops entries that are not under package/", () => {
    expect(
      parseTarListing("package/a.md\nb.md\nother/c.md\nmypackage/d.md\n"),
    ).toEqual(["a.md"]);
  });

  it("strips the package/ prefix, blank lines and directory entries", () => {
    expect(
      parseTarListing(
        "package/LICENSE\npackage/dist/\npackage/dist/index.html\n\n",
      ),
    ).toEqual(["LICENSE", "dist/index.html"]);
  });
});

describe("checkTarballEntries", () => {
  it("requires the CLI bundle, the five agents and the skill", () => {
    expect(REQUIRED_ENTRIES).toEqual(
      expect.arrayContaining([
        "dist-cli/designit.js",
        "agents/design-concepts.md",
        "agents/design-concepts-fallback.md",
        "agents/design-implementer.md",
        "agents/design-implementer-fallback.md",
        "agents/design-verifier.md",
        "skills/designit/SKILL.md",
      ]),
    );
  });

  it("passes for a complete listing", () => {
    expect(checkTarballEntries(FULL_LISTING.join("\n"))).toEqual({ ok: true });
  });

  it("fails naming the missing entry", () => {
    const listing = FULL_LISTING.filter(
      (e: string) => e !== "package/skills/designit/SKILL.md",
    ).join("\n");
    expect(checkTarballEntries(listing)).toEqual({
      ok: false,
      message:
        "The tarball is missing required entries: skills/designit/SKILL.md",
    });
  });

  it("requires the third-party notice that ships the embedded axe-core license", () => {
    expect(REQUIRED_ENTRIES).toContain("THIRD_PARTY_NOTICES.md");
    const listing = FULL_LISTING.filter(
      (e: string) => e !== "package/THIRD_PARTY_NOTICES.md",
    ).join("\n");
    expect(checkTarballEntries(listing)).toEqual({
      ok: false,
      message:
        "The tarball is missing required entries: THIRD_PARTY_NOTICES.md",
    });
  });

  it("requires the built studio entry (dist/index.html)", () => {
    expect(REQUIRED_ENTRIES).toContain("dist/index.html");
    const listing = FULL_LISTING.filter(
      (e: string) => e !== "package/dist/index.html",
    ).join("\n");
    expect(checkTarballEntries(listing)).toEqual({
      ok: false,
      message: "The tarball is missing required entries: dist/index.html",
    });
  });

  it("rejects a listing whose required files are at the archive root", () => {
    const result = checkTarballEntries(REQUIRED_ENTRIES.join("\n"));
    expect(result.ok).toBe(false);
    for (const entry of REQUIRED_ENTRIES)
      expect(result.message).toContain(entry);
  });

  it("rejects required files under a top directory other than package/", () => {
    const listing = REQUIRED_ENTRIES.map((e: string) => `other/${e}`).join(
      "\n",
    );
    const result = checkTarballEntries(listing);
    expect(result.ok).toBe(false);
    for (const entry of REQUIRED_ENTRIES)
      expect(result.message).toContain(entry);
  });

  it("names every missing entry", () => {
    const result = checkTarballEntries("package/package.json\n");
    expect(result.ok).toBe(false);
    for (const entry of REQUIRED_ENTRIES)
      expect(result.message).toContain(entry);
  });
});

describe("release-check CLI", () => {
  const scratch: string[] = [];
  afterAll(() => {
    for (const dir of scratch) rmSync(dir, { recursive: true, force: true });
  });
  const run = (...args: string[]) =>
    spawnSync(process.execPath, [script, ...args], {
      encoding: "utf8",
      cwd: root,
    });

  it("tag: prints nothing on stderr and exits 0 for the current version", () => {
    const result = run("tag", `v${version}`);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.stdout).toBe(`Tag v${version} matches package.json.\n`);
  });

  it("tag: exits 1 with the exact message for a mismatched tag", () => {
    const result = run("tag", "v99.0.0");
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      `release-check: Tag v99.0.0 does not match package.json version ${version} (expected tag v${version}). Run \`npm version\` and push the new tag.\n`,
    );
  });

  it("tag: exits 1 when the v prefix is missing", () => {
    const result = run("tag", version);
    expect(result.status).toBe(1);
    expect(result.stderr).toBe(
      `release-check: Tag ${version} must start with "v" (expected tag v${version}).\n`,
    );
  });

  it.each(["v0.1.0-rc.1", "vfoo"])(
    "tag: exits 1 for the non-release tag %s",
    (tag) => {
      const result = run("tag", tag);
      expect(result.status).toBe(1);
      expect(result.stdout).toBe("");
      expect(result.stderr).toBe(
        `release-check: Tag ${tag} must be exactly vX.Y.Z (digits only, no prerelease or build suffix).\n`,
      );
    },
  );

  it("exits 2 with usage when called wrongly", () => {
    for (const args of [[], ["tag"], ["nope", "x"], ["tarball"]]) {
      const result = run(...args);
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/^release-check: usage:/);
    }
  });

  /**
   * Builds a tarball of the required entries in the OS temp dir.
   * `without` leaves one entry out; `renamed` writes one entry under another
   * name; `root` is the top directory (npm pack uses "package"; "" puts the
   * entries at the archive root).
   */
  const makeTarball = (
    options: {
      without?: string;
      renamed?: { from: string; to: string };
      root?: string;
    } = {},
  ) => {
    const { without, renamed, root: top = "package" } = options;
    const dir = mkdtempSync(join(tmpdir(), "designit-release-check-"));
    scratch.push(dir);
    const files: string[] = [];
    for (const entry of REQUIRED_ENTRIES) {
      if (entry === without) continue;
      const name = renamed && entry === renamed.from ? renamed.to : entry;
      const file = join(dir, top, name);
      mkdirSync(join(file, ".."), { recursive: true });
      writeFileSync(file, "x");
      files.push(join(top, name));
    }
    const tgz = join(dir, "t.tgz");
    const tar = spawnSync("tar", ["-czf", tgz, "-C", dir, ...files]);
    expect(tar.status).toBe(0);
    return tgz;
  };

  it("tarball: exits 0 for a complete tarball", () => {
    const result = run("tarball", makeTarball());
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.stdout).toBe("Tarball contains every required entry.\n");
  });

  it("tarball: exits 1 naming the missing entry", () => {
    const result = run(
      "tarball",
      makeTarball({ without: "agents/design-verifier.md" }),
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toBe(
      "release-check: The tarball is missing required entries: agents/design-verifier.md\n",
    );
  });

  it("tarball: exits 1 for a near-match name (trailing space)", () => {
    const result = run(
      "tarball",
      makeTarball({
        renamed: {
          from: "agents/design-verifier.md",
          to: "agents/design-verifier.md ",
        },
      }),
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toBe(
      "release-check: The tarball is missing required entries: agents/design-verifier.md\n",
    );
  });

  it("tarball: exits 1 for a root-less tarball (no package/ prefix)", () => {
    const result = run("tarball", makeTarball({ root: "" }));
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      `release-check: The tarball is missing required entries: ${REQUIRED_ENTRIES.join(", ")}\n`,
    );
  });

  it("tarball: exits 1 for entries under another top directory", () => {
    const result = run("tarball", makeTarball({ root: "dist-pkg" }));
    expect(result.status).toBe(1);
    expect(result.stderr).toBe(
      `release-check: The tarball is missing required entries: ${REQUIRED_ENTRIES.join(", ")}\n`,
    );
  });

  it("tarball: exits 1 when the file cannot be read", () => {
    const result = run("tarball", join(tmpdir(), "designit-no-such.tgz"));
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/^release-check: Could not list the tarball/);
  });
});
