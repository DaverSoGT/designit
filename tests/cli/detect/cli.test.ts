import { mkdir } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { HELP, runCli } from "../../../src/cli/designit";
import { DETECT_USAGE } from "../../../src/cli/detect";
import { ProjectProfileSchema } from "../../../src/core/project-profile";
import { detect, io, pkg, project, scratchDir, useScratch } from "./helpers";

useScratch();

describe("designit detect: command line", () => {
  it("defaults to the working directory and resolves a relative --root against it", async () => {
    const root = await project({ "package.json": pkg({ react: "^19" }) });
    for (const [args, cwd] of [
      [["detect"], root],
      [["detect", "--root", basename(root)], dirname(root)],
      [["detect", "--root", "."], root],
    ] as const) {
      const { io: streams, out } = io();
      const result = await runCli([...args], streams, { cwd });
      expect(out.stderr).toBe("");
      expect(result.code).toBe(0);
      const profile = ProjectProfileSchema.parse(JSON.parse(out.stdout));
      expect(profile.root).toBe(root);
    }
  });

  it.each([
    ["an unknown option", ["detect", "--bogus"]],
    ["a stray argument", ["detect", "here"]],
    ["--root without a directory", ["detect", "--root"]],
    ["--root taking an option as its value", ["detect", "--root", "--root"]],
    ["--root with an empty value", ["detect", "--root", ""]],
    ["--root twice", ["detect", "--root", "a", "--root", "b"]],
  ])("exits 2 with a usage error for %s", async (_name, args) => {
    const { io: streams, out } = io();
    const result = await runCli(args, streams, { cwd: scratchDir() });
    expect(result.code).toBe(2);
    expect(out.stdout).toBe("");
    expect(JSON.parse(out.stderr)).toEqual({ error: `Usage: ${DETECT_USAGE}` });
  });

  it("exits 2 with an error for a missing root or a root that is a file", async () => {
    const root = await project({ "file.txt": "x" });
    for (const target of [join(root, "missing"), join(root, "file.txt")]) {
      const { io: streams, out } = io();
      const result = await runCli(["detect", "--root", target], streams);
      expect(result.code).toBe(2);
      expect(out.stdout).toBe("");
      const error = JSON.parse(out.stderr) as { error: string };
      expect(Object.keys(error)).toEqual(["error"]);
      expect(error.error).toContain(target);
    }
  });

  it("is listed in the help and the usage text", async () => {
    expect(DETECT_USAGE).toBe("designit detect [--root <dir>]");
    expect(HELP).toContain("designit detect [--root <dir>]");
    expect(HELP).toMatch(/never\s+reads/);
    const { io: streams, out } = io();
    await runCli(["frobnicate"], streams);
    expect(out.stderr).toContain("designit detect [--root <dir>]");
  });

  it("prints the whole profile as one line even for an empty directory", async () => {
    const root = await project();
    const { io: streams, out } = io();
    const result = await runCli(["detect", "--root", root], streams);
    expect(result.code).toBe(0);
    expect(out.stderr).toBe("");
    expect(out.stdout.trim().split("\n")).toHaveLength(1);
    const profile = ProjectProfileSchema.parse(JSON.parse(out.stdout));
    expect(profile.root).toBe(root);
    expect(profile.schemaVersion).toBe("1.0");
  });

  it("profiles a project whose absolute root is longer than 500 characters", async () => {
    const base = await project({ "package.json": pkg({ react: "^19" }) });
    const deep = join(base, ...Array(6).fill("d".repeat(100)));
    await mkdir(deep, { recursive: true });
    expect((await detect(deep)).root.length).toBeGreaterThan(500);
  });
});
