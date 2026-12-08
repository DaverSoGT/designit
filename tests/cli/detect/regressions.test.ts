import { sep } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { detectProject, isSecretName } from "../../../src/cli/detect";
import { opened } from "./fs-spy";
import { detect, pkg, project, useScratch } from "./helpers";

vi.mock("node:fs/promises", async (importOriginal) => {
  const { wrapFs } = await import("./fs-spy");
  return wrapFs(await importOriginal<typeof import("node:fs/promises")>());
});

useScratch();

const openedIn = (root: string) =>
  opened.paths
    .filter((path) => path.startsWith(root + sep))
    .map((path) =>
      path
        .slice(root.length + 1)
        .split(sep)
        .join("/"),
    );

const libraryComponents = (profile: Awaited<ReturnType<typeof detect>>) =>
  profile.components
    .filter((item) => item.source === "library")
    .map((item) => item.name)
    .sort();

describe("token-named reads", () => {
  it("opens only tokens.<style>, design-tokens.<ext>, *.tokens.json and tokens.<ext> directly in a token directory", async () => {
    const root = await project({
      "tokens.css": ":root { --color-ink: #102030; }",
      "design-tokens.json": "{}",
      "styles/tokens.json": "{}",
      "lexer-token-example.css": "/* illustrative syntax only */",
      "styles/docs/examples/tokens.json": "{}",
    });
    await detect(root);
    const read = openedIn(root).filter((path) => /token/.test(path));
    expect(read.sort()).toEqual([
      "design-tokens.json",
      "styles/tokens.json",
      "tokens.css",
    ]);
  });

  it("opens Sass partials and prefixed token sheets", async () => {
    const root = await project({
      "styles/_tokens.scss": "$a: #010203;",
      "styles/color-tokens.scss": "$b: #040506;",
      "styles/theme.tokens.css": ":root { --c: #070809; }",
      "styles/_token.scss": "$d: #0a0b0c;",
      "styles/lexer-token-example.css": "/* x */",
    });
    await detect(root);
    expect(
      openedIn(root)
        .filter((path) => /token/.test(path))
        .sort(),
    ).toEqual([
      "styles/_tokens.scss",
      "styles/color-tokens.scss",
      "styles/theme.tokens.css",
    ]);
  });

  it.each([
    ["tokens.css", [], false],
    ["tokens.scss", ["src"], false],
    ["tokens.styl", [], false],
    ["Tokens.CSS", [], false],
    ["design-tokens.css", [], false],
    ["design-tokens.ts", ["src"], false],
    ["brand.tokens.json", ["a", "b"], false],
    ["tokens.json", ["src", "tokens"], false],
    ["tokens.cjs", ["design-system"], false],
    ["_tokens.scss", [], false],
    ["_design-tokens.scss", ["src"], false],
    ["color-tokens.scss", [], false],
    ["_color-tokens.scss", ["src", "styles"], false],
    ["theme.tokens.css", [], false],
    ["Brand-Tokens.LESS", [], false],
    ["lexer-token-example.css", [], true],
    ["access-token.css", [], true],
    ["token.css", [], true],
    ["_token.scss", [], true],
    ["token-map.scss", ["src"], true],
    ["tokens-example.css", [], true],
    ["__tokens.scss", [], true],
    ["color-tokens.json", [], true],
    ["theme.tokens.ts", [], true],
    ["_tokens.json", ["styles"], true],
    ["tokens.json", ["styles", "docs", "examples"], true],
    ["tokens.json", ["tokens", "docs"], true],
    ["tokens.json", [], true],
    ["tokens.ts", ["styles", "lib"], true],
    ["brand.tokens.css", [], false],
    ["tokens.txt", ["tokens"], true],
  ] as [string, string[], boolean][])(
    "%s under %j -> blocked: %s",
    (name, parents, blocked) => {
      expect(isSecretName(name, parents)).toBe(blocked);
    },
  );
});

describe("library tags only in markup", () => {
  it("documentation inside source is not a library component", async () => {
    const root = await project({
      "package.json": pkg({ vuetify: "^3", "@mui/material": "^7" }),
      "src/manual.ts": `// Examples: <v-switch> and <v-dialog>\nexport const example = '<v-badge>preview</v-badge>';`,
      "src/action.tsx": `import { Button } from "@mui/material";\nexport const Action = () => <Button />;`,
    });
    expect(libraryComponents(await detect(root))).toEqual(["Button"]);
  });

  it("counts tags in .vue and .html templates and in JSX code, not in comments, strings or scripts", async () => {
    const root = await project({
      "package.json": pkg({ vue: "^3", vuetify: "^3", "@ionic/react": "^8" }),
      "src/Panel.vue": `<template><v-btn>Go</v-btn><!-- <v-chip /> --></template>
<script>
// <v-dialog>
export default { note: "<v-switch>" };
</script>`,
      "public/index.html": `<body><v-card></v-card><!-- <v-alert> --><script>var a = "<v-tabs>";</script></body>`,
      "src/Page.tsx": `/* <ion-modal> */
export const Page = () => <div><ion-button>Go</ion-button>{"<ion-toast>"}{\`<ion-badge>\`}</div>;`,
    });
    expect(libraryComponents(await detect(root))).toEqual([
      "ion-button",
      "v-btn",
      "v-card",
    ]);
  });
});

describe("library tags: attribute values and interpolations are not markup", () => {
  it("a tag named in an attribute value or {{ }} string is not a component", async () => {
    const root = await project({
      "package.json": pkg({ vue: "^3", vuetify: "^3" }),
      "src/A.vue": `<template><v-btn title="Insert <v-chip>">Insert</v-btn><pre>{{ '<v-dialog>' }}</pre></template>`,
    });
    expect(libraryComponents(await detect(root))).toEqual(["v-btn"]);
  });

  it("ignores bound attributes, single-quoted values and multi-line interpolations", async () => {
    const root = await project({
      "package.json": pkg({ vue: "^3", vuetify: "^3" }),
      "src/B.vue": `<template>
  <v-card :hint="a > b ? '<v-alert>' : ''" label='<v-tabs>'>
    {{
      '<v-switch>'
    }}
    <v-text-field v-model="x" />
  </v-card>
</template>`,
    });
    expect(libraryComponents(await detect(root))).toEqual([
      "v-card",
      "v-text-field",
    ]);
  });

  it("ignores Svelte {…} expressions and attribute expressions", async () => {
    const root = await project({
      "package.json": pkg({ svelte: "^4", vuetify: "^3" }),
      "src/C.svelte": `<v-btn title={"<v-chip>"} on:click={() => { const a = {b: 1}; }}>{label + "<v-dialog>"}</v-btn>`,
    });
    expect(libraryComponents(await detect(root))).toEqual(["v-btn"]);
  });
});

describe("library tags: an unclosed or literal delimiter never hides a later tag", () => {
  it.each([
    ["index.html", "@ionic/core", `<code>{{</code><ion-button>Go</ion-button>`],
    ["A.vue", "vuetify", `<p v-pre>Type {{ to start</p><v-btn>Go</v-btn>`],
    [
      "B.svelte",
      "@ionic/core",
      `{name.replace(/'/g, "")}<ion-button>Go</ion-button>`,
    ],
    [
      "C.svelte",
      "@ionic/core",
      `{label.replace(/[{]/g, '')}<ion-button>Go</ion-button>`,
    ],
  ])("%s keeps the component after the trap", async (name, library, body) => {
    const root = await project({
      "package.json": pkg({ [library]: "^3" }),
      [`src/${name}`]: `<main>${body}</main>`,
    });
    expect(libraryComponents(await detect(root))).toEqual([
      library === "vuetify" ? "v-btn" : "ion-button",
    ]);
  });
});

describe("library tags: custom elements are not script or style blocks", () => {
  it("<style-guide> and <script-loader> do not hide a later <v-btn>", async () => {
    const root = await project({
      "package.json": pkg({ vue: "^3", vuetify: "^3" }),
      "src/A.vue": `<template><style-guide /><script-loader></script-loader><v-btn>Go</v-btn></template>`,
    });
    expect(libraryComponents(await detect(root))).toEqual(["v-btn"]);
  });
});

describe("generated probe and entry budget", () => {
  it("a design/ folder with many children cannot exceed maxEntries", async () => {
    const files: Record<string, string> = { "package.json": pkg({}) };
    for (let n = 0; n < 40; n += 1)
      files[`design/a${String(n).padStart(2, "0")}/file.txt`] = "x";
    files["design/z/design.json"] = "{}";
    files["design/a00/index.html"] = "<section>1</section><section>2</section>";
    const root = await project(files);
    const profile = await detectProject(root, { maxEntries: 10 });
    expect(profile.limits.notes).toContain("entries");
    expect(openedIn(root).filter((path) => path.startsWith("design"))).toEqual(
      [],
    );
    expect(JSON.stringify(profile)).not.toContain("design/");
  });

  it("a marked design/ folder over the budget is still generated and unread", async () => {
    const files: Record<string, string> = {
      "package.json": pkg({}),
      "design/system.md": "# system",
      "design/a00/index.html": "<section>1</section><section>2</section>",
    };
    for (let n = 1; n < 40; n += 1) files[`design/a${n}/file.txt`] = "x";
    const root = await project(files);
    const profile = await detectProject(root, { maxEntries: 10 });
    expect(profile.limits.notes).toContain("generated:design");
    expect(openedIn(root).filter((path) => path.startsWith("design"))).toEqual(
      [],
    );
    expect(JSON.stringify(profile)).not.toContain("design/");
  });

  it("still recognizes generated design output within the budget", async () => {
    const root = await project({
      "package.json": pkg({}),
      "design/one/design.json": "{}",
    });
    expect((await detect(root)).limits.notes).toContain("generated:design");
  });
});

describe("landing words come from one list", () => {
  it("a markup class naming any landing word counts as a landing section", async () => {
    const root = await project({
      "index.html": `<body><div class="logos"></div><div class="howitworks"></div></body>`,
    });
    const reasons = (await detect(root)).surface.evidence.map(
      (item) => item.reason,
    );
    expect(reasons).toEqual(
      expect.arrayContaining(['a "howitwork" section', 'a "logo" section']),
    );
  });
});
