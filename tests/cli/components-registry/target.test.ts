import { execFileSync } from "node:child_process";
import {
  openSync,
  renameSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import {
  chmod,
  chown,
  lstat,
  mkdir,
  readFile,
  readdir,
  readlink,
  symlink,
  utimes,
  writeFile,
} from "node:fs/promises";
import type { FileHandle } from "node:fs/promises";
import { join, sep } from "node:path";
import { checkTarget } from "../../../src/cli/components-registry/target";
import { afterEach, describe, expect, it, vi } from "vitest";
import { opened } from "../detect/fs-spy";
import { outsideDir, project, useScratch } from "../detect/helpers";
import { register, run, snapshot, svelteKit, target } from "./helpers";
import { signatures } from "./read";

/** Runs before a filesystem call: a test uses it to change files or to fail. */
const hook = vi.hoisted(() => ({
  run: undefined as ((op: string, ...paths: string[]) => void) | undefined,
  handle: undefined as ((handle: FileHandle) => void) | undefined,
}));

vi.mock("node:fs/promises", async (importOriginal) => {
  const { wrapFs } = await import("../detect/fs-spy");
  const spied = wrapFs(
    await importOriginal<typeof import("node:fs/promises")>(),
  );
  const hooked = <F>(op: string, call: F) =>
    ((...args: unknown[]) => {
      try {
        hook.run?.(op, ...args.map(String));
      } catch (error) {
        return Promise.reject(error);
      }
      return (call as (...args: unknown[]) => unknown)(...args);
    }) as F;
  const open = hooked("open", spied.open);
  return {
    ...spied,
    open: async (...args: Parameters<typeof open>) => {
      const handle = await open(...args);
      hook.handle?.(handle);
      return handle;
    },
    link: hooked("link", spied.link),
    rename: hooked("rename", spied.rename),
  };
});

afterEach(() => {
  hook.run = hook.handle = undefined;
});

const failing = (code: string) => Object.assign(new Error(code), { code });

useScratch();

describe("designit components: writing", () => {
  it("gives the same bytes on every run and leaves the source tree alone", async () => {
    const root = await project(svelteKit);
    const before = await snapshot(root);
    const first = await register(root);
    const second = await register(root);
    expect(second.text).toBe(first.text);
    expect(first.text).not.toContain(root);
    expect(await readdir(join(root, "design"))).toEqual(["components.json"]);
    const after = (await snapshot(root)).filter(
      (line) => !line.startsWith("design/"),
    );
    expect(after).toEqual(before);
  });

  it("replaces its previous output when the code changes", async () => {
    const root = await project(svelteKit);
    await register(root);
    await writeFile(join(root, "src/routes/+page.svelte"), "<select></select>");
    expect(signatures((await register(root)).registry)).toEqual([
      "select select",
    ]);
  });

  it("leaves design/system.md byte and mtime identical", async () => {
    const root = await project({
      ...svelteKit,
      "design/system.md": "# System\n",
    });
    const system = join(root, "design/system.md");
    const past = new Date("2020-01-01T00:00:00Z");
    await utimes(system, past, past);
    const { registry } = await register(root);
    expect(opened.paths).not.toContain(system);
    expect(await readFile(system, "utf8")).toBe("# System\n");
    expect((await lstat(system)).mtimeMs).toBe(past.getTime());
    expect(registry.notes).toEqual([]);
  });

  it("never opens private files", async () => {
    const root = await project({
      ...svelteKit,
      ".env": "SECRET=1",
      "src/routes/secret.svelte": "<select></select>",
    });
    await register(root);
    const read = opened.paths.filter((path) => path.startsWith(root + sep));
    expect(read.filter((path) => /\.env|secret/.test(path))).toEqual([]);
  });

  const refused = async (root: string, watched: string, message: RegExp) => {
    const before = await snapshot(watched);
    const result = await run(["--root", root]);
    expect(result.code).toBe(1);
    expect(result.stdout).toBe("");
    expect(JSON.parse(result.stderr).error).toMatch(message);
    expect(await snapshot(watched)).toEqual(before);
  };

  it.each(["outside", "inside"])(
    "refuses a design/ that is a symlink to a folder %s the root",
    async (where) => {
      const root = await project(svelteKit);
      const elsewhere =
        where === "outside" ? await outsideDir() : join(root, "elsewhere");
      await mkdir(elsewhere, { recursive: true });
      await symlink(elsewhere, join(root, "design"));
      await refused(root, root, /design.*symlink/);
      expect(await readdir(elsewhere)).toEqual([]);
    },
  );

  it("refuses a symlinked components.json and leaves its target alone", async () => {
    const root = await project({ ...svelteKit, "design/x.md": "x" });
    const outside = await outsideDir();
    const other = join(outside, "other.json");
    await writeFile(other, '{"schema":"designit.components"}');
    await symlink(other, target(root));
    await refused(root, root, /symlink/);
    expect(await readFile(other, "utf8")).toBe(
      '{"schema":"designit.components"}',
    );
  });

  it.each([
    ["has another content", '{"components":[]}'],
    ["is not JSON", "# mine"],
  ])("refuses a components.json that %s", async (_, text) => {
    const root = await project({
      ...svelteKit,
      "design/components.json": text,
    });
    await refused(root, root, /not written by designit components/);
  });

  it("refuses a design that is a file and a target that is a folder", async () => {
    const file = await project({ ...svelteKit, design: "file" });
    await refused(file, file, /design.*not a folder/);
    const root = await project({
      ...svelteKit,
      "design/components.json/a": "a",
    });
    await refused(root, root, /regular file/);
  });

  it.each<[string, (text: string) => string]>([
    ["only the marker", () => '{"schema":"designit.components"}'],
    ["another version", (text) => text.replace('"1.0"', '"2.0"')],
    ["a hand edit", (text) => text.replace("WorkspaceTabs", "Mine")],
  ])("refuses to replace a registry with %s", async (_, edit) => {
    const root = await project(svelteKit);
    const { text } = await register(root);
    await writeFile(target(root), edit(text));
    await refused(root, root, /edited/);
  });

  it.each(["before", "after"])(
    "never follows a design/ swapped for a symlink %s it is entered",
    async (when) => {
      const root = await project({ ...svelteKit, "design/x.md": "x" });
      const outside = await outsideDir();
      const design = join(root, "design");
      const swap = () => {
        opened.before = undefined;
        renameSync(design, `${design}-real`);
        symlinkSync(outside, design);
      };
      const enter = process.chdir.bind(process);
      if (when === "before")
        vi.spyOn(process, "chdir").mockImplementationOnce((to) => {
          swap();
          enter(to);
        });
      else
        opened.before = async (path) => {
          if (path.endsWith(".tmp")) swap();
        };
      const result = await run(["--root", root]);
      vi.restoreAllMocks();
      expect([result.code, result.stdout]).toEqual([1, ""]);
      if (when === "after") expect(result.stderr).toContain(`${design}-real`);
      expect(await readdir(outside)).toEqual([]);
      expect(await readdir(`${design}-real`)).toEqual(
        when === "before" ? ["x.md"] : ["components.json", "x.md"],
      );
    },
  );
});

describe("designit components: never overwriting what it did not write", () => {
  const NAME = "components.json";
  const touches = (op: string, ...paths: string[]) =>
    (op === "link" || op === "rename") && paths.includes(NAME);
  /** Acts once, right before the first call that matches. */
  const once = (match: typeof touches, act: () => void) => {
    hook.run = (op, ...paths) => {
      if (!match(op, ...paths)) return;
      hook.run = undefined;
      act();
    };
  };
  const inDesign = (root: string) => readdir(join(root, "design"));
  const fails = async (root: string, message: RegExp) => {
    const result = await run(["--root", root]);
    expect(result.code).toBe(1);
    expect(result.stdout).toBe("");
    const { error } = JSON.parse(result.stderr) as { error: string };
    expect(error).toMatch(message);
    return error;
  };

  it("keeps a file created after the last check", async () => {
    const root = await project({ ...svelteKit, "design/x.md": "x" });
    once(touches, () => writeFileSync(target(root), "mine"));
    await fails(root, /appeared/);
    expect(await readFile(target(root), "utf8")).toBe("mine");
    expect(await inDesign(root)).toEqual([NAME, "x.md"]);
  });

  it("keeps a file put in place of the previous output", async () => {
    const root = await project(svelteKit);
    await register(root);
    once(touches, () => writeFileSync(target(root), "mine"));
    await fails(root, /not written by designit components/);
    expect(await readFile(target(root), "utf8")).toBe("mine");
    expect(await inDesign(root)).toEqual([NAME]);
  });

  it("puts a swapped-in symlink back as a symlink", async () => {
    const root = await project(svelteKit);
    await register(root);
    const other = join(await outsideDir(), "other.json");
    await writeFile(other, "theirs");
    once(touches, () => {
      unlinkSync(target(root));
      symlinkSync(other, target(root));
    });
    await fails(root, /symlink/);
    expect(await readlink(target(root))).toBe(other);
    expect(await readFile(other, "utf8")).toBe("theirs");
    expect(await inDesign(root)).toEqual([NAME]);
  });

  it("keeps the previous output, and names it, when a new entry took its place", async () => {
    const root = await project(svelteKit);
    const { text } = await register(root);
    once(
      (op, _, to) => op === "link" && to === NAME,
      () => writeFileSync(target(root), "new"),
    );
    const error = await fails(root, /kept as/);
    expect(await readFile(target(root), "utf8")).toBe("new");
    const [kept, ...rest] = await inDesign(root);
    expect(rest).toEqual([NAME]);
    expect(kept).toMatch(/^\.components-.*\.previous$/);
    expect(error).toContain(join(root, "design", kept!));
    expect(await readFile(join(root, "design", kept!), "utf8")).toBe(text);
  });

  it.each(["ENOTSUP", "EPERM"])(
    "says so and changes nothing on a filesystem without hard links (%s)",
    async (code) => {
      const fresh = await project(svelteKit);
      const root = await project(svelteKit);
      await register(root);
      const before = await snapshot(root);
      hook.run = (op) => {
        if (op === "link") throw failing(code);
      };
      for (const at of [fresh, root]) await fails(at, /hard links/);
      expect(await inDesign(fresh)).toEqual([]);
      expect(await snapshot(root)).toEqual(before);
    },
  );

  it.each([0o600, 0o664])(
    "keeps the mode %s of the file it replaces",
    async (mode) => {
      const root = await project(svelteKit);
      await register(root);
      await chmod(target(root), mode);
      await writeFile(join(root, "src/routes/+page.svelte"), "<select />");
      await register(root);
      expect((await lstat(target(root))).mode & 0o777).toBe(mode);
    },
  );

  it("creates a new file with the default mode", async () => {
    const root = await project(svelteKit);
    await register(root);
    const plain = join(root, "plain");
    await writeFile(plain, "");
    expect((await lstat(target(root))).mode).toBe((await lstat(plain)).mode);
  });

  it("reports a read error on the existing file with its code", async () => {
    const root = await project(svelteKit);
    const { text } = await register(root);
    hook.run = (op, path) => {
      if (op === "open" && path!.endsWith(NAME)) throw failing("EIO");
    };
    const error = await fails(
      root,
      /Could not read .*components\.json \(EIO\)/,
    );
    expect(error).not.toContain("not written by");
    hook.run = undefined;
    expect(await readFile(target(root), "utf8")).toBe(text);
  });

  it.each<[string, (path: string) => void, RegExp]>([
    ["a symlink", (path) => symlinkSync(`${path}.real`, path), /symlink/],
    ["a pipe", (path) => void execFileSync("mkfifo", [path]), /regular file/],
  ])("never reads %s swapped in before the open", async (_, make, why) => {
    const root = await project(svelteKit);
    await register(root);
    once(
      (op, path) => /open|readFile/.test(op) && path === target(root),
      () => {
        renameSync(target(root), `${target(root)}.real`);
        make(target(root));
      },
    );
    await expect(checkTarget(root)).rejects.toThrow(why);
  });

  it.skipIf(process.getgroups!().length < 2)(
    "keeps the group of the file it replaces",
    async () => {
      const root = await project(svelteKit);
      await register(root);
      const { gid } = await lstat(target(root));
      const other = process.getgroups!().find((group) => group !== gid)!;
      await chown(target(root), -1, other);
      await register(root);
      expect((await lstat(target(root))).gid).toBe(other);
    },
  );

  it("drops the group bits when the group cannot be kept", async () => {
    const root = await project(svelteKit);
    await register(root);
    await chmod(target(root), 0o664);
    const before: number[] = [];
    hook.handle = (handle) => {
      handle.chown = async () => {
        before.push((await handle.stat()).mode & 0o777);
        throw failing("EPERM");
      };
    };
    await register(root);
    expect(before[0]).toBe(0o600);
    expect((await lstat(target(root))).mode & 0o777).toBe(0o604);
  });

  it("keeps an edit made to the previous output while it was replaced", async () => {
    const root = await project(svelteKit);
    await register(root);
    const editor = openSync(target(root), "r+");
    once(
      (op, _, to) => op === "link" && to === NAME,
      () => writeSync(editor, "mine", 0),
    );
    const error = await fails(root, /changed while.*kept as/);
    const [kept, ...rest] = await inDesign(root);
    expect(rest).toEqual([NAME]);
    expect(error).toContain(join(root, "design", kept!));
    expect(await readFile(join(root, "design", kept!), "utf8")).toMatch(
      /^mine/,
    );
  });
});
