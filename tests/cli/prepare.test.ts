import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, sep } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildToolsPresent,
  localInstallEnv,
  npmInvocation,
  viteScript,
  // @ts-expect-error plain ESM script helper, no declaration file
} from "../../scripts/prepare-env.mjs";

describe("localInstallEnv", () => {
  it("forces local mode and drops the global prefix", () => {
    const env = localInstallEnv({
      PATH: "/bin",
      npm_config_global: "true",
      npm_config_prefix: "/usr/local",
      npm_config_location: "global",
      npm_config_cache: "/c",
    });
    expect(env.npm_config_global).toBe("false");
    expect(env.npm_config_location).toBe("project");
    expect("npm_config_prefix" in env).toBe(false);
    expect(env.PATH).toBe("/bin");
    expect(env.npm_config_cache).toBe("/c");
  });

  it("drops an inherited allow-scripts setting (npm refuses it in project installs)", () => {
    const env = localInstallEnv({
      npm_config_allow_scripts: "designit",
      "npm_config_allow-scripts": "designit",
      NPM_CONFIG_ALLOW_SCRIPTS: "designit",
      "NPM_CONFIG_ALLOW-SCRIPTS": "designit",
      PATH: "/bin",
    });
    expect(Object.keys(env).filter((k) => /allow/i.test(k))).toEqual([]);
    expect(env.PATH).toBe("/bin");
  });

  it("sets local mode when nothing was inherited", () => {
    const env = localInstallEnv({ HOME: "/h" });
    expect(env).toEqual({
      HOME: "/h",
      npm_config_global: "false",
      npm_config_location: "project",
    });
  });

  it("matches keys case-insensitively (Windows) and does not mutate the input", () => {
    const input = { NPM_CONFIG_GLOBAL: "true", NPM_CONFIG_PREFIX: "C:\\npm" };
    const env = localInstallEnv(input);
    expect(Object.keys(env).filter((k) => /prefix|global/i.test(k))).toEqual([
      "npm_config_global",
    ]);
    expect(env.npm_config_global).toBe("false");
    expect(input).toEqual({
      NPM_CONFIG_GLOBAL: "true",
      NPM_CONFIG_PREFIX: "C:\\npm",
    });
  });
});

describe("npmInvocation", () => {
  it("runs the npm that is running with this node when npm_execpath is a script", () => {
    expect(
      npmInvocation({ npm_execpath: "/n/npm-cli.js" }, "darwin", "/n/node"),
    ).toEqual({
      command: "/n/node",
      prefixArgs: ["/n/npm-cli.js"],
      shell: false,
    });
  });

  it("falls back to npm, through a shell only on Windows", () => {
    expect(npmInvocation({}, "linux", "/n/node")).toEqual({
      command: "npm",
      prefixArgs: [],
      shell: false,
    });
    expect(npmInvocation({}, "win32", "C:\\node.exe")).toEqual({
      command: "npm",
      prefixArgs: [],
      shell: true,
    });
    expect(
      npmInvocation({ npm_execpath: "/x/pnpm" }, "linux", "/n/node").command,
    ).toBe("npm");
  });
});

describe("buildToolsPresent", () => {
  const root = join(sep, "pkg");
  const modules = join(root, "node_modules");
  const files = new Set([join(modules, ".bin", "vite"), viteScript(root)]);
  const resolveIn = (id: string) => join(modules, id, "index.js");

  it("is true when the bin, vite and both packages resolve inside the package", () => {
    expect(
      buildToolsPresent(root, {
        exists: (p: string) => files.has(p),
        resolve: resolveIn,
      }),
    ).toBe(true);
  });

  it("is false when a tool is missing or only resolves outside the package", () => {
    const exists = (p: string) => files.has(p);
    expect(
      buildToolsPresent(root, { exists: () => false, resolve: resolveIn }),
    ).toBe(false);
    expect(
      buildToolsPresent(root, {
        exists,
        resolve: (id: string) => {
          if (id === "esbuild") throw new Error("not found");
          return resolveIn(id);
        },
      }),
    ).toBe(false);
    expect(
      buildToolsPresent(root, {
        exists,
        resolve: (id: string) => join(sep, "global", "lib", id, "index.js"),
      }),
    ).toBe(false);
  });
});

describe("buildToolsPresent on real directories", () => {
  const scratch: string[] = [];
  afterEach(() => {
    for (const dir of scratch.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  function temp(): string {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "designit-prepare-")));
    scratch.push(dir);
    return dir;
  }

  function put(file: string, content = "") {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }

  // Junctions need no symlink privilege on Windows; targets are absolute.
  const kind = process.platform === "win32" ? "junction" : "dir";
  const linkDir = (to: string, at: string) => symlinkSync(to, at, kind);

  /** A node_modules folder holding every build tool, the way npm lays it out. */
  function installTools(modules: string) {
    put(join(modules, ".bin", "vite"));
    put(join(modules, "vite", "bin", "vite.js"));
    for (const name of ["esbuild", "@vitejs/plugin-react"]) {
      put(join(modules, name, "package.json"), '{"main":"index.js"}');
      put(join(modules, name, "index.js"));
    }
  }

  it("finds the tools when the project is reached through a symlinked directory", () => {
    const base = temp();
    installTools(join(base, "real", "proj", "node_modules"));
    linkDir(join(base, "real"), join(base, "link"));
    expect(buildToolsPresent(join(base, "link", "proj"))).toBe(true);
    expect(buildToolsPresent(join(base, "real", "proj"))).toBe(true);
  });

  it("finds the tools when node_modules is a symlink to a real directory", () => {
    const base = temp();
    installTools(join(base, "store", "node_modules"));
    mkdirSync(join(base, "proj"));
    linkDir(
      join(base, "store", "node_modules"),
      join(base, "proj", "node_modules"),
    );
    expect(buildToolsPresent(join(base, "proj"))).toBe(true);
  });

  it("is false when the tools are genuinely missing", () => {
    const base = temp();
    mkdirSync(join(base, "proj", "node_modules"), { recursive: true });
    expect(buildToolsPresent(join(base, "proj"))).toBe(false);
    // A symlinked project and a symlinked node_modules without tools too.
    linkDir(join(base, "proj"), join(base, "link"));
    expect(buildToolsPresent(join(base, "link"))).toBe(false);
    mkdirSync(join(base, "empty"));
    mkdirSync(join(base, "proj2"));
    linkDir(join(base, "empty"), join(base, "proj2", "node_modules"));
    expect(buildToolsPresent(join(base, "proj2"))).toBe(false);
  });

  it("still refuses tools that only resolve from a parent directory", () => {
    const base = temp();
    installTools(join(base, "node_modules"));
    mkdirSync(join(base, "proj", "node_modules"), { recursive: true });
    expect(buildToolsPresent(join(base, "proj"))).toBe(false);
    linkDir(base, join(base, "link"));
    expect(buildToolsPresent(join(base, "link", "proj"))).toBe(false);
  });

  it("rejects parent-only packages even with a local Vite installation", () => {
    const base = temp();
    installTools(join(base, "node_modules"));
    const project = join(base, "project");
    const modules = join(project, "node_modules");
    put(join(modules, ".bin", "vite"));
    put(join(modules, "vite", "bin", "vite.js"));
    expect(buildToolsPresent(project)).toBe(false);
    const alias = join(base, "alias");
    linkDir(project, alias);
    expect(buildToolsPresent(alias)).toBe(false);
  });
});
