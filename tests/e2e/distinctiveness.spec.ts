import { expect, test } from "@playwright/test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CheckOutput } from "../../scripts/check-distinct";

/**
 * Runs the real CLI (scripts/check-distinct.ts) on small fixtures in Chromium:
 * a near-duplicate pair must fail, distinct documents must pass, a paper-like
 * text-only page must be flagged, and nothing may be needed from the network.
 */
test.use({ screenshot: "off", trace: "off", video: "off" });

const bundle = JSON.parse(
  await readFile("design/generated/shared-workshop/bundle.json", "utf8"),
);
const png = await readFile("tests/fixtures/free-assets/pixel.png");
const fixture = (name: string) =>
  readFile(`tests/fixtures/distinct-bundle/${name}.html`, "utf8");
const manifest = [
  {
    id: "hero",
    mediaType: "image/png",
    provenance: "provided",
    alt: "A single bright pixel standing in for a photo",
    bytes: png.byteLength,
  },
];

async function run(names: string[], args: string[] = ["--json"]) {
  const candidate = structuredClone(bundle);
  const ids: string[] = [];
  const assets = await mkdtemp(join(tmpdir(), "check-distinct-"));
  try {
    for (const [index, name] of names.entries()) {
      const proposal = candidate.proposals[index];
      ids.push(proposal.id);
      const uses = name === "garden";
      proposal.free = {
        document: await fixture(name),
        assets: uses ? manifest : [],
      };
      if (uses) {
        await mkdir(join(assets, proposal.id), { recursive: true });
        await writeFile(join(assets, proposal.id, "hero"), png);
      }
    }
    const child = spawn(
      "./node_modules/.bin/tsx",
      ["scripts/check-distinct.ts", "--assets", assets, ...args],
      { stdio: "pipe" },
    );
    let [stdout, stderr] = ["", ""];
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.stdin.end(JSON.stringify(candidate));
    const [code] = (await once(child, "close")) as [number | null];
    return { code, stdout, stderr, ids };
  } finally {
    await rm(assets, { recursive: true, force: true });
  }
}
const parse = (stdout: string) => JSON.parse(stdout) as CheckOutput;

test("a near-duplicate pair fails and the distinct ones pass", async () => {
  const { code, stdout, ids } = await run([
    "poster-a",
    "poster-b",
    "garden",
    "grid",
  ]);
  const report = parse(stdout);
  expect(code).toBe(1);
  expect(report.ok).toBe(false);
  expect(report.pairs).toHaveLength(6);
  expect(
    report.pairs.filter((pair) => pair.failed).map((pair) => [pair.a, pair.b]),
  ).toEqual([[ids[0], ids[1]]]);
  const duplicate = report.pairs.find((pair) => pair.failed)!;
  expect(duplicate.similar).toEqual(["palette", "typography", "composition"]);
  for (const pair of report.pairs.filter((pair) => !pair.failed))
    expect(pair.similar.length).toBeLessThanOrEqual(1);
  expect(report.proposals.every((proposal) => !proposal.generic)).toBe(true);
  expect(report.skipped).toHaveLength(5);
  // The asset was inlined (the garden's local image is its one visual) and the
  // external image was blocked and reported, not fetched or counted.
  expect(report.proposals[2]!.visuals).toBe(1);
  expect(report.attempts[ids[2]!]?.join(" ")).toContain("example.invalid");
});

test("distinct documents pass with exit 0 and a readable report", async () => {
  const { code, stdout, ids } = await run(["poster-a", "garden", "grid"], []);
  expect(code).toBe(0);
  expect(stdout).toContain("Distinctiveness: PASS (3 proposals, 3 pairs");
  expect(stdout).toContain(ids[0]);
  expect(stdout).toContain("Not compared (no free document)");
  expect(stdout).toContain("Blocked requests");
});

test("a paper-like text-only page is flagged as generic", async () => {
  const { code, stdout, ids } = await run(["poster-a", "garden", "paper"]);
  const report = parse(stdout);
  expect(code).toBe(1);
  expect(report.pairs.every((pair) => !pair.failed)).toBe(true);
  expect(report.proposals.map((proposal) => proposal.generic)).toEqual([
    false,
    false,
    true,
  ]);
  expect(report.proposals[2]).toMatchObject({ id: ids[2] });
  expect(report.proposals[2]!.reason).toMatch(/paper-like background/);
});

test("fewer than two free proposals is a usage error (exit 2)", async () => {
  const { code, stderr } = await run(["garden"]);
  expect(code).toBe(2);
  expect(JSON.parse(stderr).error).toMatch(/at least two free proposals/);
});

test("--proposal reports one proposal against the others; an unknown id is a usage error", async () => {
  const names = ["poster-a", "poster-b", "grid"];
  const all = await run(names, ["--json", "--proposal", "grid-is-not-an-id"]);
  expect(all.code).toBe(2);
  expect(JSON.parse(all.stderr).error).toMatch(
    /^Unknown proposal "grid-is-not-an-id"/,
  );
  const probe = await run(names);
  const [, , grid] = probe.ids;
  const only = await run(names, ["--json", "--proposal", grid!]);
  // poster-a and poster-b are near-duplicates, but only grid is judged.
  expect(only.code).toBe(0);
  const report = parse(only.stdout);
  expect(report.focus).toBe(grid);
  expect(report.proposals.map((p) => p.id)).toEqual([grid]);
  expect(report.pairs).toHaveLength(2);
});
