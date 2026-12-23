import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  FREE_DOCUMENT_CSP_META,
  injectFreeCsp,
} from "../../server/free-document";
import { runCli } from "../../src/cli/designit";

const sample = JSON.parse(
  await readFile("design/generated/shared-workshop/bundle.json", "utf8"),
) as {
  brief: { context: Record<string, unknown> };
  proposals: Record<string, unknown>[];
};
const proposal = sample.proposals[0]!;
const id = proposal.id as string;

let scratch: string;
beforeAll(async () => {
  scratch = await mkdtemp(join(tmpdir(), "designit-to-design-"));
});
afterAll(async () => {
  if (scratch) await rm(scratch, { recursive: true, force: true });
});

let counter = 0;
const fresh = async (name: string) => {
  const dir = join(scratch, `${name}-${counter++}`);
  await mkdir(dir, { recursive: true });
  return dir;
};

/** A chosen document as `serve --out` leaves it: the package's policy is in its head. */
const DOCUMENT = Buffer.from(
  injectFreeCsp(
    "\uFEFF<!doctype html>\r\n<html><body><h1>Café</h1>\n<p>no newline at the end</p></body></html>",
  ),
  "utf8",
);
const STRICT_SCRIPTS = "script-src 'unsafe-inline';";
const CANVAS_SCRIPTS =
  "script-src 'unsafe-inline' http://127.0.0.1:* http://localhost:*;";
/** `bytes` with the first script-src directive extended and every other byte kept. */
function forCanvas(bytes: Buffer) {
  const at = bytes.indexOf(STRICT_SCRIPTS);
  expect(at).toBeGreaterThan(0);
  return Buffer.concat([
    bytes.subarray(0, at),
    Buffer.from(CANVAS_SCRIPTS),
    bytes.subarray(at + STRICT_SCRIPTS.length),
  ]);
}
const NO_COMMENTS =
  "Canvas comments may not work: the document does not start with designit's content security policy, so it was copied unchanged.";
const TOKENS_JSON = `${JSON.stringify(
  {
    color: {
      background: { $type: "color", $value: "#101418" },
      text: { $type: "color", $value: "#f4f1ea" },
      accent: { $type: "color", $value: "#e0a030" },
    },
    typography: {
      family: { $type: "fontFamily", $value: "system-ui, sans-serif" },
    },
    spacing: { gap: { $type: "dimension", $value: "24px" } },
  },
  null,
  2,
)}\n`;
const TOKENS_CSS =
  ":root {\n  --color-background: #101418;\n  --color-text: #f4f1ea;\n  --color-accent: #e0a030;\n  --font-family: system-ui, sans-serif;\n  --spacing-gap: 24px;\n}\n";

interface RoundOptions {
  selectedId?: string | null;
  document?: Uint8Array | null;
  tokens?: boolean;
  proposal?: Record<string, unknown>;
  context?: Record<string, unknown>;
}

/** The files `designit serve --out` leaves for a round in which `id` was chosen. */
async function makeRound(name: string, options: RoundOptions = {}) {
  const round = await fresh(name);
  const selected = options.selectedId === undefined ? id : options.selectedId;
  const bundle = structuredClone(sample);
  Object.assign(bundle.brief.context, options.context);
  await writeFile(join(round, "bundle.json"), JSON.stringify(bundle, null, 2));
  await writeFile(
    join(round, "session.json"),
    `${JSON.stringify({ startedAt: "2026-12-05T00:00:00.000Z", version: 1, selectedId: selected }, null, 2)}\n`,
  );
  if (selected !== null) {
    const chosen = join(round, "chosen", id);
    await mkdir(chosen, { recursive: true });
    await writeFile(
      join(chosen, "proposal.json"),
      JSON.stringify({ ...proposal, ...options.proposal }, null, 2),
    );
    if (options.tokens !== false) {
      await writeFile(join(chosen, "tokens.json"), TOKENS_JSON);
      await writeFile(join(chosen, "tokens.css"), TOKENS_CSS);
    }
    if (options.document !== null)
      await writeFile(
        join(chosen, "document.html"),
        options.document ?? DOCUMENT,
      );
  }
  return round;
}

function io() {
  const out = { stdout: "", stderr: "" };
  return {
    out,
    streams: {
      stdin: (async function* () {
        yield new Uint8Array();
      })(),
      stdout: { write: (text: string) => void (out.stdout += text) },
      stderr: { write: (text: string) => void (out.stderr += text) },
    },
  };
}

async function toDesign(args: string[], options: { cwd?: string } = {}) {
  const { out, streams } = io();
  const result = await runCli(["to-design", ...args], streams, options);
  return { code: result.code, stdout: out.stdout, stderr: out.stderr };
}
const errorOf = (result: { stderr: string }) =>
  (JSON.parse(result.stderr) as { error: string }).error;

const exists = (path: string) =>
  stat(path).then(
    () => true,
    () => false,
  );
const listing = async (dir: string) => (await readdir(dir)).sort();

describe("designit to-design", () => {
  it("writes the chosen proposal as a design and prints the created paths", async () => {
    const round = await makeRound("round");
    const root = await fresh("project");
    const result = await toDesign([
      "--from",
      round,
      "--slug",
      "shared-workshop",
      "--root",
      root,
    ]);
    expect(result.stderr).toBe("");
    expect(result.code).toBe(0);

    const dir = join(root, "design", "shared-workshop");
    expect(await listing(join(root, "design"))).toEqual(["shared-workshop"]);
    expect(await listing(dir)).toEqual([
      `01-${id}.html`,
      "design.json",
      "designit-tokens.css",
      "designit-tokens.json",
    ]);

    const context = sample.brief.context as {
      projectName: string;
      description: string;
    };
    const designText = await readFile(join(dir, "design.json"), "utf8");
    expect(JSON.parse(designText)).toEqual({
      title: context.projectName,
      brief: context.description,
      artboards: [
        {
          file: `01-${id}.html`,
          title: proposal.name,
          tradeoff: proposal.tradeoff,
          width: 1440,
          height: 900,
        },
      ],
    });
    expect(Object.keys(JSON.parse(designText))).toEqual([
      "title",
      "brief",
      "artboards",
    ]);
    expect(designText.endsWith("}\n")).toBe(true);
    expect(designText).toBe(
      `${JSON.stringify(JSON.parse(designText), null, 2)}\n`,
    );

    expect(await readFile(join(dir, "designit-tokens.json"), "utf8")).toBe(
      TOKENS_JSON,
    );
    expect(await readFile(join(dir, "designit-tokens.css"), "utf8")).toBe(
      TOKENS_CSS,
    );

    expect(result.stdout.endsWith("\n")).toBe(true);
    expect(result.stdout.trimEnd().split("\n")).toHaveLength(1);
    expect(JSON.parse(result.stdout)).toEqual({
      slug: "shared-workshop",
      dir,
      artboard: join(dir, `01-${id}.html`),
      designJson: join(dir, "design.json"),
      tokens: {
        json: join(dir, "designit-tokens.json"),
        css: join(dir, "designit-tokens.css"),
      },
    });
  });

  /** Runs a round through to-design and returns the artboard, its entry in design.json and stdout. */
  async function exported(
    options: RoundOptions,
    extra: string[] = [],
    slug = "sized",
  ) {
    const round = await makeRound("exported", options);
    const root = await fresh("project");
    const result = await toDesign([
      "--from",
      round,
      "--slug",
      slug,
      "--root",
      root,
      ...extra,
    ]);
    expect(result.stderr).toBe("");
    expect(result.code).toBe(0);
    const dir = join(root, "design", slug);
    const design = JSON.parse(
      await readFile(join(dir, "design.json"), "utf8"),
    ) as { artboards: Record<string, unknown>[] };
    return {
      round,
      dir,
      design,
      artboard: await readFile(join(dir, `01-${id}.html`)),
      chosen: await readFile(join(round, "chosen", id, "document.html")),
      stdout: JSON.parse(result.stdout) as Record<string, unknown>,
    };
  }

  const free = (surface: string) => ({
    free: { surface, document: "<!doctype html>", assets: [] },
  });
  const SIZES = [
    ["landing", 1440, 900],
    ["spa", 1440, 900],
    ["dashboard", 1440, 900],
    ["app-navigation", 1440, 900],
    ["mobile", 390, 844],
  ] as const;

  it.each(SIZES)(
    "sizes the artboard of a %s proposal %i x %i",
    async (surface, width, height) => {
      const { design } = await exported({ proposal: free(surface) });
      expect(design.artboards).toHaveLength(1);
      expect(design.artboards[0]).toMatchObject({ width, height });
    },
  );

  it.each(SIZES)(
    "takes the brief's surface %s when the proposal declares none",
    async (surface, width, height) => {
      const { design } = await exported({ context: { surface } });
      expect(design.artboards[0]).toMatchObject({ width, height });
    },
  );

  it("prefers the proposal's surface to the brief's, then the project kind, then landing", async () => {
    const own = await exported({
      proposal: free("mobile"),
      context: { surface: "dashboard" },
    });
    expect(own.design.artboards[0]).toMatchObject({ width: 390, height: 844 });
    const other = await exported({
      proposal: free("spa"),
      context: { surface: "mobile" },
    });
    expect(other.design.artboards[0]).toMatchObject({
      width: 1440,
      height: 900,
    });
    const project = await exported({
      context: { project: { kind: "mobile" } },
    });
    expect(project.design.artboards[0]).toMatchObject({
      width: 390,
      height: 844,
    });
    const plain = await exported({});
    expect(plain.design.artboards[0]).toMatchObject({
      width: 1440,
      height: 900,
    });
  });

  it("lets --height override the surface's height and keeps its width", async () => {
    const { design } = await exported({ proposal: free("mobile") }, [
      "--height",
      "1200",
    ]);
    expect(design.artboards[0]).toMatchObject({ width: 390, height: 1200 });
  });

  it.each(["1", "10000"])(
    "keeps the 390 width of a mobile project with --height %s",
    async (height) => {
      const { design } = await exported(
        { context: { project: { kind: "mobile" } } },
        ["--height", height],
      );
      expect(design.artboards[0]).toMatchObject({
        width: 390,
        height: Number(height),
      });
    },
  );

  it("changes only the real policy behind a BOM, a multibyte prelude and a decoy policy in a comment", async () => {
    const decoy = `<!-- Café ☕ 日本 <head>${FREE_DOCUMENT_CSP_META}</head> -->`;
    const document = Buffer.from(
      injectFreeCsp(
        `\uFEFF<!doctype html>\r\n${decoy}\r\n<html lang="es"><head><title>Ñandú</title></head><body><p>olé</p></body></html>`,
      ),
      "utf8",
    );
    const at = document.lastIndexOf(STRICT_SCRIPTS);
    expect(document.indexOf(STRICT_SCRIPTS)).toBeLessThan(at);

    const { artboard, chosen, stdout } = await exported({ document });
    expect(chosen.equals(document)).toBe(true);
    expect(
      artboard.equals(
        Buffer.concat([
          document.subarray(0, at),
          Buffer.from(CANVAS_SCRIPTS),
          document.subarray(at + STRICT_SCRIPTS.length),
        ]),
      ),
    ).toBe(true);
    expect(stdout).not.toHaveProperty("comments");
  });

  it("makes exactly one artboard of a document with several views, adding no key", async () => {
    const views = [
      { id: "home", name: "Home", route: "/" },
      { id: "reports", name: "Reports", route: "/reports" },
      { id: "settings", name: "Settings", route: "/settings" },
    ];
    const { design, dir } = await exported({
      proposal: {
        free: {
          surface: "spa",
          views,
          document: "<!doctype html>",
          assets: [],
        },
      },
    });
    expect(Object.keys(design)).toEqual(["title", "brief", "artboards"]);
    expect(design.artboards).toHaveLength(1);
    expect(Object.keys(design.artboards[0]!)).toEqual([
      "file",
      "title",
      "tradeoff",
      "width",
      "height",
    ]);
    expect(
      (await listing(dir)).filter((name) => name.endsWith(".html")),
    ).toEqual([`01-${id}.html`]);
  });

  const bytesOf = (...parts: (string | number[])[]) =>
    Buffer.concat(
      parts.map((part) =>
        typeof part === "string" ? Buffer.from(part) : Buffer.from(part),
      ),
    );

  it.each([
    ["with a BOM and CRLF", DOCUMENT],
    [
      "that is not valid UTF-8",
      bytesOf(DOCUMENT.toString("utf8"), [0xff, 0xfe, 0x00, 0x80, 0x0d]),
    ],
    [
      "with head attributes, comments and a second copy of the policy",
      bytesOf(
        injectFreeCsp(
          `<!doctype html><!-- <head> --><html lang="es"><head data-x=">"><title>t</title></head><body><!-- ${STRICT_SCRIPTS} --></body></html>`,
        ),
      ),
    ],
  ])(
    "changes only the script-src directive of a document %s",
    async (_, document) => {
      const run = await exported({ document });
      expect(Buffer.compare(run.artboard, forCanvas(document))).toBe(0);
      expect(Buffer.compare(run.chosen, document)).toBe(0);
      expect(run.stdout).not.toHaveProperty("comments");
    },
  );

  const policy = DOCUMENT.toString("utf8").match(/<meta [^>]*>/)![0];
  it.each([
    ["no policy", `<!doctype html><head></head><body>x</body>`],
    [
      "another policy",
      `<!doctype html><head>${policy.replace("connect-src 'none'", "connect-src *")}</head>`,
    ],
    [
      "the policy after another element",
      `<!doctype html><head><title>t</title>${policy}</head>`,
    ],
    [
      "the policy only in a comment",
      `<!doctype html><!-- <head>${policy} --><body></body>`,
    ],
    ["the policy outside a head", `<!doctype html>${policy}`],
    ["no doctype", `<head>${policy}</head>`],
  ])(
    "copies a document with %s unchanged and says comments may not work",
    async (_, text) => {
      const document = bytesOf(text, [0xff, 0x0d]);
      const run = await exported({ document });
      expect(Buffer.compare(run.artboard, document)).toBe(0);
      expect(run.stdout.comments).toBe(NO_COMMENTS);
    },
  );

  it("records --feature and --height, and uses the current directory as the default root", async () => {
    const round = await makeRound("round");
    const cwd = await fresh("cwd");
    const result = await toDesign(
      [
        "--from",
        round,
        "--slug",
        "with-options",
        "--feature",
        "odd/tasks/designit-gentle-design.md",
        "--height",
        "1200",
      ],
      { cwd },
    );
    expect(result.code).toBe(0);
    const design = JSON.parse(
      await readFile(join(cwd, "design/with-options/design.json"), "utf8"),
    );
    expect(Object.keys(design)).toEqual([
      "title",
      "brief",
      "feature",
      "artboards",
    ]);
    expect(design.feature).toBe("odd/tasks/designit-gentle-design.md");
    expect(design.artboards).toHaveLength(1);
    expect(design.artboards[0]).toMatchObject({ width: 1440, height: 1200 });
  });

  it("falls back to the proposal and the success goals when the brief lacks a name or description", async () => {
    const round = await makeRound("round", {
      context: { projectName: "", description: "" },
    });
    const root = await fresh("project");
    expect(
      (await toDesign(["--from", round, "--slug", "fallback", "--root", root]))
        .code,
    ).toBe(0);
    const design = JSON.parse(
      await readFile(join(root, "design/fallback/design.json"), "utf8"),
    );
    expect(design.title).toBe(proposal.name);
    expect(design.brief).toBe(
      (sample.brief.context.successGoals as string[]).join(" "),
    );
  });

  it("uses the rationale as the tradeoff of a proposal that has none", async () => {
    const round = await makeRound("round", {
      proposal: { tradeoff: undefined },
    });
    const root = await fresh("project");
    expect(
      (
        await toDesign([
          "--from",
          round,
          "--slug",
          "no-tradeoff",
          "--root",
          root,
        ])
      ).code,
    ).toBe(0);
    const design = JSON.parse(
      await readFile(join(root, "design/no-tradeoff/design.json"), "utf8"),
    );
    expect(design.artboards[0].tradeoff).toBe(proposal.rationale);
  });

  it("leaves no temporary files behind", async () => {
    const round = await makeRound("round");
    const root = await fresh("project");
    await toDesign(["--from", round, "--slug", "clean", "--root", root]);
    expect(
      (await listing(join(root, "design/clean"))).filter((name) =>
        name.startsWith("."),
      ),
    ).toEqual([]);
  });

  it("refuses an existing slug and leaves it untouched", async () => {
    const round = await makeRound("round");
    const root = await fresh("project");
    const dir = join(root, "design", "taken");
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "design.json"), "mine");
    const result = await toDesign([
      "--from",
      round,
      "--slug",
      "taken",
      "--root",
      root,
    ]);
    expect(result.code).toBe(1);
    expect(result.stdout).toBe("");
    expect(errorOf(result)).toContain("taken");
    expect(errorOf(result)).toMatch(/already exists/);
    expect(await listing(dir)).toEqual(["design.json"]);
    expect(await readFile(join(dir, "design.json"), "utf8")).toBe("mine");
  });

  it("refuses a slug that exists as a file", async () => {
    const round = await makeRound("round");
    const root = await fresh("project");
    await mkdir(join(root, "design"));
    await writeFile(join(root, "design", "file-slug"), "x");
    const result = await toDesign([
      "--from",
      round,
      "--slug",
      "file-slug",
      "--root",
      root,
    ]);
    expect(result.code).toBe(1);
    expect(errorOf(result)).toMatch(/already exists/);
    expect(await readFile(join(root, "design", "file-slug"), "utf8")).toBe("x");
  });

  it("lets only one of two concurrent runs create the slug", async () => {
    const round = await makeRound("round");
    const root = await fresh("project");
    const args = ["--from", round, "--slug", "race", "--root", root];
    const results = await Promise.all([
      toDesign(args),
      toDesign(args),
      toDesign(args),
    ]);
    expect(results.map((r) => r.code).sort()).toEqual([0, 1, 1]);
    const dir = join(root, "design/race");
    expect(await listing(dir)).toEqual([
      `01-${id}.html`,
      "design.json",
      "designit-tokens.css",
      "designit-tokens.json",
    ]);
    expect(
      JSON.parse(await readFile(join(dir, "design.json"), "utf8")).title,
    ).toBe(sample.brief.context.projectName);
  });

  it.each([
    "Bad",
    "snake_case",
    "-lead",
    "trail-",
    "a--b",
    "a b",
    "a/b",
    "../x",
    ".hidden",
    "ñandú",
    "x".repeat(65),
  ])("refuses the slug %j before writing anything", async (slug) => {
    const round = await makeRound("round");
    const root = await fresh("project");
    const result = await toDesign([
      "--from",
      round,
      "--slug",
      slug,
      "--root",
      root,
    ]);
    expect(result.code).toBe(1);
    expect(result.stdout).toBe("");
    expect(errorOf(result)).toMatch(/kebab-case/);
    expect(await listing(root)).toEqual([]);
  });

  it.each(["a", "a1", "my-design", "0-first", "a-b-c-1"])(
    "accepts the kebab-case slug %j",
    async (slug) => {
      const round = await makeRound("round");
      const root = await fresh("project");
      const result = await toDesign([
        "--from",
        round,
        "--slug",
        slug,
        "--root",
        root,
      ]);
      expect(result.code).toBe(0);
      expect(await exists(join(root, "design", slug, "design.json"))).toBe(
        true,
      );
    },
  );

  describe("fails with exit 1 and writes nothing when the round is unusable", () => {
    const run = async (round: string) => {
      const root = await fresh("project");
      const result = await toDesign([
        "--from",
        round,
        "--slug",
        "x",
        "--root",
        root,
      ]);
      expect(result.code).toBe(1);
      expect(result.stdout).toBe("");
      expect(await listing(root)).toEqual([]);
      return errorOf(result);
    };

    it("when no proposal was chosen", async () => {
      expect(await run(await makeRound("round", { selectedId: null }))).toMatch(
        /no proposal was chosen/i,
      );
    });

    it("when the round directory does not exist", async () => {
      expect(await run(join(scratch, "nowhere"))).toMatch(/round/i);
    });

    it("when session.json is missing", async () => {
      const round = await makeRound("round");
      await rm(join(round, "session.json"));
      expect(await run(round)).toContain("session.json");
    });

    it("when session.json is not valid JSON", async () => {
      const round = await makeRound("round");
      await writeFile(join(round, "session.json"), "{nope");
      expect(await run(round)).toContain("session.json");
    });

    it("when the chosen document is missing (a structured-only proposal)", async () => {
      const message = await run(await makeRound("round", { document: null }));
      expect(message).toContain("document.html");
    });

    it("when the tokens are missing", async () => {
      const message = await run(await makeRound("round", { tokens: false }));
      expect(message).toMatch(/tokens\.(json|css)/);
    });

    it("when proposal.json is missing", async () => {
      const round = await makeRound("round");
      await rm(join(round, "chosen", id, "proposal.json"));
      expect(await run(round)).toContain("proposal.json");
    });

    it("when bundle.json is missing", async () => {
      const round = await makeRound("round");
      await rm(join(round, "bundle.json"));
      expect(await run(round)).toContain("bundle.json");
    });

    it("when the chosen id is not a safe name", async () => {
      const round = await makeRound("round", { selectedId: "../escape" });
      expect(await run(round)).toMatch(/proposal id/i);
    });

    it("when proposal.json belongs to another proposal", async () => {
      const round = await makeRound("round", { proposal: { id: "other-one" } });
      expect(await run(round)).toContain("proposal.json");
    });
  });

  it("fails with exit 1 when the root is not an existing directory, without creating it", async () => {
    const round = await makeRound("round");
    const root = join(scratch, "no-such-root");
    const result = await toDesign([
      "--from",
      round,
      "--slug",
      "x",
      "--root",
      root,
    ]);
    expect(result.code).toBe(1);
    expect(errorOf(result)).toMatch(/root/i);
    expect(await exists(root)).toBe(false);
  });

  it("fails with exit 1 when <root>/design is a file", async () => {
    const round = await makeRound("round");
    const root = await fresh("project");
    await writeFile(join(root, "design"), "x");
    const result = await toDesign([
      "--from",
      round,
      "--slug",
      "x",
      "--root",
      root,
    ]);
    expect(result.code).toBe(1);
    expect(await readFile(join(root, "design"), "utf8")).toBe("x");
  });

  const usage: [string, string[]][] = [
    ["no options", []],
    ["a missing --from", ["--slug", "x"]],
    ["a missing --slug", ["--from", "r"]],
    ["--from without a value", ["--from"]],
    ["--slug without a value", ["--from", "r", "--slug"]],
    ["an option standing in for a value", ["--from", "--slug", "x"]],
    ["an unknown option", ["--from", "r", "--slug", "x", "--bogus", "1"]],
    ["a stray argument", ["--from", "r", "--slug", "x", "extra"]],
    ["--from twice", ["--from", "r", "--from", "s", "--slug", "x"]],
    ["--slug twice", ["--from", "r", "--slug", "x", "--slug", "y"]],
    [
      "--root twice",
      ["--from", "r", "--slug", "x", "--root", "a", "--root", "b"],
    ],
    [
      "--feature twice",
      ["--from", "r", "--slug", "x", "--feature", "a", "--feature", "b"],
    ],
    [
      "--height twice",
      ["--from", "r", "--slug", "x", "--height", "9", "--height", "8"],
    ],
    ["--height abc", ["--from", "r", "--slug", "x", "--height", "abc"]],
    ["--height 0", ["--from", "r", "--slug", "x", "--height", "0"]],
    ["--height -5", ["--from", "r", "--slug", "x", "--height", "-5"]],
    ["--height 1.5", ["--from", "r", "--slug", "x", "--height", "1.5"]],
    ["--height 10px", ["--from", "r", "--slug", "x", "--height", "10px"]],
    ["--height 1e3", ["--from", "r", "--slug", "x", "--height", "1e3"]],
    ["--height 1000000", ["--from", "r", "--slug", "x", "--height", "1000000"]],
    ["an empty --from", ["--from", "", "--slug", "x"]],
  ];
  it.each(usage)("exits 2 with a usage message for %s", async (_, args) => {
    const root = await fresh("project");
    const result = await toDesign(args, { cwd: root });
    expect(result.code).toBe(2);
    expect(result.stdout).toBe("");
    expect(errorOf(result)).toMatch(/^Usage: designit to-design /);
    expect(await listing(root)).toEqual([]);
  });
});
