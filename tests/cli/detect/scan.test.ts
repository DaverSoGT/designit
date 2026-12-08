import { readFile, readdir, stat, symlink, writeFile } from "node:fs/promises";
import { rename } from "node:fs/promises";
import { join, sep } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { runCli } from "../../../src/cli/designit";
import { detectProject, isSecretName } from "../../../src/cli/detect";
import { ProjectProfileSchema } from "../../../src/core/project-profile";
import { opened } from "./fs-spy";
import {
  detect,
  io,
  landingFiles,
  outsideDir,
  pkg,
  project,
  scratchDir,
  spaFiles,
  useScratch,
} from "./helpers";

vi.mock("node:fs/promises", async (importOriginal) => {
  const { wrapFs } = await import("./fs-spy");
  return wrapFs(await importOriginal<typeof import("node:fs/promises")>());
});

useScratch();

/** Paths opened under a project, relative to its root. */
const openedIn = (root: string) =>
  opened.paths
    .filter((path) => path.startsWith(root + sep))
    .map((path) =>
      path
        .slice(root.length + 1)
        .split(sep)
        .join("/"),
    );

describe("isSecretName", () => {
  it.each([
    [".env", [], true],
    [".env.local", [], true],
    ["prod.env", [], true],
    ["server.pem", [], true],
    ["server.key", [], true],
    ["bundle.p12", [], true],
    ["id_rsa", [], true],
    ["id_rsa.pub", [], true],
    [".npmrc", [], true],
    [".netrc", [], true],
    ["secrets.ts", [], true],
    ["credentials.json", [], true],
    ["db-password.txt", [], true],
    ["api-key.json", [], true],
    ["service-account.json", [], true],
    ["private-key.txt", [], true],
    ["secret-tokens.css", [], true],
    ["api-token.json", [], true],
    ["github-token.json", [], true],
    ["token.txt", [], true],
    ["auth-token.ts", [], true],
    ["tokens.json", [], true],
    ["tokens.json", ["src", "lib"], true],
    ["tokens.ts", ["app"], true],
    ["tokens.css", [], false],
    ["tokens.scss", ["src"], false],
    ["design-tokens.json", [], false],
    ["design-tokens.ts", ["src"], false],
    ["design-tokens.css", [], false],
    ["brand.tokens.json", [], false],
    ["tokens.json", ["styles"], false],
    ["tokens.js", ["theme"], false],
    ["tokens.ts", ["themes"], false],
    ["tokens.mjs", ["design-system"], false],
    ["tokens.cjs", ["src", "tokens"], false],
    ["access-token.css", [], false],
    ["tokens.styl", [], false],
    ["tokens.pcss", [], false],
    ["Button.tsx", [], false],
    ["package.json", [], false],
  ] as [string, string[], boolean][])(
    "%s under %j -> blocked: %s",
    (name, parents, blocked) => {
      expect(isSecretName(name, parents)).toBe(blocked);
    },
  );
});

describe("designit detect: safety", () => {
  const SECRETS = [
    "SENTINEL_ENV_VALUE",
    "SENTINEL_PEM_VALUE",
    "SENTINEL_KEY_VALUE",
    "SENTINEL_NPMRC_VALUE",
    "SENTINEL_SECRET_FILE",
    "SENTINEL_TOKEN_FILE",
    "SENTINEL_CRED_FILE",
    "SENTINEL_RSA_VALUE",
    "SENTINEL_OUTSIDE_VALUE",
  ];

  async function secretsProject() {
    const root = await project({
      ...spaFiles,
      ".env": "API=SENTINEL_ENV_VALUE\n--env-color: #010101\n",
      ".env.local": "API=SENTINEL_ENV_VALUE\n",
      "config/prod.env": "API=SENTINEL_ENV_VALUE\n",
      "secret.pem": "-----BEGIN-----SENTINEL_PEM_VALUE",
      "server.key": "SENTINEL_KEY_VALUE",
      "bundle.p12": "SENTINEL_KEY_VALUE",
      ".npmrc": "//registry/:_authToken=SENTINEL_NPMRC_VALUE",
      ".netrc": "password SENTINEL_NPMRC_VALUE",
      id_rsa: "SENTINEL_RSA_VALUE",
      "id_rsa.pub": "SENTINEL_RSA_VALUE",
      "src/secrets.ts": 'export const k = "SENTINEL_SECRET_FILE"; // #aa0000',
      "src/secret.css":
        ":root { --secret-color: #aa0001; /* SENTINEL_SECRET_FILE */ }",
      "src/auth-token.ts": 'export const t = "SENTINEL_TOKEN_FILE";',
      "credentials.json": '{"key":"SENTINEL_CRED_FILE"}',
      "src/credential-store.ts": 'export const c = "SENTINEL_CRED_FILE";',
    });
    const outside = await outsideDir();
    await writeFile(
      join(outside, "leak.ts"),
      'export const leak = "SENTINEL_OUTSIDE_VALUE"; // --leak: #bb0000',
    );
    await writeFile(
      join(outside, "leak.css"),
      ":root { --outside-color: #bb0001; } /* SENTINEL_OUTSIDE_VALUE */",
    );
    await symlink(join(outside, "leak.ts"), join(root, "src/leak.ts"));
    await symlink(join(outside, "leak.css"), join(root, "src/leak.css"));
    await symlink(outside, join(root, "src/linked"));
    return { root, outside };
  }

  it("never reads credential or environment files nor symlink targets outside the root", async () => {
    const { root, outside } = await secretsProject();
    opened.paths.length = 0;
    const { io: streams, out } = io();
    const result = await runCli(["detect", "--root", root], streams);
    expect(result.code).toBe(0);
    expect(out.stderr).toBe("");

    for (const sentinel of SECRETS) expect(out.stdout).not.toContain(sentinel);
    for (const name of [
      "--env-color",
      "--secret-color",
      "--leak",
      "--outside-color",
      "leak.ts",
      "secrets.ts",
      "auth-token",
      "credential",
    ])
      expect(out.stdout).not.toContain(name);

    // Nothing sensitive was even opened: only files inside the root, none of the blocked names.
    const forbidden = [
      /(^|[\\/])\.env/,
      /\.env$/,
      /\.pem$/,
      /\.key$/,
      /\.p12$/,
      /\.npmrc$/,
      /\.netrc$/,
      /id_rsa/,
      /secret/i,
      /credential/i,
      /token/i,
      /leak\./,
    ];
    const inScratch = opened.paths.filter((path) =>
      path.startsWith(scratchDir()),
    );
    expect(inScratch.length).toBeGreaterThan(0);
    for (const path of inScratch) {
      expect(path.startsWith(root + sep), path).toBe(true);
      expect(path.startsWith(outside), path).toBe(false);
      for (const pattern of forbidden)
        expect(pattern.test(path), path).toBe(false);
    }

    // The profile is still useful: the legitimate files were read.
    const profile = ProjectProfileSchema.parse(JSON.parse(out.stdout));
    expect(profile.limits.filesRead).toBeGreaterThan(0);
    expect(inScratch.map((path) => path.slice(root.length + 1))).toEqual(
      expect.arrayContaining(["package.json", "src/App.tsx"]),
    );
  });

  it("opens design-token sources and no other file with token in its name", async () => {
    const allowed = await project({
      "package.json": pkg({ react: "^19" }),
      "src/tokens.css": ":root { --brand-token-a: #010203; }",
      "src/design-tokens.scss": "$token-b: #040506;",
      "design-tokens.json": '{"color":{"brand":{"$value":"#070809"}}}',
      "brand.tokens.json": '{"color":{"ink":{"$value":"#0a0b0c"}}}',
      "styles/tokens.json": '{"color":{"sky":{"$value":"#0d0e0f"}}}',
      "theme/tokens.ts": 'export const tokens = { accent: "#101112" };',
      "design-system/tokens.js": 'module.exports = { warm: "#131415" };',
      "src/tokens/ok.css": ":root { --ok-color: #0f1011; }",
    });
    await detect(allowed);
    expect(openedIn(allowed)).toEqual(
      expect.arrayContaining([
        "src/tokens.css",
        "src/design-tokens.scss",
        "design-tokens.json",
        "brand.tokens.json",
        "styles/tokens.json",
        "theme/tokens.ts",
        "design-system/tokens.js",
        "src/tokens/ok.css",
      ]),
    );

    const blocked = await project({
      "package.json": pkg({ react: "^19" }),
      "api-token.json": '{"v":"SENTINEL_TOKEN_A","color":"#aa1111"}',
      "token.txt": "SENTINEL_TOKEN_B",
      "github-token.json": '{"v":"SENTINEL_TOKEN_C"}',
      "tokens.json":
        '{"color":{"$type":"color","$value":"#aa2222"},"v":"SENTINEL_TOKEN_D"}',
      "src/lib/tokens.json": '{"v":"SENTINEL_TOKEN_E"}',
      "src/access-token.ts": 'export const t = "SENTINEL_TOKEN_F"; // #aa3333',
      "src/secret-tokens.css": ":root { --x: #aa4444; } /* SENTINEL_TOKEN_G */",
      "src/token-store/inside.css":
        ":root { --y: #aa5555; } /* SENTINEL_TOKEN_H */",
    });
    opened.paths.length = 0;
    const { io: streams, out } = io();
    const result = await runCli(["detect", "--root", blocked], streams);
    expect(result.code).toBe(0);
    for (const letter of "ABCDEFGH")
      expect(out.stdout).not.toContain(`SENTINEL_TOKEN_${letter}`);
    for (const value of ["#aa1111", "#aa2222", "#aa3333", "#aa4444", "#aa5555"])
      expect(out.stdout).not.toContain(value);
    const names = openedIn(blocked);
    for (const name of [
      "api-token.json",
      "token.txt",
      "github-token.json",
      "tokens.json",
      "src/lib/tokens.json",
      "src/access-token.ts",
      "src/secret-tokens.css",
      "src/token-store/inside.css",
    ])
      expect(names, name).not.toContain(name);
    expect(names).toContain("package.json");
  });

  it("skips generated output (design-tool rounds, reports, test artifacts) and names it in the notes", async () => {
    const root = await project({
      ...spaFiles,
      "design/system.md": "# system",
      "design/taller/design.json": "{}",
      "design/taller/01-golpe.html": "<section>x</section>",
      "reports/index.html": "<section>x</section>",
      "playwright-report/index.html": "<section>x</section>",
      "test-results/page.html": "<section>x</section>",
      "storybook-static/index.html": "<section>x</section>",
      // not generated: a design folder without the tool's markers, a nested reports folder
      "src/design/components/Card.tsx": "export const Card = () => null;",
      "src/pages/reports/index.tsx": "export default () => null;",
    });
    const profile = await detect(root);
    expect(profile.limits.notes).toEqual(
      expect.arrayContaining([
        "generated:design",
        "generated:reports",
        "generated:playwright-report",
        "generated:test-results",
        "generated:storybook-static",
      ]),
    );
    expect(profile.limits.notes).not.toContain("generated:src/design");
    expect(profile.limits.notes).not.toContain("generated:src/pages/reports");
    // Skipping on purpose is not a truncation.
    expect(profile.limits.truncated).toBe(false);
    const read = openedIn(root);
    expect(read).toEqual(
      expect.arrayContaining([
        "src/design/components/Card.tsx",
        "src/pages/reports/index.tsx",
      ]),
    );
    for (const path of read)
      expect(path).not.toMatch(
        /^(design\/|reports\/|playwright-report\/|test-results\/|storybook-static\/)/,
      );
  });

  it("recognizes a design folder by its */design.json alone, and not one without markers", async () => {
    const marked = await project({
      ...spaFiles,
      "design/one/design.json": "{}",
      "design/one/index.html": "<section>x</section>",
    });
    expect((await detect(marked)).limits.notes).toContain("generated:design");
    const plain = await project({
      ...spaFiles,
      "design/notes.md": "x",
      "design/Button.tsx": "export const Button = () => null;",
    });
    expect((await detect(plain)).limits.notes).not.toContain(
      "generated:design",
    );
    expect(openedIn(plain)).toContain("design/Button.tsx");
  });

  it("skips test fixtures and mocks under a test directory, naming each as skipped:<path>", async () => {
    const html = "<section>x</section><section>y</section>";
    const root = await project({
      ...spaFiles,
      "tests/fixtures/poster.html": html,
      "tests/e2e/__fixtures__/a.html": html,
      "test/__mocks__/m.ts": "export const m = 1;",
      "src/__tests__/__snapshots__/s.html": html,
      "src/__tests__/Thing.test.tsx": "export {};",
      "e2e/test-fixtures/b.html": html,
      "spec/fixtures/c.html": html,
      "cypress/fixtures/d.html": html,
      // not under a test directory: a product folder with these names is still read
      "fixtures/seed.ts": "export const seed = 1;",
      "src/fixtures/Seed.tsx": "export const Seed = 1;",
      "src/__mocks__/api.ts": "export const api = 1;",
      "src/test-fixtures/z.ts": "export const z = 1;",
      // a test directory itself is still read
      "tests/helper.ts": "export const helper = 1;",
    });
    const profile = await detect(root);
    expect(profile.limits.notes).toEqual(
      expect.arrayContaining([
        "skipped:tests/fixtures",
        "skipped:tests/e2e/__fixtures__",
        "skipped:test/__mocks__",
        "skipped:src/__tests__/__snapshots__",
        "skipped:e2e/test-fixtures",
        "skipped:spec/fixtures",
        "skipped:cypress/fixtures",
      ]),
    );
    expect(
      profile.limits.notes.filter((note) => note.startsWith("skipped:")),
    ).toHaveLength(7);
    // Skipping on purpose is not a truncation.
    expect(profile.limits.truncated).toBe(false);
    // Outside a test directory nothing is skipped (a __mocks__ file is simply not source).
    expect(profile.limits.notes).not.toContain("skipped:src/__mocks__");
    const read = openedIn(root);
    expect(read).toEqual(
      expect.arrayContaining([
        "fixtures/seed.ts",
        "src/fixtures/Seed.tsx",
        "src/test-fixtures/z.ts",
        "tests/helper.ts",
      ]),
    );
    for (const path of read)
      expect(path).not.toMatch(
        /(^|\/)(tests?|__tests__|spec|e2e|cypress)\/(.*\/)?(__fixtures__|__mocks__|__snapshots__|fixtures|test-fixtures)\//,
      );
  });

  it("skips node_modules, .git and build output", async () => {
    const root = await project({
      ...landingFiles,
      "node_modules/pkg/Button.tsx": "export const Button = 1;",
      "node_modules/pkg/package.json": pkg({ recharts: "1" }),
      ".git/config": "[core]",
      "dist/Modal.tsx": "export const Modal = 1;",
      "build/Card.tsx": "export const Card = 1;",
      ".next/Toast.tsx": "export const Toast = 1;",
      ".nuxt/Badge.tsx": "export const Badge = 1;",
      "coverage/Icon.tsx": "export const Icon = 1;",
      "out/Tabs.tsx": "export const Tabs = 1;",
      "vendor/Dropdown.tsx": "export const Dropdown = 1;",
    });
    await detect(root);
    const read = openedIn(root);
    expect(read).toContain("package.json");
    for (const path of read)
      expect(path).not.toMatch(
        /^(node_modules|\.git|dist|build|\.next|\.nuxt|coverage|out|vendor)\//,
      );
  });

  it("is read-only: the project is byte for byte the same afterwards", async () => {
    const { root } = await secretsProject();
    const snapshot = async () => {
      const entries: string[] = [];
      const walk = async (dir: string) => {
        for (const entry of (await readdir(dir, { withFileTypes: true })).sort(
          (a, b) => a.name.localeCompare(b.name),
        )) {
          const full = join(dir, entry.name);
          if (entry.isDirectory()) await walk(full);
          else if (entry.isFile())
            entries.push(
              `${full}:${(await stat(full)).mtimeMs}:${(await readFile(full)).toString("base64")}`,
            );
          else entries.push(`${full}:link`);
        }
      };
      await walk(root);
      return entries;
    };
    const before = await snapshot();
    await detect(root);
    expect(await snapshot()).toEqual(before);
  });

  it("bounds the files read and reports the truncation", async () => {
    const many: Record<string, string> = {
      "package.json": pkg({ react: "1" }),
    };
    for (let index = 0; index < 30; index += 1)
      many[`src/components/Widget${index}.tsx`] =
        "export const W = () => null;";
    const root = await project(many);
    const small = await detectProject(root, { maxFiles: 5 });
    expect(small.limits.filesRead).toBeLessThanOrEqual(5);
    expect(small.limits.maxFiles).toBe(5);
    expect(small.limits.truncated).toBe(true);
    expect(small.limits.notes).toContain("file-count");
    ProjectProfileSchema.parse(small);

    const full = await detectProject(root);
    expect(full.limits.truncated).toBe(false);
    expect(full.limits.notes).toEqual([]);
  });

  it("reads at most maxFileBytes of a file and says so", async () => {
    const root = await project({
      "package.json": pkg({ react: "1" }),
      "src/big.css": `:root { --first: #111111; }\n${"/* pad */\n".repeat(5000)}:root { --last: #222222; }`,
    });
    const profile = await detectProject(root, { maxFileBytes: 2048 });
    expect(profile.limits.truncated).toBe(true);
    expect(profile.limits.maxFileBytes).toBe(2048);
    expect(profile.limits.notes).toContain("file:src/big.css");
    expect(profile.limits.bytesRead).toBeLessThanOrEqual(4 * 2048);
    expect(openedIn(root)).toContain("src/big.css");
  });

  it("does not read through a directory swapped for a symlink after the enumeration", async () => {
    const root = await project({ ...spaFiles, "src/theme.ts": "export {};" });
    const outside = await outsideDir();
    await writeFile(join(outside, "theme.ts"), 'const SWAPPED = "#abcdef";');
    let swapped = false;
    opened.before = async (path) => {
      if (swapped || !path.startsWith(join(root, "src") + sep)) return;
      swapped = true;
      await rename(join(root, "src"), join(root, "src.real"));
      await symlink(outside, join(root, "src"));
    };
    const { io: streams, out } = io();
    await runCli(["detect", "--root", root], streams);
    opened.before = undefined;
    expect(swapped).toBe(true);
    expect(out.stdout).not.toMatch(/SWAPPED|abcdef/);
    expect(out.stdout).toContain("symlink-outside-root");
  });

  it("applies the generated-output and fixture exclusions to a symlink's target", async () => {
    const root = await project({
      ...spaFiles,
      "reports/i.html": "<p>x</p>",
      "tests/fixtures/p.html": "<p>x</p>",
    });
    await symlink(join(root, "reports/i.html"), join(root, "src/a.html"));
    await symlink(
      join(root, "tests/fixtures/p.html"),
      join(root, "src/b.html"),
    );
    await detect(root);
    expect(openedIn(root).filter((p) => /^(reports|tests)\//.test(p))).toEqual(
      [],
    );
  });
});
