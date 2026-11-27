import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  readFile,
  mkdtemp,
  mkdir,
  writeFile,
  readdir,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";
import { get as httpGet, request as httpRequest } from "node:http";
import { startVisualSession } from "../../server/agent-visual-session";

const bundleText = await readFile(
  "design/generated/shared-workshop/bundle.json",
  "utf8",
);

const projectRoot = process.cwd();
let scratch: string;
let tempRoot: string;
beforeAll(async () => {
  scratch = await mkdtemp(join(tmpdir(), "agent-visual-test-"));
  tempRoot = join(scratch, "tmp");
  await mkdir(tempRoot);
  await mkdir(join(scratch, "node_modules", "sample-dep"), { recursive: true });
  await writeFile(
    join(scratch, "package.json"),
    JSON.stringify({ type: "module", dependencies: { "sample-dep": "1.0.0" } }),
  );
  await writeFile(
    join(scratch, "node_modules", "sample-dep", "package.json"),
    JSON.stringify({ name: "sample-dep", version: "1.0.0", main: "index.js" }),
  );
  await writeFile(
    join(scratch, "node_modules", "sample-dep", "index.js"),
    "export default 42;",
  );
  await writeFile(
    join(scratch, "index.html"),
    '<script type="module" src="/entry.js"></script>',
  );
  await writeFile(
    join(scratch, "entry.js"),
    'import value from "sample-dep"; console.log(value);',
  );
  process.chdir(scratch);
});
afterAll(async () => {
  process.chdir(projectRoot);
  await rm(scratch, { recursive: true, force: true });
});

function cli(command: string, input: string, cwd = scratch) {
  const child = spawn(
    resolve(projectRoot, "node_modules/.bin/tsx"),
    [resolve(projectRoot, "scripts/agent-visual-session.ts"), command],
    { stdio: "pipe", cwd, env: { ...process.env, TMPDIR: tempRoot } },
  );
  child.stdin.end(input);
  let stdout = "",
    stderr = "";
  child.stdout.on("data", (data: Buffer) => {
    stdout += data.toString();
  });
  child.stderr.on("data", (data: Buffer) => {
    stderr += data.toString();
  });
  const exit = new Promise<{
    code: number | null;
    stdout: string;
    stderr: string;
  }>((resolve) =>
    child.on("close", (code) => resolve({ code, stdout, stderr })),
  );
  const line = new Promise<string>((resolve) =>
    child.stdout.on("data", () => {
      if (stdout.includes("\n")) resolve(stdout.split("\n")[0]!);
    }),
  );
  return { child, exit, line };
}

describe("agent visual session public protocol", () => {
  it("isolates concurrent optimizer caches without touching the ordinary cache", async () => {
    const ordinary = join(scratch, "node_modules/.vite/deps");
    await mkdir(ordinary, { recursive: true });
    const sentinel = join(ordinary, "_metadata.json");
    const original = '{"configHash":"ordinary-sentinel"}';
    await writeFile(sentinel, original);
    const first = cli("serve", bundleText);
    const second = cli("serve", bundleText);
    try {
      const [a, b] = await Promise.all([first.line, second.line]);
      const one = JSON.parse(a),
        two = JSON.parse(b);
      expect(one.agentEndpoint).not.toBe(two.agentEndpoint);
      const caches = (await readdir(tempRoot)).filter((name) =>
        name.startsWith("agent-visual-vite-"),
      );
      expect(caches).toHaveLength(2);
      for (const session of [one, two]) {
        const origin = new URL(session.previewUrl).origin;
        expect((await fetch(origin + "/entry.js")).status).toBe(200);
        expect(
          (
            await fetch(session.agentEndpoint + "/status", {
              headers: { Authorization: `Bearer ${session.agentToken}` },
            })
          ).status,
        ).toBe(200);
      }
      expect(await readFile(sentinel, "utf8")).toBe(original);
      first.child.kill("SIGTERM");
      expect([0, 143]).toContain((await first.exit).code);
      expect(
        (await readdir(tempRoot)).filter((name) =>
          name.startsWith("agent-visual-vite-"),
        ),
      ).toHaveLength(1);
      expect(
        (
          await fetch(two.agentEndpoint + "/status", {
            headers: { Authorization: `Bearer ${two.agentToken}` },
          })
        ).status,
      ).toBe(200);
    } finally {
      first.child.kill("SIGTERM");
      second.child.kill("SIGTERM");
      await Promise.all([first.exit, second.exit]);
    }
    expect(
      (await readdir(tempRoot)).filter((name) =>
        name.startsWith("agent-visual-vite-"),
      ),
    ).toHaveLength(0);
    expect(await readFile(sentinel, "utf8")).toBe(original);
  });
  it("removes its cache on explicit close", async () => {
    const previous = process.env.TMPDIR;
    process.env.TMPDIR = tempRoot;
    try {
      const session = await startVisualSession(bundleText);
      try {
        expect(
          (await readdir(tempRoot)).filter((name) =>
            name.startsWith("agent-visual-vite-"),
          ),
        ).toHaveLength(1);
      } finally {
        await session.close();
      }
      expect(
        (await readdir(tempRoot)).filter((name) =>
          name.startsWith("agent-visual-vite-"),
        ),
      ).toHaveLength(0);
    } finally {
      if (previous === undefined) delete process.env.TMPDIR;
      else process.env.TMPDIR = previous;
    }
  });
  it("cleans its temporary cache when server startup fails", async () => {
    const broken = join(scratch, "broken-project");
    await mkdir(broken);
    await writeFile(join(broken, "package.json"), "{invalid");
    const result = await cli("serve", bundleText, broken).exit;
    const leaked = (await readdir(tempRoot)).filter((name) =>
      name.startsWith("agent-visual-vite-"),
    );
    const contents = await Promise.all(
      leaked.map(async (name) => ({
        name,
        entries: await readdir(join(tempRoot, name), { recursive: true }),
      })),
    );
    expect(result.code).not.toBe(0);
    expect(result.stdout).toBe("");
    expect(
      leaked,
      `Exit: ${result.code}; stderr: ${result.stderr}; cache contents: ${JSON.stringify(contents)}`,
    ).toHaveLength(0);
  });
  it("prepares questions and a request through the CLI and rejects invalid startup", async () => {
    const context = JSON.parse(bundleText).brief.context;
    const questions = await cli(
      "request",
      JSON.stringify({ ...context, audience: [] }),
    ).exit;
    expect(questions.code).toBe(0);
    expect(
      JSON.parse(questions.stdout).issues.map(
        (issue: { field: string }) => issue.field,
      ),
    ).toContain("audience");
    const request = await cli("request", JSON.stringify(context)).exit;
    expect(JSON.parse(request.stdout).request.kind).toBe(
      "adaptive-conversation-request",
    );
    const invalid = await cli("serve", "{}").exit;
    expect(invalid.code).toBe(1);
    expect(invalid.stdout).toBe("");
    expect(JSON.parse(invalid.stderr).error).toBeTruthy();
  });
  it("launches the isolated CLI and exposes no agent token in the preview URL", async () => {
    const process = cli("serve", bundleText);
    try {
      const output = JSON.parse(await process.line);
      expect(output.previewUrl).toContain("/?agentVisual=1#");
      expect(output.previewUrl).not.toContain(output.agentToken);
      expect(
        await (
          await fetch(output.agentEndpoint + "/status", {
            headers: { Authorization: `Bearer ${output.agentToken}` },
          })
        ).json(),
      ).toEqual({ selectedId: null, version: 0 });
    } finally {
      process.child.kill("SIGTERM");
      await process.exit;
    }
  });
  it("separates capabilities, validates revisions, and prevents ABA", async () => {
    const session = await startVisualSession(bundleText);
    try {
      const { origin, browserToken, agentToken } = session;
      const browser = { Authorization: `Bearer ${browserToken}` };
      const agent = { Authorization: `Bearer ${agentToken}` };
      const get = (path: string, headers: Record<string, string>) =>
        fetch(origin + path, { headers });
      const post = (
        path: string,
        headers: Record<string, string>,
        body: unknown,
      ) =>
        fetch(origin + path, {
          method: "POST",
          headers: {
            ...headers,
            Origin: origin,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        });
      const badHost = await new Promise<number | undefined>(
        (resolve, reject) => {
          httpGet(
            origin + "/__agent_visual/snapshot",
            { headers: { ...browser, Host: "evil.test" } },
            (response) => {
              response.resume();
              resolve(response.statusCode);
            },
          ).on("error", reject);
        },
      );
      expect(badHost).toBe(403);
      expect((await get("/__agent_visual/snapshot", agent)).status).toBe(401);
      expect((await get("/__agent_visual/status", browser)).status).toBe(401);
      const snapshot = await (
        await get("/__agent_visual/snapshot", browser)
      ).json();
      const id = snapshot.bundle.proposals[0].id;
      expect(await (await get("/__agent_visual/status", agent)).json()).toEqual(
        { selectedId: null, version: 0 },
      );
      expect((await post("/__agent_visual/replace", browser, {})).status).toBe(
        401,
      );
      expect(
        (await post("/__agent_visual/choose", browser, { id, version: 0 }))
          .status,
      ).toBe(200);
      expect(
        (await post("/__agent_visual/choose", browser, { id, version: 1 }))
          .status,
      ).toBe(200);
      expect(
        (
          await post("/__agent_visual/replace", agent, {
            id,
            version: 1,
            bundle: snapshot.bundle,
          })
        ).status,
      ).toBe(409);
      const changed = structuredClone(snapshot.bundle);
      changed.proposals[0].name = "Revised direction";
      changed.proposals[1].name = "Must not be applied";
      expect(
        (
          await post("/__agent_visual/replace", agent, {
            id,
            version: 2,
            bundle: changed,
          })
        ).status,
      ).toBe(200);
      const after = await (
        await get("/__agent_visual/snapshot", browser)
      ).json();
      expect(after.version).toBe(3);
      expect(after.bundle.proposals[0].name).toBe("Revised direction");
      expect(after.bundle.proposals.slice(1)).toEqual(
        snapshot.bundle.proposals.slice(1),
      );
      expect(
        (
          await post("/__agent_visual/replace", agent, {
            id,
            version: 3,
            bundle: {},
          })
        ).status,
      ).toBe(400);
      expect(await (await get("/__agent_visual/status", agent)).json()).toEqual(
        { selectedId: id, version: 3 },
      );
      expect(
        (
          await post("/__agent_visual/choose", browser, {
            id: "missing",
            version: 3,
          })
        ).status,
      ).toBe(400);
      const oversized = await fetch(origin + "/__agent_visual/replace", {
        method: "POST",
        headers: { ...agent, "Content-Type": "application/json" },
        body: " ".repeat(1024 * 1024 + 5000),
      });
      expect(oversized.status).toBe(400);
      const streamed = await new Promise<number | undefined>(
        (resolve, reject) => {
          const req = httpRequest(
            origin + "/__agent_visual/replace",
            {
              method: "POST",
              headers: { ...agent, "Content-Type": "application/json" },
            },
            (res) => {
              res.resume();
              resolve(res.statusCode);
            },
          );
          req.on("error", reject);
          req.write(" ".repeat(600_000));
          req.end(" ".repeat(600_000));
        },
      );
      expect(streamed).toBe(400);
      expect(await (await get("/__agent_visual/status", agent)).json()).toEqual(
        { selectedId: id, version: 3 },
      );
      const noCors = await fetch(origin + "/__agent_visual/status", {
        headers: { ...agent, Origin: "http://evil.test" },
      });
      expect(noCors.headers.get("access-control-allow-origin")).toBeNull();
      expect(
        (
          await fetch(origin + "/__agent_visual/choose", {
            method: "POST",
            headers: {
              ...browser,
              Origin: "http://evil.test",
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ id, version: 3 }),
          })
        ).status,
      ).toBe(403);
      expect(
        (
          await post("/__agent_visual/choose", browser, {
            id: snapshot.bundle.proposals[1].id,
            version: 3,
          })
        ).status,
      ).toBe(200);
      expect(
        (await post("/__agent_visual/choose", browser, { id, version: 4 }))
          .status,
      ).toBe(200);
      expect(
        (
          await post("/__agent_visual/replace", agent, {
            id,
            version: 3,
            bundle: changed,
          })
        ).status,
      ).toBe(409);
      expect(await (await get("/__agent_visual/status", agent)).json()).toEqual(
        { selectedId: id, version: 5 },
      );
    } finally {
      await session.close();
    }
  });
});
