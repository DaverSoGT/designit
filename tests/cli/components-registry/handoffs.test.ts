import {
  appendFileSync,
  existsSync,
  mkdirSync,
  renameSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { lstat, symlink, writeFile, type FileHandle } from "node:fs/promises";
import { join, sep } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readHandoffs } from "../../../src/cli/components-registry/handoffs";
import { opened } from "../detect/fs-spy";
import { outsideDir, project, useScratch } from "../detect/helpers";
import { register, svelteKit } from "./helpers";

/**
 * `run` sees every listing, lookup and open (throwing fails the call); `fake`
 * adds folders to the listing of a directory without creating them (a name
 * ending in `@` is listed as a symlink).
 */
const hook = vi.hoisted(() => ({
  run: undefined as ((op: string, path: string) => void) | undefined,
  fake: new Map<string, string[]>(),
  real: undefined as ((path: string) => string) | undefined,
  handle: undefined as ((handle: FileHandle, path: string) => void) | undefined,
}));

vi.mock("node:fs/promises", async (importOriginal) => {
  const { wrapFs } = await import("../detect/fs-spy");
  const spied = wrapFs(
    await importOriginal<typeof import("node:fs/promises")>(),
  );
  const hooked = <F>(op: string, call: F) =>
    (async (...args: unknown[]) => {
      hook.run?.(op, String(args[0]));
      const result = await (call as (...args: unknown[]) => Promise<unknown>)(
        ...args,
      );
      const fake = op === "readdir" && hook.fake.get(String(args[0]));
      if (!fake) return result;
      return [
        ...(result as unknown[]),
        ...fake.map((name) => ({
          name: name.replace(/@$/, ""),
          isDirectory: () => !name.endsWith("@"),
          isFile: () => false,
          isSymbolicLink: () => name.endsWith("@"),
        })),
      ];
    }) as F;
  return {
    ...spied,
    lstat: hooked("lstat", spied.lstat),
    open: async (...args: Parameters<typeof spied.open>) => {
      const handle = await hooked("open", spied.open)(...args);
      hook.handle?.(handle, String(args[0]));
      return handle;
    },
    realpath: async (path: string) => {
      const real = await spied.realpath(path);
      return hook.real?.(real) ?? real;
    },
    readdir: hooked("readdir", spied.readdir),
    stat: hooked("stat", spied.stat),
  };
});

afterEach(() => {
  hook.run = hook.real = hook.handle = undefined;
  hook.fake.clear();
});

const failing = (code: string) => Object.assign(new Error(code), { code });

useScratch();

describe("designit components: the implemented design", () => {
  const handoffs = (...statuses: string[]) =>
    JSON.stringify({
      version: 1,
      handoffs: Object.fromEntries(
        statuses.map((status, index) => [`0${index + 1}-a.html`, { status }]),
      ),
    });
  const none =
    "omitted: no design/<slug>/handoffs.json records an implemented artboard";
  const several =
    "omitted: more than one implemented artboard is recorded in design/*/handoffs.json";

  it("records the only implemented artboard", async () => {
    const root = await project({
      ...svelteKit,
      "design/system.md": "# s",
      "design/plus/handoffs.json": handoffs("implemented", "queued"),
      "design/other/handoffs.json": handoffs("sent"),
    });
    const { registry, summary } = await register(root);
    const implemented = { slug: "plus", artboard: "01-a.html" };
    expect(registry.implemented).toEqual(implemented);
    expect(summary.implemented).toEqual(implemented);
    expect(summary).not.toHaveProperty("implementedNote");
  });

  it.each<[string, Record<string, string>, string]>([
    ["none", { "design/a/handoffs.json": handoffs("sent") }, none],
    [
      "two designs",
      {
        "design/a/handoffs.json": handoffs("implemented"),
        "design/b/handoffs.json": handoffs("implemented"),
      },
      several,
    ],
    [
      "two artboards of one design",
      {
        "design/a/handoffs.json": handoffs("implemented", "implemented"),
      },
      several,
    ],
  ])("omits it when the record shows %s", async (_, files, why) => {
    const root = await project({ ...svelteKit, ...files });
    const { registry, summary } = await register(root);
    expect(registry).not.toHaveProperty("implemented");
    expect(summary.implemented).toBeNull();
    expect(summary.implementedNote).toBe(why);
  });

  it.each(["", "not-an-artboard", "../draft.html"])(
    "ignores the whole file when any entry has the key %j",
    async (key) => {
      const root = await project({
        ...svelteKit,
        "design/a/handoffs.json": JSON.stringify({
          handoffs: {
            "01-a.html": { status: "implemented" },
            [key]: { status: "sent" },
          },
        }),
      });
      const { registry, summary } = await register(root);
      expect(registry).not.toHaveProperty("implemented");
      expect(registry.notes).toEqual([
        "handoffs-ignored:design/a/handoffs.json",
      ]);
      expect(summary.implementedNote).toBe(
        "omitted: unknown, because not every design folder was checked: a handoffs.json was ignored",
      );
    },
  );

  it("skips and names a handoffs file it cannot trust", async () => {
    const outside = await outsideDir();
    await writeFile(join(outside, "h.json"), handoffs("implemented"));
    const root = await project({
      ...svelteKit,
      "design/broken/handoffs.json": "{",
      "design/shape/handoffs.json": '{"handoffs":[]}',
      "design/huge/handoffs.json": " ".repeat(300 * 1024),
      "design/name/handoffs.json": JSON.stringify({
        handoffs: { "../x.html": { status: "implemented" } },
      }),
      "design/linked/a": "a",
      "design/null/handoffs.json": handoffs("implemented").replace(
        "}}}",
        '},"b.html":null}}',
      ),
      "design/text/handoffs.json": '{"handoffs":{"a.html":"implemented"}}',
    });
    await symlink(
      join(outside, "h.json"),
      join(root, "design/linked/handoffs.json"),
    );
    await symlink(outside, join(root, "design/away"));
    const { registry, summary } = await register(root);
    expect(registry).not.toHaveProperty("implemented");
    expect(registry.notes).toEqual([
      "symlink-outside-root",
      ...["broken", "huge", "linked", "name", "null", "shape", "text"].map(
        (slug) => `handoffs-ignored:design/${slug}/handoffs.json`,
      ),
    ]);
    expect(summary.notes).toEqual(registry.notes);
    expect(summary.truncated).toBe(false);
    expect(opened.paths.filter((path) => path.startsWith(outside))).toEqual([]);
  });
});

describe("designit components: design folders it does not check", () => {
  const implemented = JSON.stringify({
    handoffs: { "01-a.html": { status: "implemented" } },
  });
  const unknown = (why: string) =>
    `omitted: unknown, because not every design folder was checked: ${why}`;
  const byName = "a design folder was not opened because of its name";
  const unread = "a handoffs.json could not be read";
  /** Folder names the scan skips; the last two are private stores, never named. */
  const route = "forgot-password";
  const stores = ["secrets", "credentials"];

  async function outcome(root: string) {
    const { registry, summary, text } = await register(root);
    return {
      implemented: registry.implemented,
      why: summary.implementedNote,
      truncated: registry.truncated,
      notes: registry.notes,
      text,
    };
  }

  it.each<[string, Record<string, string>]>([
    ["a design/ the scan reads", {}],
    ["a design/ the scan leaves out", { "design/system.md": "# s" }],
  ])("never looks into a private-looking folder of %s", async (_, extra) => {
    const root = await project({
      ...svelteKit,
      ...extra,
      "design/plus/handoffs.json": implemented,
    });
    const design = join(root, "design");
    hook.fake.set(design, [route, ...stores]);
    const touched: string[] = [];
    hook.run = (_op, path) => void touched.push(path);
    const result = await outcome(root);
    const inside = [route, ...stores].map((name) => join(design, name));
    expect(
      touched.filter((path) =>
        inside.some((dir) => path === dir || path.startsWith(dir + sep)),
      ),
    ).toEqual([]);
    expect(result.implemented).toBeUndefined();
    expect(result.why).toBe(unknown(byName));
    expect(result.truncated).toBe(false);
    expect(result.notes).toEqual([
      `name-skipped: 1 folder was not read because of its name (everything inside a folder was not read); components.json is regenerated, so list its components by hand in design/system.md: design/${route}/`,
    ]);
    for (const name of stores) expect(result.text).not.toContain(name);
  });

  it("does not look up a symlink with a private-looking name", async () => {
    const root = await project({
      ...svelteKit,
      "design/a/handoffs.json": implemented,
    });
    const design = join(root, "design");
    hook.fake.set(design, [`${route}@`]);
    const touched: string[] = [];
    hook.run = (_op, path) => void touched.push(path);
    const result = await outcome(root);
    expect(touched).not.toContain(join(design, route));
    expect(result.implemented).toBeUndefined();
    expect(result.why).toBe(unknown(byName));
  });

  it.each<[string, Record<string, string>, string[], string]>([
    [
      "a malformed file",
      { "design/b/handoffs.json": "{" },
      [],
      "a handoffs.json was ignored",
    ],
    ["a private store", {}, [stores[0]!], byName],
    [
      "a folder that is not a design slug",
      { "design/my design/handoffs.json": implemented },
      [],
      "a folder in design/ has a name that is not a design slug",
    ],
  ])("says unknown with %s", async (_, files, fake, why) => {
    const root = await project({
      ...svelteKit,
      "design/a/handoffs.json": implemented,
      ...files,
    });
    hook.fake.set(join(root, "design"), fake);
    const result = await outcome(root);
    expect(result.implemented).toBeUndefined();
    expect(result.why).toBe(unknown(why));
    expect(result.truncated).toBe(false);
  });

  it.each([
    ["lstat", true],
    ["open", true],
    ["lstat", false],
  ])(
    "uses nothing of a folder swapped for a symlink before %s (record: %s)",
    async (op, recorded) => {
      const outside = await outsideDir();
      mkdirSync(join(outside, "a"));
      if (recorded)
        writeFileSync(join(outside, "a/handoffs.json"), implemented);
      const root = await project({ ...svelteKit, "design/a/x": "" });
      const folder = join(root, "design/a");
      writeFileSync(join(folder, "handoffs.json"), implemented);
      hook.run = (called, at) => {
        if (called !== op || at !== join(folder, "handoffs.json")) return;
        hook.run = undefined;
        renameSync(folder, join(outside, "moved"));
        symlinkSync(join(outside, "a"), folder);
      };
      const result = await outcome(root);
      expect(result.implemented).toBeUndefined();
      expect(result.why).toBe(unknown(unread));
    },
  );

  it("names a leftover of a killed run and keeps it", async () => {
    const left = "design/.components-1-ab.previous";
    const root = await project({ ...svelteKit, [left]: "mine" });
    expect((await outcome(root)).notes).toEqual([`leftover:${left}`]);
    expect((await lstat(join(root, left))).isFile()).toBe(true);
  });

  it("records it beside folders without a record and hidden folders", async () => {
    const root = await project({
      ...svelteKit,
      "design/a/handoffs.json": implemented,
      "design/empty/notes.md": "x",
      "design/.cache/handoffs.json": "{",
    });
    const result = await outcome(root);
    expect(result.implemented).toEqual({ slug: "a", artboard: "01-a.html" });
    expect(result.why).toBeUndefined();
  });

  it("says unknown, and partial, past 200 design folders", async () => {
    const files = Object.fromEntries(
      Array.from({ length: 201 }, (_, at) => [`design/d${at + 100}/a`, ""]),
    );
    const root = await project({
      ...svelteKit,
      ...files,
      "design/d100/handoffs.json": implemented,
    });
    const result = await outcome(root);
    expect(result.implemented).toBeUndefined();
    expect(result.why).toBe(unknown("there are more than 200 design folders"));
    expect(result.truncated).toBe(true);
    expect(result.notes).toContain("handoffs-ignored:too-many-designs");
  });

  it.each([
    ["lstat", "design/b/handoffs.json", unread],
    ["open", "design/b/handoffs.json", unread],
    ["readdir", "design", "design/ could not be listed"],
  ])(
    "says unknown, and partial, when %s of %s fails",
    async (op, path, why) => {
      const root = await project({
        ...svelteKit,
        "design/system.md": "# s",
        "design/a/handoffs.json": implemented,
        "design/b/handoffs.json": implemented.replace("implemented", "sent"),
      });
      hook.run = (called, at) => {
        if (called === op && at === join(root, path)) throw failing("EACCES");
      };
      const result = await outcome(root);
      expect(result.implemented).toBeUndefined();
      expect(result.why).toBe(unknown(why));
      expect(result.truncated).toBe(true);
    },
  );
});

describe("designit components: what it reads of design/", () => {
  const implemented = JSON.stringify({
    handoffs: { "01-a.html": { status: "implemented" } },
  });
  const found = { slug: "a", artboard: "01-a.html" };

  it.each([
    ["before it is listed", "readdir", "design"],
    ["while a record is looked up", "lstat", "design/a"],
  ])(
    "uses nothing of another real folder put in place of design/ %s",
    async (_, op, at) => {
      const root = await project({
        "design/a/x": "",
        "other/a/handoffs.json": implemented,
      });
      const design = join(root, "design");
      const checked = await lstat(design);
      hook.run = (called, path) => {
        if (called !== op || path !== join(root, at)) return;
        hook.run = undefined;
        renameSync(design, `${design}-old`);
        renameSync(join(root, "other"), design);
      };
      const result = await readHandoffs(design, checked);
      expect(result.implemented).toEqual([]);
      expect(result.unchecked).not.toEqual([]);
      expect(result.truncated).toBe(true);
    },
  );

  it("treats a real path that differs only in case as outside design/", async () => {
    const root = await project({
      ...svelteKit,
      "design/a/handoffs.json": implemented,
    });
    const file = join(root, "design/a/handoffs.json");
    hook.real = (path) =>
      path === file ? join(root, "DESIGN/a/handoffs.json") : path;
    const { registry } = await register(root);
    expect(registry).not.toHaveProperty("implemented");
    expect(registry.notes).toEqual(["handoffs-unread:design/a/handoffs.json"]);
  });

  it("works when the root is typed in another case", async (context) => {
    const root = await project({
      ...svelteKit,
      "design/a/handoffs.json": implemented,
    });
    const typed = root.toUpperCase();
    // Only a case-insensitive filesystem finds it under that spelling.
    context.skip(!existsSync(typed));
    const { registry } = await register(typed);
    expect(registry.implemented).toEqual(found);
    expect(registry.notes).toEqual([]);
  });

  const limit = 256 * 1024;
  const padded = (size: number) =>
    implemented + " ".repeat(size - implemented.length);

  it.each([
    [limit, true],
    [limit + 1, false],
  ])("takes a record of %i bytes: %s", async (size, taken) => {
    const root = await project({
      ...svelteKit,
      "design/a/handoffs.json": padded(size),
    });
    const { registry } = await register(root);
    expect(registry.implemented).toEqual(taken ? found : undefined);
    expect(registry.notes).toEqual(
      taken ? [] : ["handoffs-ignored:design/a/handoffs.json"],
    );
  });

  it("reads at most 256 KiB and a byte of a record that grew", async () => {
    const root = await project({
      ...svelteKit,
      "design/a/handoffs.json": implemented,
    });
    let taken = 0;
    hook.handle = (handle, path) => {
      if (path !== join(root, "design/a/handoffs.json")) return;
      const stat = handle.stat.bind(handle);
      const read = handle.read.bind(handle) as typeof handle.read;
      const whole = handle.readFile.bind(handle);
      handle.stat = (async () => {
        const info = await stat();
        appendFileSync(path, " ".repeat(2 * limit));
        return info;
      }) as typeof handle.stat;
      handle.read = (async (...args: Parameters<typeof read>) => {
        const result = await read(...args);
        taken += result.bytesRead;
        return result;
      }) as typeof handle.read;
      handle.readFile = (async (encoding: "utf8") => {
        const text = await whole(encoding);
        taken += Buffer.byteLength(text);
        return text;
      }) as typeof handle.readFile;
    };
    const { registry } = await register(root);
    expect(registry).not.toHaveProperty("implemented");
    expect(registry.notes).toEqual(["handoffs-ignored:design/a/handoffs.json"]);
    expect(taken).toBe(limit + 1);
  });

  it("keeps the notes that explain truncated past 100, and counts the rest", async () => {
    const files = Object.fromEntries(
      Array.from({ length: 105 }, (_, at) => [
        `design/d${at + 100}/handoffs.json`,
        "{",
      ]),
    );
    const root = await project({
      ...svelteKit,
      ...files,
      "design/z/handoffs.json": implemented,
    });
    hook.run = (op, path) => {
      if (op === "open" && path === join(root, "design/z/handoffs.json"))
        throw failing("EACCES");
    };
    const { registry, summary } = await register(root);
    expect(registry.truncated).toBe(true);
    expect(registry.notes).toHaveLength(100);
    expect(registry.notes).toContain("handoffs-unread:design/z/handoffs.json");
    expect(registry.notes[99]).toBe("notes-omitted:7");
    expect(summary.notes).toEqual(registry.notes);
  });
});
