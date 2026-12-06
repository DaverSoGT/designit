import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { launchChromium } from "../../src/cli/chromium";
import * as distinct from "../../scripts/check-distinct";
import * as layout from "../../scripts/check-layout";

/** `run` of both scripts shares one contract: argv without node/script, injected streams, exit code returned. */
const checks = [
  {
    name: "check-distinct",
    mod: distinct,
    free: ["poster-a", "grid"],
    dir: "distinct-bundle",
  },
  { name: "check-layout", mod: layout, free: ["clean"], dir: "layout-bundle" },
] as const;

function io(input: string) {
  const out = { stdout: "", stderr: "" };
  return {
    out,
    io: {
      stdin: (async function* () {
        yield new TextEncoder().encode(input);
      })(),
      stdout: { write: (text: string) => void (out.stdout += text) },
      stderr: { write: (text: string) => void (out.stderr += text) },
    },
  };
}

async function bundle(dir: string, names: string[]) {
  const candidate = JSON.parse(
    await readFile("design/generated/shared-workshop/bundle.json", "utf8"),
  );
  for (const [index, name] of names.entries())
    candidate.proposals[index].free = {
      document: await readFile(`tests/fixtures/${dir}/${name}.html`, "utf8"),
      assets: [],
    };
  return JSON.stringify(candidate);
}

const missingBrowser = async () => {
  throw new Error(
    "browserType.launch: Executable doesn't exist at /x/chrome\n║ npx playwright install ║",
  );
};

describe.each(checks)("$name", ({ name, mod, free, dir }) => {
  describe("parseArguments", () => {
    it("defaults to text output without assets", () => {
      expect(mod.parseArguments([])).toEqual({
        assetsDir: undefined,
        json: false,
      });
    });

    it("accepts --json and --assets in either order", () => {
      const expected = { assetsDir: resolve("some/dir"), json: true };
      expect(mod.parseArguments(["--json", "--assets", "some/dir"])).toEqual(
        expected,
      );
      expect(mod.parseArguments(["--assets", "some/dir", "--json"])).toEqual(
        expected,
      );
    });

    it.each([
      [["--assets"]],
      [["--bogus"]],
      [["positional"]],
      [["--json", "--assets"]],
    ])("rejects %j with the usage text", (args) => {
      expect(() => mod.parseArguments(args)).toThrow(
        new RegExp(
          `^Usage: tsx scripts/${name}\\.ts \\[--assets <dir>\\] \\[--json\\] < bundle\\.json$`,
        ),
      );
    });
  });

  describe("run", () => {
    it("reports an argument error as JSON on stderr with exit 2 and reads no input", async () => {
      const { io: streams, out } = io("{}");
      await expect(mod.run(["--bogus"], streams)).resolves.toBe(2);
      expect(out.stdout).toBe("");
      expect(JSON.parse(out.stderr).error).toMatch(/^Usage: tsx scripts\//);
      expect(out.stderr.endsWith("\n")).toBe(true);
    });

    it("reports invalid input as JSON on stderr with exit 2", async () => {
      const { io: streams, out } = io("not json");
      await expect(mod.run([], streams)).resolves.toBe(2);
      expect(out.stdout).toBe("");
      expect(typeof JSON.parse(out.stderr).error).toBe("string");
    });

    it("reports a missing browser with the install command, exit 2, before any output", async () => {
      const { io: streams, out } = io(await bundle(dir, [...free]));
      await expect(
        mod.run(["--json"], streams, {
          launch: () =>
            launchChromium({ launcher: { launch: missingBrowser } }),
        }),
      ).resolves.toBe(2);
      expect(out.stdout).toBe("");
      expect(JSON.parse(out.stderr).error).toMatch(
        /Chromium is not installed.*npx playwright-core install chromium/s,
      );
    });

    it("lets a caller's launcher replace the default one", async () => {
      const { io: streams, out } = io(await bundle(dir, [...free]));
      const failure = async () => {
        throw new Error("launcher was used");
      };
      await expect(mod.run([], streams, { launch: failure })).resolves.toBe(2);
      expect(JSON.parse(out.stderr)).toEqual({ error: "launcher was used" });
    });
  });
});
