import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { HELP, runCli } from "../../src/cli/designit";
import {
  multiViews,
  surfaceBundle,
  surfaceFree,
} from "../fixtures/adaptive-surface";

const USAGE = "designit assemble --round <dir> [--out <file>]";
const CAP_MESSAGE = "Bundle exceeds the 4 MiB UTF-8 size limit.";

let scratch = "";
let nth = 0;
const fresh = async (name = "case") => {
  const dir = join(scratch, `${name}-${++nth}`);
  await mkdir(dir, { recursive: true });
  return dir;
};
beforeAll(async () => {
  scratch = await mkdtemp(join(tmpdir(), "designit-assemble-test-"));
});
afterAll(() => rm(scratch, { recursive: true, force: true }));

/** A command line that fails the test when it reads stdin: assemble reads nothing from it. */
async function cli(
  argv: string[],
  options: { env?: NodeJS.ProcessEnv; cwd?: string } = {},
) {
  const out = { stdout: "", stderr: "" };
  const result = await runCli(
    argv,
    {
      stdin: {
        [Symbol.asyncIterator]() {
          throw new Error("assemble must not read stdin");
        },
      } as never,
      stdout: { write: (text: string) => void (out.stdout += text) },
      stderr: { write: (text: string) => void (out.stderr += text) },
    },
    { env: options.env ?? {}, cwd: options.cwd },
  );
  return { code: result.code, ...out };
}

const errorOf = (stderr: string) =>
  (JSON.parse(stderr.split("\n").filter(Boolean)[0]!) as { error: string })
    .error;

const exists = (path: string) =>
  stat(path).then(
    () => true,
    () => false,
  );

interface Parts {
  structured: { proposals: { id: string; free?: unknown }[] } & Record<
    string,
    unknown
  >;
  ids: string[];
  free: Record<string, Record<string, unknown>>;
  documents: Record<string, string>;
}

/** The nine proposals of the example bundle as an agent round leaves them: a structured bundle with no `free`, plus one free.json and document.html each. */
function parts(): Parts {
  const full = surfaceBundle({
    surface: "spa",
    free: () => surfaceFree("spa", multiViews),
  });
  const structured = structuredClone(full);
  const free: Parts["free"] = {};
  const documents: Parts["documents"] = {};
  for (const [index, proposal] of full.proposals.entries()) {
    const { document, ...rest } = proposal.free;
    documents[proposal.id] = (document as string).replace(
      "<title>Views</title>",
      `<title>${proposal.id} ${index}</title>`,
    );
    free[proposal.id] = rest;
    delete structured.proposals[index].free;
  }
  return {
    structured,
    ids: full.proposals.map((proposal: { id: string }) => proposal.id),
    free,
    documents,
  };
}

/** Writes a round directory: work/structured.json and proposals/<id>/{free.json,document.html}. */
async function makeRound(name: string, data = parts()) {
  const round = await fresh(name);
  await mkdir(join(round, "work"), { recursive: true });
  await writeFile(
    join(round, "work", "structured.json"),
    JSON.stringify(data.structured, null, 2),
  );
  for (const id of data.ids) {
    await mkdir(join(round, "proposals", id), { recursive: true });
    await writeFile(
      join(round, "proposals", id, "free.json"),
      JSON.stringify(data.free[id], null, 2),
    );
    await writeFile(
      join(round, "proposals", id, "document.html"),
      data.documents[id]!,
    );
  }
  return { round, data };
}

const bundlePath = (round: string) => join(round, "work", "bundle.json");

describe("designit assemble", () => {
  it("builds the bundle of nine proposals in the structured order, byte-identical on two runs", async () => {
    const { round, data } = await makeRound("happy");
    const first = await cli(["assemble", "--round", round]);
    expect(first.stderr).toBe("");
    expect(first.stdout).toBe(
      "Valid bundle: 9 proposals, 9 free documents, 0 concepts.\n",
    );
    expect(first.code).toBe(0);

    const bytes = await readFile(bundlePath(round));
    const text = bytes.toString("utf8");
    const bundle = JSON.parse(text) as Parts["structured"];
    expect(bundle.proposals.map((proposal) => proposal.id)).toEqual(data.ids);
    for (const proposal of bundle.proposals) {
      const free = proposal.free as Record<string, unknown>;
      expect(free.document).toBe(data.documents[proposal.id]);
      expect(free.surface).toBe("spa");
      expect(free.views).toEqual(multiViews);
      expect(free.assets).toEqual([]);
    }
    // Indented with 2 spaces and a final newline (every JSON file of a round an
    // agent may read is readable by line); no timestamps.
    expect(text).toBe(`${JSON.stringify(bundle, null, 2)}\n`);
    expect(text.startsWith('{\n  "')).toBe(true);
    expect(text.split("\n").length).toBeGreaterThan(100);
    expect(text).not.toMatch(/\d{4}-\d\d-\d\dT\d\d:/);
    // The bundle of the round directory belongs to `serve --out`.
    expect(await exists(join(round, "bundle.json"))).toBe(false);
    expect(await readdir(join(round, "work"))).toEqual([
      "bundle.json",
      "structured.json",
    ]);

    await new Promise((done) => setTimeout(done, 20));
    const second = await cli(["assemble", "--round", round]);
    expect(second).toEqual(first);
    expect((await readFile(bundlePath(round))).equals(bytes)).toBe(true);
  });

  it("gives the same bytes whether structured.json and free.json are compact or indented", async () => {
    const one = await makeRound("format-a");
    const two = await makeRound("format-b");
    await writeFile(
      join(two.round, "work", "structured.json"),
      JSON.stringify(two.data.structured),
    );
    for (const id of two.data.ids)
      await writeFile(
        join(two.round, "proposals", id, "free.json"),
        JSON.stringify(two.data.free[id]),
      );
    expect((await cli(["assemble", "--round", one.round])).code).toBe(0);
    expect((await cli(["assemble", "--round", two.round])).code).toBe(0);
    const bytes = await readFile(bundlePath(one.round));
    expect((await readFile(bundlePath(two.round))).equals(bytes)).toBe(true);
    expect(bytes.toString("utf8").split("\n").length).toBeGreaterThan(100);
  });

  it("gives the same bytes from the same content however free.json is written or the directory is named", async () => {
    const one = await makeRound("same-a");
    const reordered = parts();
    for (const id of reordered.ids) {
      const { assets, views, surface } = reordered.free[id]!;
      reordered.free[id] = { assets, surface, views };
    }
    const two = await makeRound("same-b", reordered);
    expect((await cli(["assemble", "--round", one.round])).code).toBe(0);
    expect((await cli(["assemble", "--round", two.round])).code).toBe(0);
    expect(
      (await readFile(bundlePath(one.round))).equals(
        await readFile(bundlePath(two.round)),
      ),
    ).toBe(true);
  });

  it("follows the order of the structured bundle, not the one of the directories", async () => {
    const data = parts();
    data.structured.proposals.reverse();
    const { round } = await makeRound("order", data);
    expect((await cli(["assemble", "--round", round])).code).toBe(0);
    const bundle = JSON.parse(await readFile(bundlePath(round), "utf8"));
    expect(bundle.proposals.map((p: { id: string }) => p.id)).toEqual(
      [...data.ids].reverse(),
    );
  });

  it("produces a bundle that serve and validate accept as is", async () => {
    const { round } = await makeRound("validate");
    await cli(["assemble", "--round", round]);
    const text = await readFile(bundlePath(round), "utf8");
    const out = { stdout: "", stderr: "" };
    const result = await runCli(
      ["validate"],
      {
        stdin: (async function* () {
          yield new TextEncoder().encode(text);
        })(),
        stdout: { write: (chunk: string) => void (out.stdout += chunk) },
        stderr: { write: (chunk: string) => void (out.stderr += chunk) },
      },
      { env: {} },
    );
    expect(result.code).toBe(0);
    expect(out.stdout).toBe(
      "Valid bundle: 9 proposals, 9 free documents, 0 concepts.\n",
    );
  });

  it("resolves a relative --round against the working directory", async () => {
    const { round } = await makeRound("relative");
    const result = await cli(["assemble", "--round", "."], { cwd: round });
    expect(result.code).toBe(0);
    expect(await exists(bundlePath(round))).toBe(true);
  });

  it("writes to --out instead, and only there", async () => {
    const { round } = await makeRound("out");
    const target = join(round, "work", "candidate", "check.json");
    const result = await cli(["assemble", "--round", round, "--out", target]);
    expect(result.code).toBe(0);
    expect(await exists(target)).toBe(true);
    expect(await exists(bundlePath(round))).toBe(false);
    const relative = await cli(
      ["assemble", "--round", round, "--out", "work/two.json"],
      { cwd: round },
    );
    expect(relative.code).toBe(0);
    expect(await exists(join(round, "work", "two.json"))).toBe(true);
  });

  describe("files it cannot use", () => {
    it("names every missing file and writes nothing", async () => {
      const { round, data } = await makeRound("missing");
      const [a, b, c] = data.ids as [string, string, string];
      await rm(join(round, "proposals", a, "document.html"));
      await rm(join(round, "proposals", b, "free.json"));
      await rm(join(round, "proposals", c), { recursive: true });
      const result = await cli(["assemble", "--round", round]);
      expect(result.code).toBe(1);
      expect(result.stdout).toBe("");
      const message = errorOf(result.stderr);
      expect(message).toContain(`proposals/${a}/document.html`);
      expect(message).toContain(`proposals/${b}/free.json`);
      expect(message).toContain(`proposals/${c}/free.json`);
      expect(message).toContain(`proposals/${c}/document.html`);
      expect(message).toMatch(/missing/);
      expect(result.stderr.split("\n").filter(Boolean)).toHaveLength(1);
      expect(await exists(bundlePath(round))).toBe(false);
    });

    it("names a missing file and a document without the doctype together", async () => {
      const { round, data } = await makeRound("mixed");
      const [a, b] = data.ids as [string, string];
      await rm(join(round, "proposals", a, "free.json"));
      await writeFile(join(round, "proposals", b, "document.html"), "<p>x</p>");
      const result = await cli(["assemble", "--round", round]);
      expect(result.code).toBe(1);
      expect(errorOf(result.stderr)).toContain(`proposals/${a}/free.json`);
      expect(errorOf(result.stderr)).toContain(`proposals/${b}/document.html`);
      expect(await exists(bundlePath(round))).toBe(false);
    });

    it("names every invalid free.json and empty document", async () => {
      const { round, data } = await makeRound("invalid");
      const [a, b, c, d] = data.ids as [string, string, string, string];
      await writeFile(join(round, "proposals", a, "free.json"), "{ nope");
      await writeFile(join(round, "proposals", b, "free.json"), "[]");
      await writeFile(
        join(round, "proposals", c, "free.json"),
        JSON.stringify({ ...data.free[c], document: "<!doctype html>" }),
      );
      await writeFile(join(round, "proposals", d, "document.html"), "");
      const result = await cli(["assemble", "--round", round]);
      expect(result.code).toBe(1);
      const message = errorOf(result.stderr);
      expect(message).toContain(`proposals/${a}/free.json`);
      expect(message).toContain(`proposals/${b}/free.json`);
      expect(message).toContain(`proposals/${c}/free.json`);
      expect(message).toContain(`proposals/${d}/document.html`);
      expect(message).toMatch(/not valid JSON/);
      expect(message).toMatch(/must not contain "document"/);
      expect(await exists(bundlePath(round))).toBe(false);
    });

    it("names a missing or unusable structured.json", async () => {
      const { round } = await makeRound("structured");
      await rm(join(round, "work", "structured.json"));
      const missing = await cli(["assemble", "--round", round]);
      expect(missing.code).toBe(1);
      expect(errorOf(missing.stderr)).toContain("work/structured.json");
      for (const content of ["{", "[]", '{"proposals":[{"id":"../x"}]}']) {
        await writeFile(join(round, "work", "structured.json"), content);
        const result = await cli(["assemble", "--round", round]);
        expect(result.code, content).toBe(1);
        expect(errorOf(result.stderr), content).toContain(
          "work/structured.json",
        );
      }
      expect(await exists(bundlePath(round))).toBe(false);
    });

    it("refuses a round directory that does not exist", async () => {
      const result = await cli([
        "assemble",
        "--round",
        join(scratch, "nowhere"),
      ]);
      expect(result.code).toBe(1);
      expect(errorOf(result.stderr)).toMatch(/does not exist/);
    });

    it("leaves an earlier bundle untouched when the new one is invalid", async () => {
      const { round, data } = await makeRound("keeps");
      expect((await cli(["assemble", "--round", round])).code).toBe(0);
      const before = await readFile(bundlePath(round));
      await writeFile(
        join(round, "proposals", data.ids[0]!, "document.html"),
        "<p>no doctype</p>",
      );
      const result = await cli(["assemble", "--round", round]);
      expect(result.code).toBe(1);
      expect(errorOf(result.stderr)).toMatch(/^Invalid bundle: /);
      expect(errorOf(result.stderr)).toContain("Document must start with");
      expect(result.stdout).toBe("");
      expect((await readFile(bundlePath(round))).equals(before)).toBe(true);
      expect((await readdir(join(round, "work"))).sort()).toEqual([
        "bundle.json",
        "structured.json",
      ]);
    });
  });

  describe("the 4 MiB cap", () => {
    /**
     * A round whose written bundle is exactly `bytes` long. A control character
     * takes six bytes of the indented JSON (a Unicode escape) and one of the
     * document, so the nine documents stay under their own cap; the rest is
     * filled in single bytes.
     */
    async function roundOfSize(name: string, bytes: number) {
      const { round, data } = await makeRound(name);
      const at = (id: string) => join(round, "proposals", id, "document.html");
      const pad = async (each: number, rest: number) => {
        for (const [index, id] of data.ids.entries())
          await writeFile(
            at(id),
            `${data.documents[id]}<!--${"\u0001".repeat(each)}${index === 0 ? "x".repeat(rest) : ""}-->`,
          );
      };
      await pad(0, 0);
      expect((await cli(["assemble", "--round", round])).code).toBe(0);
      const need = bytes - (await stat(bundlePath(round))).size;
      const each = Math.floor(need / 6 / data.ids.length);
      await pad(each, need - each * 6 * data.ids.length);
      return round;
    }

    it("accepts a bundle whose written bytes, the final newline included, are exactly 4 MiB", async () => {
      const round = await roundOfSize("cap-exact", 4 * 1024 * 1024);
      const result = await cli(["assemble", "--round", round]);
      expect(result.stderr).toBe("");
      expect(result.code).toBe(0);
      expect((await stat(bundlePath(round))).size).toBe(4 * 1024 * 1024);
    });

    it("refuses a bundle that is one byte over 4 MiB only with its final newline, writing nothing", async () => {
      const round = await roundOfSize("cap-newline", 4 * 1024 * 1024 + 1);
      const before = await readFile(bundlePath(round));
      const result = await cli(["assemble", "--round", round]);
      expect(result.code).toBe(1);
      expect(errorOf(result.stderr)).toBe(CAP_MESSAGE);
      expect((await readFile(bundlePath(round))).equals(before)).toBe(true);
    });

    it("refuses one file over it with the validation message", async () => {
      const { round, data } = await makeRound("cap-one");
      await writeFile(
        join(round, "proposals", data.ids[0]!, "document.html"),
        `<!doctype html>${"x".repeat(5 * 1024 * 1024)}`,
      );
      const result = await cli(["assemble", "--round", round]);
      expect(result.code).toBe(1);
      expect(errorOf(result.stderr)).toContain(CAP_MESSAGE);
      expect(await exists(bundlePath(round))).toBe(false);
    });

    it("refuses nine files that are under it each and over it together, with the same message", async () => {
      const { round, data } = await makeRound("cap-sum");
      for (const id of data.ids)
        await writeFile(
          join(round, "proposals", id, "document.html"),
          `<!doctype html>${"x".repeat(480 * 1024)}`,
        );
      const result = await cli(["assemble", "--round", round]);
      expect(result.code).toBe(1);
      expect(errorOf(result.stderr)).toBe(CAP_MESSAGE);
      expect(await exists(bundlePath(round))).toBe(false);
    });
  });

  describe("proposals that are not in the structured bundle", () => {
    it("ignores them and says so in one warning, without failing", async () => {
      const { round, data } = await makeRound("ghost");
      await mkdir(join(round, "proposals", "ghost"), { recursive: true });
      await writeFile(join(round, "proposals", "ghost", "free.json"), "{");
      await writeFile(join(round, "stray.txt"), "x");
      await writeFile(join(round, "proposals", "notes.md"), "x");
      const result = await cli(["assemble", "--round", round]);
      expect(result.code).toBe(0);
      expect(result.stdout).toBe(
        "Valid bundle: 9 proposals, 9 free documents, 0 concepts.\n",
      );
      const lines = result.stderr.split("\n").filter(Boolean);
      expect(lines).toHaveLength(1);
      const warning = (JSON.parse(lines[0]!) as { warning: string }).warning;
      expect(warning).toContain("proposals/ghost");
      expect(warning).toMatch(/not in work\/structured\.json/);
      const bundle = JSON.parse(await readFile(bundlePath(round), "utf8"));
      expect(bundle.proposals.map((p: { id: string }) => p.id)).toEqual(
        data.ids,
      );
      expect(JSON.stringify(bundle)).not.toContain("ghost");
    });
  });

  describe("paths stay inside the round", () => {
    it("refuses a symlinked file that resolves outside, naming it", async () => {
      const { round, data } = await makeRound("link-out");
      const outside = await fresh("outside");
      await writeFile(join(outside, "secret.html"), "<!doctype html><p>x</p>");
      const target = join(round, "proposals", data.ids[0]!, "document.html");
      await rm(target);
      await symlink(join(outside, "secret.html"), target);
      const result = await cli(["assemble", "--round", round]);
      expect(result.code).toBe(1);
      expect(errorOf(result.stderr)).toContain(
        `proposals/${data.ids[0]}/document.html`,
      );
      expect(errorOf(result.stderr)).toMatch(/outside the round/);
      expect(await exists(bundlePath(round))).toBe(false);
    });

    it("refuses a symlinked proposal directory that resolves outside", async () => {
      const { round, data } = await makeRound("dir-out");
      const outside = await fresh("outside-dir");
      await writeFile(join(outside, "free.json"), '{"assets":[]}');
      await writeFile(join(outside, "document.html"), "<!doctype html>");
      const dir = join(round, "proposals", data.ids[1]!);
      await rm(dir, { recursive: true });
      await symlink(outside, dir);
      const result = await cli(["assemble", "--round", round]);
      expect(result.code).toBe(1);
      expect(errorOf(result.stderr)).toMatch(/outside the round/);
    });

    it("allows a symlink that stays inside the round", async () => {
      const { round, data } = await makeRound("link-in");
      const target = join(round, "proposals", data.ids[0]!, "document.html");
      const real = join(round, "work", "kept.html");
      await writeFile(real, data.documents[data.ids[0]!]!);
      await rm(target);
      await symlink(real, target);
      const result = await cli(["assemble", "--round", round]);
      expect(result.code).toBe(0);
    });

    it("refuses an --out outside the round, in the round directory itself, or over an input", async () => {
      const { round } = await makeRound("bad-out");
      const outside = join(scratch, "elsewhere.json");
      for (const out of [
        outside,
        join(round, "..", "up.json"),
        join(round, "bundle.json"),
        join(round, "work", "structured.json"),
        join(round, "proposals", "x.json"),
        round,
      ]) {
        const before = await readFile(
          join(round, "work", "structured.json"),
          "utf8",
        );
        const result = await cli(["assemble", "--round", round, "--out", out]);
        expect(result.code, out).toBe(2);
        expect(errorOf(result.stderr), out).toContain("--out");
        expect(result.stdout, out).toBe("");
        expect(
          await readFile(join(round, "work", "structured.json"), "utf8"),
        ).toBe(before);
      }
      expect(await exists(outside)).toBe(false);
      expect(await exists(join(scratch, "up.json"))).toBe(false);
      expect(await exists(join(round, "bundle.json"))).toBe(false);
    });

    it("refuses an --out that is an input reached through a symlink, leaving the input unchanged", async () => {
      const structured = join("work", "structured.json");
      const linked = await makeRound("out-dir-link");
      await rename(join(linked.round, "work"), join(linked.round, "real"));
      await symlink("real", join(linked.round, "work"));
      const doc = await makeRound("out-doc-link");
      const target = join(doc.round, "work", "target.json");
      const document = join(
        doc.round,
        "proposals",
        doc.data.ids[0]!,
        "document.html",
      );
      await rm(document);
      await writeFile(target, doc.data.documents[doc.data.ids[0]!]!);
      await symlink(target, document);
      for (const [round, out, input] of [
        [
          linked.round,
          join(linked.round, structured),
          join(linked.round, "real", "structured.json"),
        ],
        [doc.round, target, target],
      ] as const) {
        const before = await readFile(input, "utf8");
        const result = await cli(["assemble", "--round", round, "--out", out]);
        expect(result.code, out).toBe(2);
        expect(errorOf(result.stderr), out).toContain("--out");
        expect(await readFile(input, "utf8")).toBe(before);
      }
    });

    it("refuses an --out whose folder is a symlink to outside the round", async () => {
      const { round } = await makeRound("out-link");
      const outside = await fresh("out-outside");
      await symlink(outside, join(round, "work", "out"));
      const result = await cli([
        "assemble",
        "--round",
        round,
        "--out",
        join(round, "work", "out", "b.json"),
      ]);
      expect(result.code).toBe(2);
      expect(errorOf(result.stderr)).toContain("--out");
      expect(await readdir(outside)).toEqual([]);
    });

    it("never reads a proposal id that is a path", async () => {
      const data = parts();
      data.structured.proposals[0]!.id = "../../etc";
      const { round } = await makeRound("id-path", data);
      const result = await cli(["assemble", "--round", round]);
      expect(result.code).toBe(1);
      expect(errorOf(result.stderr)).toContain("work/structured.json");
      expect(errorOf(result.stderr)).toMatch(/not a valid proposal id/);
    });
  });

  describe("usage", () => {
    it.each([
      [[]],
      [["--out", "x.json"]],
      [["--round"]],
      [["--round", "--out", "x"]],
      [["--round", "a", "--round", "b"]],
      [["--round", "a", "--out"]],
      [["--round", "a", "--out", "b", "--out", "c"]],
      [["--round", "a", "--bogus"]],
      [["--round", "a", "extra"]],
      [["--round="]],
    ])(
      "exits 2 with the usage line for %j and writes nothing",
      async (args) => {
        const dir = await fresh("usage");
        const result = await cli(["assemble", ...args], { cwd: dir });
        expect(result.code).toBe(2);
        expect(result.stdout).toBe("");
        expect(errorOf(result.stderr)).toContain(`Usage: ${USAGE}`);
        expect(await readdir(dir)).toEqual([]);
      },
    );

    it("is in the help and in the short usage", async () => {
      expect(HELP).toContain(USAGE);
      expect(HELP).toContain("work/bundle.json");
      expect(HELP).toContain("work/structured.json");
      expect(HELP).toMatch(/Reads nothing from stdin/);
      expect(HELP).toMatch(/Writes the bundle indented with 2 spaces/);
      expect(HELP).not.toMatch(/Writes the bundle compactly/);
      const short = await cli(["nope"]);
      expect(errorOf(short.stderr)).toContain(USAGE);
    });
  });

  describe("timings", () => {
    it("records one assemble line, without paths", async () => {
      const { round } = await makeRound("timings");
      const file = join(await fresh("timings-file"), "t.jsonl");
      const env = { DESIGNIT_TIMINGS: file };
      const ok = await cli(["assemble", "--round", round], { env });
      await rm(join(round, "proposals", "request-first", "free.json"));
      const bad = await cli(
        ["assemble", "--round", round, "--out", join(round, "work", "b.json")],
        { env },
      );
      expect([ok.code, bad.code]).toEqual([0, 1]);
      const text = await readFile(file, "utf8");
      const records = text
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line));
      expect(records).toHaveLength(2);
      expect(records[0]).toMatchObject({
        command: "assemble",
        args: ["--round"],
        exit: 0,
      });
      expect(records[1]).toMatchObject({
        command: "assemble",
        args: ["--round", "--out"],
        exit: 1,
      });
      expect(Date.parse(records[0].at)).not.toBeNaN();
      expect(records[0].ms).toBeGreaterThanOrEqual(0);
      expect(text).not.toContain(round);
    });

    it("writes no timing line when DESIGNIT_TIMINGS is unset", async () => {
      const { round } = await makeRound("timings-off");
      const dir = await fresh("timings-off-dir");
      await cli(["assemble", "--round", round], { cwd: dir });
      expect(await readdir(dir)).toEqual([]);
    });
  });
});
