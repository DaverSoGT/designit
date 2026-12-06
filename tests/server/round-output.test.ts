import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  openRoundOutput,
  resolveOutDir,
  writeAtomic,
} from "../../server/round-output";

let scratch: string;
beforeAll(async () => {
  scratch = await mkdtemp(join(tmpdir(), "round-output-test-"));
});
afterAll(async () => {
  if (scratch) await rm(scratch, { recursive: true, force: true });
});
const fresh = async (name: string) => {
  const dir = join(scratch, name);
  await mkdir(dir);
  return dir;
};
const names = async (dir: string) => (await readdir(dir)).sort();

describe("writeAtomic", () => {
  it("replaces the file through a new inode and leaves no temporary file", async () => {
    const dir = await fresh("atomic");
    const path = join(dir, "a.json");
    await writeAtomic(path, "one");
    const first = await stat(path);
    await writeAtomic(path, "two");
    expect(await readFile(path, "utf8")).toBe("two");
    expect(await names(dir)).toEqual(["a.json"]);
    // A rename puts a different file in place; truncating in place would keep the inode.
    if (process.platform !== "win32")
      expect((await stat(path)).ino).not.toBe(first.ino);
  });

  it("fails without touching the target or leaving a temporary file behind", async () => {
    const dir = await fresh("atomic-fail");
    // The target is a directory: the rename cannot succeed.
    await mkdir(join(dir, "target"));
    await expect(writeAtomic(join(dir, "target"), "x")).rejects.toThrow();
    expect(await names(dir)).toEqual(["target"]);
    expect((await stat(join(dir, "target"))).isDirectory()).toBe(true);
    await expect(writeAtomic(join(dir, "missing", "a"), "x")).rejects.toThrow();
  });
});

describe("resolveOutDir", () => {
  it("returns the real path of an existing or future directory", async () => {
    const base = await fresh("resolve");
    const real = await resolveOutDir(join(base, "a", "b"), []);
    expect(real.endsWith(join("resolve", "a", "b"))).toBe(true);
    // Resolving creates nothing.
    expect(await names(base)).toEqual([]);
    const link = join(scratch, "resolve-link");
    await symlink(base, link);
    expect(await resolveOutDir(link, [])).toBe(await resolveOutDir(base, []));
  });

  it("refuses a file, a path below a file, and overlaps with protected roots", async () => {
    const base = await fresh("refuse");
    const file = join(base, "file");
    await writeFile(file, "x");
    await expect(resolveOutDir(file, [])).rejects.toThrow(/not a directory/);
    await expect(resolveOutDir(join(file, "sub"), [])).rejects.toThrow(
      /output directory/i,
    );
    const root = await fresh("root");
    await mkdir(join(root, "inner"));
    const alias = join(scratch, "root-alias");
    await symlink(root, alias);
    for (const refused of [
      root,
      join(root, "inner"),
      join(root, "not", "yet"),
      alias,
      join(alias, "inner"),
      scratch,
    ])
      await expect(resolveOutDir(refused, [root]), refused).rejects.toThrow(
        /outside/i,
      );
    // A sibling whose name merely starts with the root's name is fine.
    await expect(
      resolveOutDir(join(scratch, "root-sibling"), [root]),
    ).resolves.toBeTruthy();
  });
});

describe("openRoundOutput", () => {
  const proposal = (id: string) => JSON.stringify({ id, name: id });
  async function open(name: string) {
    const dir = join(await fresh(name), "round");
    const reports: string[] = [];
    const output = await openRoundOutput({
      dir,
      protectedRoots: [],
      bundle: '{"v":0}',
      report: (line) => reports.push(line),
    });
    return { dir, output, reports };
  }

  it("writes the first bundle and session.json, then history and chosen files in order", async () => {
    const { dir, output, reports } = await open("open");
    expect(await names(dir)).toEqual(["bundle.json", "session.json"]);
    // Two replacements queued back to back land in order.
    const a = output.replaced({
      previousBundle: '{"v":0}',
      previousVersion: 2,
      bundle: '{"v":1}',
      version: 3,
      selectedId: "alpha",
    });
    const b = output.replaced({
      previousBundle: '{"v":1}',
      previousVersion: 3,
      bundle: '{"v":2}',
      version: 4,
      selectedId: "alpha",
    });
    await Promise.all([a, b]);
    expect(await readFile(join(dir, "bundle.json"), "utf8")).toBe('{"v":2}');
    expect(await readFile(join(dir, "history", "bundle-2.json"), "utf8")).toBe(
      '{"v":0}',
    );
    expect(await readFile(join(dir, "history", "bundle-3.json"), "utf8")).toBe(
      '{"v":1}',
    );
    await output.chosen({
      id: "alpha",
      proposal: proposal("alpha"),
      document: async () => "<!doctype html>",
      tokens: () => ({ tokensJson: '{"t":1}', css: ":root {\n}\n" }),
      version: 5,
    });
    expect(
      await readFile(join(dir, "chosen", "alpha", "tokens.json"), "utf8"),
    ).toBe('{"t":1}');
    expect(
      await readFile(join(dir, "chosen", "alpha", "tokens.css"), "utf8"),
    ).toBe(":root {\n}\n");
    expect(
      await readFile(join(dir, "chosen", "alpha", "document.html"), "utf8"),
    ).toBe("<!doctype html>");
    expect(
      JSON.parse(await readFile(join(dir, "session.json"), "utf8")),
    ).toMatchObject({
      version: 5,
      selectedId: "alpha",
    });
    expect(reports).toEqual([]);
  });

  it("never throws: failures become one JSON warning line each", async () => {
    const { dir, output, reports } = await open("failures");
    await writeFile(join(dir, "history"), "in the way");
    await expect(
      output.replaced({
        previousBundle: "{}",
        previousVersion: 0,
        bundle: '{"v":9}',
        version: 1,
        selectedId: "alpha",
      }),
    ).resolves.toBeUndefined();
    // The new bundle is still written when only the history failed.
    expect(await readFile(join(dir, "bundle.json"), "utf8")).toBe('{"v":9}');
    expect(reports.length).toBeGreaterThan(0);
    for (const line of reports)
      expect(Object.keys(JSON.parse(line))).toEqual(["warning"]);
    await expect(
      output.chosen({
        id: "../escape",
        proposal: proposal("x"),
        version: 2,
      }),
    ).resolves.toBeUndefined();
    // An id that is not a plain slug never becomes a path.
    expect(await names(scratch)).not.toContain("escape");
    expect(await names(dir)).not.toContain("chosen");
  });

  it("drops a document left by an earlier choice when the proposal has none now or cannot be composed", async () => {
    const { dir, output, reports } = await open("stale");
    const document = join(dir, "chosen", "alpha", "document.html");
    await output.chosen({
      id: "alpha",
      proposal: proposal("alpha"),
      document: async () => "<p>one</p>",
      version: 1,
    });
    expect(await readFile(document, "utf8")).toBe("<p>one</p>");
    await output.chosen({
      id: "alpha",
      proposal: proposal("alpha"),
      version: 2,
    });
    await expect(stat(document)).rejects.toThrow();
    await output.chosen({
      id: "alpha",
      proposal: proposal("alpha"),
      document: async () => "<p>two</p>",
      version: 3,
    });
    await output.chosen({
      id: "alpha",
      proposal: proposal("alpha"),
      document: async () => {
        throw new Error("Asset is missing.");
      },
      version: 4,
    });
    await expect(stat(document)).rejects.toThrow();
    expect(await names(join(dir, "chosen", "alpha"))).toEqual([
      "proposal.json",
    ]);
    expect(reports.map((line) => JSON.parse(line).warning)).toEqual([
      "Could not save chosen/alpha/document.html: Asset is missing.",
    ]);
  });

  it("warns once when the tokens cannot be exported, keeps the rest and drops stale token files", async () => {
    const { dir, output, reports } = await open("tokens");
    const where = join(dir, "chosen", "alpha");
    const tokens = () => ({ tokensJson: '{"t":1}', css: "a {}\n" });
    await output.chosen({
      id: "alpha",
      proposal: proposal("alpha"),
      tokens,
      version: 1,
    });
    expect(await names(where)).toEqual([
      "proposal.json",
      "tokens.css",
      "tokens.json",
    ]);
    await output.chosen({
      id: "alpha",
      proposal: proposal("alpha"),
      tokens: () => {
        throw new Error("Invalid tokens.");
      },
      version: 2,
    });
    expect(await names(where)).toEqual(["proposal.json"]);
    expect(reports.map((line) => JSON.parse(line).warning)).toEqual([
      "Could not save chosen/alpha/tokens.json and tokens.css: Invalid tokens.",
    ]);
    expect(
      JSON.parse(await readFile(join(dir, "session.json"), "utf8")),
    ).toMatchObject({ version: 2, selectedId: "alpha" });
    // Without a tokens function (a caller that has none) none are left behind either.
    await output.chosen({
      id: "alpha",
      proposal: proposal("alpha"),
      tokens,
      version: 3,
    });
    await output.chosen({
      id: "alpha",
      proposal: proposal("alpha"),
      version: 4,
    });
    expect(await names(where)).toEqual(["proposal.json"]);
  });

  it("reports a token file that cannot be written without touching the others", async () => {
    const { dir, output, reports } = await open("token-write");
    const where = join(dir, "chosen", "alpha");
    await mkdir(where, { recursive: true });
    // A directory where tokens.json goes: the rename cannot replace it.
    await mkdir(join(where, "tokens.json"));
    await output.chosen({
      id: "alpha",
      proposal: proposal("alpha"),
      tokens: () => ({ tokensJson: "{}", css: "a {}\n" }),
      version: 1,
    });
    expect(
      (await names(where)).filter((name) => name !== "tokens.json"),
    ).toEqual(["proposal.json", "tokens.css"]);
    expect(reports.map((line) => JSON.parse(line).warning)).toEqual([
      expect.stringMatching(/^Could not save chosen\/alpha\/tokens\.json: /),
    ]);
    expect((await readdir(where)).some((name) => name.startsWith(".tmp"))).toBe(
      false,
    );
  });

  it("does not follow a chosen/ link out of the directory", async () => {
    const { dir, output, reports } = await open("link");
    const outside = await fresh("outside");
    await symlink(outside, join(dir, "chosen"));
    await output.chosen({
      id: "alpha",
      proposal: proposal("alpha"),
      version: 1,
    });
    expect(await names(outside)).toEqual([]);
    expect(reports.length).toBeGreaterThan(0);
  });
});
