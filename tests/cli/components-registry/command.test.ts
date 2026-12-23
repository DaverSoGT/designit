import { lstat, readFile } from "node:fs/promises";
import { join, sep } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { registerComponents } from "../../../src/cli/components-registry";
import { ComponentRegistrySchema } from "../../../src/core/component-registry";
import { opened } from "../detect/fs-spy";
import {
  detect,
  pkg,
  project,
  scratchDir,
  useScratch,
} from "../detect/helpers";
import { register, run, svelteKit, target } from "./helpers";
import { groups, signatures } from "./read";

/** Folders listed, beside the files `opened` records. */
const listed = vi.hoisted(() => [] as string[]);

vi.mock("node:fs/promises", async (importOriginal) => {
  const { wrapFs } = await import("../detect/fs-spy");
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return {
    ...wrapFs(actual),
    readdir: ((...args: Parameters<typeof actual.readdir>) => {
      listed.push(String(args[0]));
      return actual.readdir(...args);
    }) as typeof actual.readdir,
  };
});

useScratch();

describe("designit components: a SvelteKit page", () => {
  it("writes the named component and the raw patterns of the page", async () => {
    const root = await project(svelteKit);
    const { registry, summary } = await register(root);
    expect(registry).toEqual({
      schema: "designit.components",
      schemaVersion: "1.0",
      components: [
        {
          kind: "navigation",
          name: "WorkspaceTabs",
          source: "project",
          path: "src/lib/components/WorkspaceTabs.svelte",
        },
      ],
      patterns: [
        {
          kind: "button",
          signature: "button.btn.primary",
          count: 2,
          occurrences: [
            { path: "src/routes/+page.svelte", line: 6 },
            { path: "src/routes/+page.svelte", line: 7 },
          ],
          component: false,
        },
        {
          kind: "text-input",
          signature: "input[type=text].field",
          count: 1,
          occurrences: [{ path: "src/routes/+page.svelte", line: 8 }],
          component: false,
        },
        {
          kind: "text-input",
          signature: "textarea",
          count: 1,
          occurrences: [{ path: "src/routes/+page.svelte", line: 9 }],
          component: false,
        },
        {
          kind: "dialog",
          signature: "dialog",
          count: 1,
          occurrences: [{ path: "src/routes/+page.svelte", line: 11 }],
          component: false,
        },
      ],
      digest: expect.any(String),
      truncated: false,
      notes: [],
    });
    expect(summary).toEqual({
      file: target(root),
      components: { navigation: 1 },
      patterns: {
        button: { groups: 1, occurrences: 2 },
        "text-input": { groups: 2, occurrences: 2 },
        dialog: { groups: 1, occurrences: 1 },
      },
      implemented: null,
      implementedNote:
        "omitted: no design/<slug>/handoffs.json records an implemented artboard",
      truncated: false,
    });
  });

  it("defaults --root to the current directory", async () => {
    const root = await project(svelteKit);
    const result = await run([], root);
    expect(result.code).toBe(0);
    expect(JSON.parse(result.stdout).file).toBe(target(root));
  });
});

describe("designit components: other frameworks", () => {
  it("reads React markup: className, spreads, expressions and data lists", async () => {
    const root = await project({
      "package.json": pkg({ react: "^19" }),
      "src/pages/Home.tsx": `export default function Home({ items }) {
  return (
    <main>
      <button className={"btn ghost"} onClick={() => go(1 > 0)}>Go</button>
      <input {...register("a")} type={"checkbox"} />
      <select>
        <option>a</option>
      </select>
      <div role="switch" aria-checked="false" />
      <ul className="rows">
        {items.map((item) => (
          <li key={item.id} className={\`row \${item.tone}\`}>{item.name}</li>
        ))}
      </ul>
    </main>
  );
}
`,
    });
    expect(groups((await register(root)).registry)).toEqual([
      "button button.btn.ghost src/pages/Home.tsx:4",
      "select select src/pages/Home.tsx:6",
      "toggle div[role=switch] src/pages/Home.tsx:9",
      "toggle input[type=checkbox] src/pages/Home.tsx:5",
      "table-list ul.rows src/pages/Home.tsx:10",
    ]);
  });

  it("reads Vue, Astro, HTML and JSX files", async () => {
    const root = await project({
      "package.json": pkg({ vue: "^3" }),
      "src/views/List.vue": `<template>
  <table><tr><td>1</td></tr></table>
  <ol class="people"><li v-for="p in people">{{ p }}</li></ol>
  <input type="radio" :class="{ on: a > b }" />
</template>
`,
      "src/pages/index.astro": `---
const tag = "<button>";
---
<ul>{items.map((i) => <li><span class="badge">{i}</span></li>)}</ul>
`,
      "public/about.html": `<NAV><a href="/">Home</a></NAV>
<DIALOG></DIALOG>
`,
      "src/old/Form.jsx": `export const Form = () => <textarea className="note" />;
`,
    });
    expect(signatures((await register(root)).registry)).toEqual([
      "badge-tag span.badge",
      "dialog dialog",
      "navigation nav",
      "table-list ol.people",
      "table-list table",
      "table-list ul",
      "text-input textarea.note",
      "toggle input[type=radio]",
    ]);
  });
});

describe("designit components: named components", () => {
  const twins = {
    "package.json": pkg({ react: "^19", "@mui/material": "^7" }),
    "src/components/Button.tsx": "export const Button = () => <button />;",
    "src/admin/components/Button.tsx":
      'export const Button = () => <button className="a" />;',
    "src/pages/A.tsx": 'import { Chip } from "@mui/material";',
    "src/pages/B.tsx": 'import { Chip } from "@mui/material";',
  };

  it("lists two files with the same kind and name, and a library component once", async () => {
    const { registry } = await register(await project(twins));
    expect(
      registry.components.map((item) => [item.name, item.path, item.library]),
    ).toEqual([
      ["Button", "src/admin/components/Button.tsx", undefined],
      ["Button", "src/components/Button.tsx", undefined],
      ["Chip", "src/pages/A.tsx", "@mui/material"],
    ]);
    expect(registry.patterns).toEqual([]);
  });

  it("leaves designit detect listing one of them", async () => {
    const profile = await detect(await project(twins));
    expect(profile.components.map((item) => [item.name, item.path])).toEqual([
      ["Button", "src/admin/components/Button.tsx"],
      ["Chip", "src/pages/A.tsx"],
    ]);
  });

  it("keeps the variants and skips the markup of an icons folder it lists", async () => {
    const svg = "<template><svg><path /></svg></template>";
    const root = await project({
      "package.json": pkg({ vue: "^3" }),
      "src/icons/a.vue": svg,
      "src/icons/b.vue": svg,
      "src/icons/c.vue": svg,
      "src/components/Badge.ts": `export type Props = { variant: "info" | "warn" };`,
    });
    const { registry } = await register(root);
    expect(registry.components).toEqual([
      {
        kind: "icon",
        name: "Icons",
        source: "project",
        path: "src/icons",
      },
      {
        kind: "badge-tag",
        name: "Badge",
        source: "project",
        path: "src/components/Badge.ts",
        variants: ["info", "warn"],
      },
    ]);
    expect(registry.patterns).toEqual([]);
  });
});

describe("designit components: files skipped because of their names", () => {
  const skipped = [
    "src/lib/components/PasswordInput.svelte",
    "src/lib/components/SecretField.vue",
    "src/lib/components/TokenChip.tsx",
    "src/pages/api-key.astro",
    "src/pages/credentials.jsx",
    "src/pages/service-account.html",
  ];
  const privateFiles = [
    ".env",
    ".secret.svelte",
    "private.key",
    "secrets.json",
    "src/api-key.yml",
    "src/lib/components/PasswordInput.test.tsx",
    "src/lib/password.ts",
  ];
  const files = Object.fromEntries(
    [...skipped, ...privateFiles].map((path) => [path, "<button></button>"]),
  );
  const note = `name-skipped: 6 source files were not read because of their names; components.json is regenerated, so list their components by hand in design/system.md: ${skipped.slice(0, 5).join(", ")}`;

  it("names them in a note, in the summary too, without opening them", async () => {
    const root = await project({ ...svelteKit, ...files });
    const { registry, summary, text } = await register(root);
    expect(registry.notes).toEqual([note]);
    expect(summary.notes).toEqual([note]);
    expect(registry.truncated).toBe(false);
    expect(summary.truncated).toBe(false);
    for (const path of privateFiles) expect(text).not.toContain(path);
    const read = opened.paths.filter((path) => path.startsWith(root + sep));
    expect(
      read.filter((path) =>
        [...skipped, ...privateFiles].some((rel) => path.endsWith(`/${rel}`)),
      ),
    ).toEqual([]);
  });

  it("says one file in the singular", async () => {
    const root = await project({
      "src/components/TokenChip.tsx": "export const TokenChip = 1;",
    });
    expect((await register(root)).registry.notes).toEqual([
      "name-skipped: 1 source file was not read because of its name; components.json is regenerated, so list its components by hand in design/system.md: src/components/TokenChip.tsx",
    ]);
  });

  it("leaves designit detect without the note", async () => {
    const profile = await detect(await project({ ...svelteKit, ...files }));
    expect(profile.limits.notes).toEqual([]);
    expect(JSON.stringify(profile)).not.toContain("PasswordInput");
  });
});

describe("designit components: folders skipped because of their names", () => {
  const markup = '<button class="SENTINEL">x</button>';
  const routes = {
    ...svelteKit,
    "src/routes/forgot-password/+page.svelte": markup,
    "src/routes/reset-password/+page.svelte": markup,
  };
  const stores = [
    "src/lib/secrets",
    "src/lib/secret",
    "src/lib/Credentials",
    "src/.ssh",
    "tests/password",
  ];
  const files = {
    ...routes,
    ...Object.fromEntries(stores.map((dir) => [`${dir}/a.svelte`, markup])),
  };
  const note =
    "name-skipped: 2 folders were not read because of their names (everything inside a folder was not read); components.json is regenerated, so list their components by hand in design/system.md: src/routes/forgot-password/, src/routes/reset-password/";

  it("names app folders without entering them, and not the private stores", async () => {
    const root = await project(files);
    listed.length = 0;
    const { registry, summary, text } = await register(root);
    expect(registry.notes).toEqual([note]);
    expect(summary.notes).toEqual([note]);
    expect(registry.truncated).toBe(false);
    expect(text).not.toContain("SENTINEL");
    expect(listed).toContain(join(root, "src/routes"));
    const skipped = ["forgot-password", "reset-password"].map(
      (name) => `src/routes/${name}`,
    );
    const inside = [...skipped, ...stores].map((dir) => join(root, dir));
    expect(
      [...listed, ...opened.paths].filter((path) =>
        inside.some((dir) => path === dir || path.startsWith(dir + sep)),
      ),
    ).toEqual([]);
  });

  it("shares the five paths and the total between files and folders", async () => {
    const root = await project({
      "a/PasswordInput.svelte": markup,
      "b/forgot-password/x.svelte": markup,
      "c/TokenChip.tsx": markup,
      "d/reset-password/x.svelte": markup,
      "e/api-tokens/x.svelte": markup,
      "f/TokenList.vue": markup,
    });
    expect((await register(root)).registry.notes).toEqual([
      "name-skipped: 3 source files and 3 folders were not read because of their names (everything inside a folder was not read); components.json is regenerated, so list their components by hand in design/system.md: a/PasswordInput.svelte, b/forgot-password/, c/TokenChip.tsx, d/reset-password/, e/api-tokens/",
    ]);
  });

  it("says one folder in the singular", async () => {
    const root = await project({ "src/password/x.svelte": markup });
    expect((await register(root)).registry.notes).toEqual([
      "name-skipped: 1 folder was not read because of its name (everything inside a folder was not read); components.json is regenerated, so list its components by hand in design/system.md: src/password/",
    ]);
  });

  it("leaves designit detect without them", async () => {
    const profile = await detect(await project(files));
    expect(profile.limits.notes).toEqual([]);
    expect(profile.screens.map((screen) => screen.path)).toEqual([
      "src/routes/+page.svelte",
    ]);
    expect(JSON.stringify(profile)).not.toMatch(/-password|SENTINEL/);
  });
});

describe("designit components: limits and errors", () => {
  it("says the registry is partial when a cap cut the scan", async () => {
    const root = await project(svelteKit);
    await registerComponents(root, { maxFiles: 1 });
    const registry = ComponentRegistrySchema.parse(
      JSON.parse(await readFile(target(root), "utf8")),
    );
    expect(registry.truncated).toBe(true);
    expect(registry.notes).toContain("file-count");
    expect(registry.notes).toContain("unread:src/routes/+page.svelte");
  });

  it.each([
    ["an unknown option", ["--bogus"]],
    ["--root without a value", ["--root"]],
    ["--root taking an option", ["--root", "--x"]],
    ["a stray argument", ["--root", ".", "now"]],
  ])("exits 2 with the usage line for %s", async (_, args) => {
    const result = await run(args, await project());
    expect(result.code).toBe(2);
    expect(result.stdout).toBe("");
    expect(JSON.parse(result.stderr)).toEqual({
      error: "Usage: designit components [--root <dir>]",
    });
  });

  it("exits 2 and creates nothing for a root that does not exist", async () => {
    const root = join(scratchDir(), "nowhere");
    const result = await run(["--root", root]);
    expect(result.code).toBe(2);
    expect(JSON.parse(result.stderr).error).toContain("does not exist");
    await expect(lstat(root)).rejects.toThrow();
  });
});

describe("designit components: what is product markup", () => {
  it("leaves out HTML tests, specs and stories", async () => {
    const root = await project({
      "src/pages/a.test.html": "<button></button>",
      "src/pages/b.spec.html": "<select></select>",
      "src/pages/c.stories.htm": "<dialog></dialog>",
      "src/pages/latest.html": "<nav></nav>",
    });
    expect(signatures((await register(root)).registry)).toEqual([
      "navigation nav",
    ]);
  });

  it("gives the total of unread files beside the first ten", async () => {
    const files = Array.from(
      { length: 13 },
      (_, at) => [`src/pages/p${at + 10}.html`, "<button></button>"] as const,
    );
    const root = await project(Object.fromEntries(files));
    await registerComponents(root, { maxFiles: 1 });
    const { notes } = ComponentRegistrySchema.parse(
      JSON.parse(await readFile(target(root), "utf8")),
    );
    expect(notes.filter((note) => note.startsWith("unread"))).toEqual([
      "unread-total:12",
      ...files.slice(1, 11).map(([path]) => `unread:${path}`),
    ]);
  });
});

describe("designit components: notes and paths the registry cannot hold", () => {
  it("says how many pattern groups were left out", async () => {
    const root = await project({
      "src/pages/a.html": Array.from(
        { length: 502 },
        (_, at) => `<button class="b${at}"></button>`,
      ).join("\n"),
    });
    const { registry } = await register(root);
    expect(registry.patterns).toHaveLength(500);
    expect(registry.notes).toEqual(["patterns-omitted:2"]);
    expect(registry.truncated).toBe(true);
  });

  it.skipIf(sep === "\\")(
    "names, and does not list, a file with a backslash in its name",
    async () => {
      const root = await project({
        "src/components/Old\\Button.tsx": "export const Button = 1;",
        "src/pages/a\\b.html": "<select></select>",
        "src/pages/c.html": "<dialog></dialog>",
      });
      const { registry } = await register(root);
      expect(registry.components).toEqual([]);
      expect(signatures(registry)).toEqual(["dialog dialog"]);
      expect(registry.truncated).toBe(true);
      expect(registry.notes).toEqual([
        "unlisted-path:src/components/Old\\Button.tsx",
        "unlisted-path:src/pages/a\\b.html",
      ]);
    },
  );
});
