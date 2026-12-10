import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  readFile,
  mkdtemp,
  mkdir,
  writeFile,
  readdir,
  rm,
  rename,
  stat,
  symlink,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { spawn } from "node:child_process";
import { get as httpGet, request as httpRequest } from "node:http";
import {
  EMBEDDER_CSP,
  enforceEmbedderPolicy,
  startVisualSession,
} from "../../server/agent-visual-session";
import { REQUEST_LIMIT, readBounded } from "../../server/input";
import { MAX_BUNDLE_BYTES } from "../../src/studio/adaptive-import";
import { exportAdaptiveTokens } from "../../src/core/adaptive-tokens";
import {
  FREE_COMPOSED_MAX_BYTES,
  FREE_DOCUMENT_CSP,
} from "../../server/free-document";
import { freeArtifact } from "../fixtures/adaptive-cases";
import {
  multiViews,
  surfaceBundle,
  surfaceFree,
} from "../fixtures/adaptive-surface";
import { buildStudio } from "../e2e/global-setup";

const bundleText = await readFile(
  "design/generated/shared-workshop/bundle.json",
  "utf8",
);

const projectRoot = process.cwd();
let scratch: string;
let tempRoot: string;
beforeAll(async () => {
  // The session serves only the prebuilt studio: build it fresh, never reuse a stale dist/.
  await buildStudio();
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
}, 120_000);
afterAll(async () => {
  process.chdir(projectRoot);
  // Setup may have failed before the scratch directory existed.
  if (scratch) await rm(scratch, { recursive: true, force: true });
});

/** Entries of the temp directory made by the session (tsx keeps its own `tsx-<uid>` there). */
const ours = async () =>
  (await readdir(tempRoot)).filter((name) => !name.startsWith("tsx-"));

function cli(command: string, input: string | Uint8Array, cwd = scratch) {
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
  it("runs concurrent sessions without temp files or touching the launch directory", async () => {
    const ordinary = join(scratch, "node_modules/.vite/deps");
    await mkdir(ordinary, { recursive: true });
    const sentinel = join(ordinary, "_metadata.json");
    const original = '{"configHash":"ordinary-sentinel"}';
    await writeFile(sentinel, original);
    const before = (await ours()).sort();
    const launchBefore = (await readdir(scratch)).sort();
    const first = cli("serve", bundleText);
    const second = cli("serve", bundleText);
    try {
      const [a, b] = await Promise.all([first.line, second.line]);
      const one = JSON.parse(a),
        two = JSON.parse(b);
      expect(one.agentEndpoint).not.toBe(two.agentEndpoint);
      // No Vite, no per-session cache: nothing is created in the temp directory.
      expect((await ours()).sort()).toEqual(before);
      for (const session of [one, two]) {
        const origin = new URL(session.previewUrl).origin;
        // The session serves the packaged build, not the launch directory's
        // files or the app's sources.
        const page = await fetch(origin + "/");
        expect(page.status).toBe(200);
        expect(await page.text()).toContain("/assets/");
        expect((await fetch(origin + "/src/studio/main.tsx")).status).toBe(403);
        expect((await fetch(origin + "/entry.js")).status).toBe(403);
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
    expect((await ours()).sort()).toEqual(before);
    expect((await readdir(scratch)).sort()).toEqual(launchBefore);
    expect(await readFile(sentinel, "utf8")).toBe(original);
  });
  it("creates nothing in the temp directory and stops listening on explicit close", async () => {
    const previous = process.env.TMPDIR;
    process.env.TMPDIR = tempRoot;
    try {
      const before = await ours();
      const session = await startVisualSession(bundleText);
      expect(await ours()).toEqual(before);
      expect((await fetch(session.origin + "/")).status).toBe(200);
      await session.close();
      expect(await ours()).toEqual(before);
      await expect(fetch(session.origin + "/")).rejects.toThrow();
    } finally {
      if (previous === undefined) delete process.env.TMPDIR;
      else process.env.TMPDIR = previous;
    }
  });
  it("refuses to start without a studio build, with a clear message and no startup line", async () => {
    const missing = join(scratch, "no-build-here");
    await expect(
      startVisualSession(bundleText, { studioDir: missing }),
    ).rejects.toThrow(/npm run build/);
    // A directory that exists but holds no index.html is not a build either.
    const empty = join(scratch, "empty-build");
    await mkdir(empty);
    await expect(
      startVisualSession(bundleText, { studioDir: empty }),
    ).rejects.toThrow(/npm run build/);
    const file = join(scratch, "build-is-a-file");
    await writeFile(file, "x");
    await expect(
      startVisualSession(bundleText, { studioDir: file }),
    ).rejects.toThrow(/npm run build/);
  });
  it("refuses to start when the build is incomplete, naming the missing file", async () => {
    const page = (head: string) =>
      `<!doctype html><html><head>${head}</head><body></body></html>`;
    const cases: Array<[string, string, string]> = [
      [
        "script",
        '<script type="module" src="/assets/gone-1.js"></script>',
        "/assets/gone-1.js",
      ],
      [
        "style",
        '<link rel="stylesheet" href="/assets/gone-1.css">',
        "/assets/gone-1.css",
      ],
      [
        "preload",
        '<link rel="modulepreload" href="/assets/gone-2.js?x=1">',
        "/assets/gone-2.js",
      ],
    ];
    for (const [name, head, missing] of cases)
      for (const withAssets of [false, true]) {
        const dir = join(scratch, `incomplete-${name}-${withAssets}`);
        await mkdir(dir);
        if (withAssets) await mkdir(join(dir, "assets"));
        await writeFile(join(dir, "index.html"), page(head));
        await expect(
          startVisualSession(bundleText, { studioDir: dir }),
          `${name} ${withAssets}`,
        ).rejects.toThrow(
          new RegExp(`incomplete: ${missing} is missing.*npm run build`),
        );
      }
    // Without an assets/ directory the build is fine when index.html needs none;
    // external references are not the build's business.
    const bare = join(scratch, "bare-build");
    await mkdir(bare);
    await writeFile(
      join(bare, "index.html"),
      page('<script src="https://cdn.example/x.js"></script>'),
    );
    await (await startVisualSession(bundleText, { studioDir: bare })).close();
    // A complete build still starts.
    const full = join(scratch, "complete-build");
    await fakeBuild(full);
    await (await startVisualSession(bundleText, { studioDir: full })).close();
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
        body: " ".repeat(REQUEST_LIMIT + 1),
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
          req.write(" ".repeat(REQUEST_LIMIT / 2 + 1));
          req.end(" ".repeat(REQUEST_LIMIT / 2 + 1));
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

describe("agent visual session free-mode documents", () => {
  const fixture = (name: string) =>
    readFile(resolve(projectRoot, "tests/fixtures/free-assets", name));
  const parsed = JSON.parse(bundleText);
  const freeId: string = parsed.proposals[0].id;
  const otherId: string = parsed.proposals[1].id;
  const withFree = (free: unknown) => {
    const data = structuredClone(parsed);
    data.proposals[0].free = free;
    return data;
  };
  const dirs: string[] = [];
  const sessions: { close: () => Promise<void> }[] = [];
  afterAll(async () => {
    await Promise.all(sessions.map((session) => session.close()));
    await Promise.all(
      dirs.map((dir) => rm(dir, { recursive: true, force: true })),
    );
  });
  async function assetsDir(files: Record<string, Buffer | string> = {}) {
    const dir = await mkdtemp(join(tmpdir(), "free-assets-"));
    dirs.push(dir);
    await mkdir(join(dir, freeId));
    for (const [name, bytes] of Object.entries(files))
      await writeFile(join(dir, freeId, name), bytes);
    return dir;
  }
  const goodFiles = async () => ({
    grain: await fixture("grain.svg"),
    "hero-photo": await fixture("pixel.png"),
  });
  async function open(free: unknown, dir?: string) {
    const session = await startVisualSession(
      JSON.stringify(withFree(free)),
      dir === undefined ? {} : { assetsDir: dir },
    );
    sessions.push(session);
    const browser = { Authorization: `Bearer ${session.browserToken}` };
    const agent = { Authorization: `Bearer ${session.agentToken}` };
    const document = (id: string = freeId) =>
      fetch(
        `${session.origin}/__agent_visual/document?id=${encodeURIComponent(id)}`,
        { headers: browser },
      );
    return { session, browser, agent, document };
  }

  it("starts on nine documents at the 128 KiB cap and takes a replacement as large", async () => {
    const full = () =>
      surfaceBundle({
        surface: "spa",
        free: () => surfaceFree("spa", multiViews, 128 * 1024, '"'),
      });
    const session = await startVisualSession(JSON.stringify(full()));
    sessions.push(session);
    const post = (path: string, token: string, body: unknown) =>
      fetch(session.origin + path, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          Origin: session.origin,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
    const bundle = full();
    const id = bundle.proposals[0].id;
    const chosen = await post("/__agent_visual/choose", session.browserToken, {
      id,
      version: 0,
    });
    expect(chosen.status).toBe(200);
    const { version } = await chosen.json();
    const replaced = await post("/__agent_visual/replace", session.agentToken, {
      id,
      version,
      bundle,
    });
    expect(replaced.status).toBe(200);
    expect(await replaced.json()).toEqual({
      selectedId: id,
      version: version + 1,
    });
    const snapshot = await (
      await fetch(session.origin + "/__agent_visual/snapshot", {
        headers: { Authorization: `Bearer ${session.browserToken}` },
      })
    ).json();
    expect(snapshot.bundle.proposals).toHaveLength(9);
  });

  it("refuses a bundle one byte over the cap before it starts", async () => {
    await expect(
      startVisualSession(" ".repeat(MAX_BUNDLE_BYTES + 1)),
    ).rejects.toThrow(
      `Bundle exceeds the ${MAX_BUNDLE_BYTES / (1024 * 1024)} MiB UTF-8 size limit.`,
    );
  });

  it("serves the composed document with data URIs and the CSP meta first in head", async () => {
    const dir = await assetsDir(await goodFiles());
    const { document, session } = await open(freeArtifact(), dir);
    const response = await document();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
    const body = await response.json();
    expect(Object.keys(body).sort()).toEqual(["document", "id", "version"]);
    expect(body.id).toBe(freeId);
    expect(body.version).toBe(0);
    const svg = (await fixture("grain.svg")).toString("base64");
    const png = (await fixture("pixel.png")).toString("base64");
    expect(body.document).toContain(`url(data:image/svg+xml;base64,${svg})`);
    expect(body.document).toContain(`src="data:image/png;base64,${png}"`);
    expect(body.document).not.toContain("asset:");
    expect(body.document).toContain(
      `<head><meta http-equiv="Content-Security-Policy" content="${FREE_DOCUMENT_CSP}"><meta charset="utf-8">`,
    );
    expect(FREE_DOCUMENT_CSP).toBe(
      "default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; media-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-src 'none'; worker-src 'none'",
    );
    // The snapshot keeps the manifest and the placeholders, never the bytes.
    const snapshot = await (
      await fetch(session.origin + "/__agent_visual/snapshot", {
        headers: { Authorization: `Bearer ${session.browserToken}` },
      })
    ).json();
    expect(JSON.stringify(snapshot)).not.toContain(png);
    expect(snapshot.bundle.proposals[0].free.document).toContain(
      "asset:hero-photo",
    );
  });

  it("serves a free document without assets and needs no assets directory", async () => {
    const { document } = await open({
      document: "<!doctype html><html><body><p>Hi</p></body></html>",
      assets: [],
    });
    const body = await (await document()).json();
    expect(body.document).toBe(
      `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="${FREE_DOCUMENT_CSP}"></head><body><p>Hi</p></body></html>`,
    );
  });

  it("guards the route like snapshot and keeps existing routes unchanged", async () => {
    const dir = await assetsDir(await goodFiles());
    const { session, browser, agent, document } = await open(
      freeArtifact(),
      dir,
    );
    const url = `${session.origin}/__agent_visual/document?id=${freeId}`;
    expect((await fetch(url)).status).toBe(401);
    expect((await fetch(url, { headers: agent })).status).toBe(401);
    expect(
      (
        await fetch(url, {
          headers: { Authorization: `Bearer ${session.browserToken}x` },
        })
      ).status,
    ).toBe(401);
    expect(
      (await fetch(url, { method: "POST", headers: browser })).status,
    ).toBe(405);
    const badHost = await new Promise<number | undefined>((resolve, reject) => {
      httpGet(url, { headers: { ...browser, Host: "evil.test" } }, (res) => {
        res.resume();
        resolve(res.statusCode);
      }).on("error", reject);
    });
    expect(badHost).toBe(403);
    const missing = await fetch(session.origin + "/__agent_visual/document", {
      headers: browser,
    });
    expect(missing.status).toBe(400);
    expect(
      (
        await fetch(url + "&extra=1", {
          headers: browser,
        })
      ).status,
    ).toBe(400);
    for (const id of ["nope", "../x", "", `${freeId}?junk`, `${freeId}#x`])
      expect((await document(id)).status).toBe(404);
    // A second "?" is part of the id value, never silently dropped.
    expect(
      (
        await fetch(`${url}?junk`, {
          headers: browser,
        })
      ).status,
    ).toBe(404);
    const structured = await document(otherId);
    expect(structured.status).toBe(404);
    expect((await structured.json()).error).toMatch(/no free document/i);
    expect(
      (
        await fetch(session.origin + "/__agent_visual/documents", {
          headers: browser,
        })
      ).status,
    ).toBe(404);
    expect(
      await (
        await fetch(session.origin + "/__agent_visual/status", {
          headers: agent,
        })
      ).json(),
    ).toEqual({ selectedId: null, version: 0 });
  });

  describe("rejects bad assets with a clear error and no partial document", () => {
    const hero = (bytes: number) => ({
      ...freeArtifact(),
      assets: [
        freeArtifact().assets[0]!,
        { ...freeArtifact().assets[1]!, bytes },
      ],
    });
    const failure = async (
      files: Record<string, Buffer | string>,
      status: number,
      message: RegExp,
      free: unknown = freeArtifact(),
      prepare?: (dir: string) => Promise<void>,
    ) => {
      const dir = await assetsDir(files);
      await prepare?.(dir);
      const { document } = await open(free, dir);
      const response = await document();
      expect(response.status).toBe(status);
      const text = await response.text();
      const body = JSON.parse(text);
      expect(Object.keys(body)).toEqual(["error"]);
      expect(body.error).toMatch(message);
      expect(text).not.toContain("data:");
      expect(text).not.toContain(dir);
    };

    it("missing file", async () => {
      const files = await goodFiles();
      await failure(
        { grain: files.grain },
        422,
        /asset "hero-photo".*missing/i,
      );
    });
    it("proposal directory missing", async () => {
      const dir = await mkdtemp(join(tmpdir(), "free-assets-"));
      dirs.push(dir);
      const { document } = await open(freeArtifact(), dir);
      const response = await document();
      expect(response.status).toBe(422);
      expect((await response.json()).error).toMatch(/missing/i);
    });
    it("no assets directory configured", async () => {
      const { document } = await open(freeArtifact());
      const response = await document();
      expect(response.status).toBe(422);
      expect((await response.json()).error).toMatch(/--assets/);
    });
    it("magic bytes do not match the media type", async () => {
      const files = await goodFiles();
      await failure(
        { ...files, "hero-photo": await fixture("pixel.jpg") },
        422,
        /asset "hero-photo".*png/i,
      );
      await failure(
        { ...files, grain: await fixture("pixel.png") },
        422,
        /asset "grain".*svg/i,
      );
    });
    it("malformed SVG", async () => {
      const files = await goodFiles();
      for (const bad of [
        "<svg xmlns='http://www.w3.org/2000/svg'><g></svg>",
        "<div><svg></svg></div>",
        "<svg></svg><svg></svg>",
        "<svg>&nbsp;</svg>",
        "<!DOCTYPE svg><svg></svg>",
        "<svg>",
        "<svg>&#0;</svg>",
        "<svg>&#xFFFE;</svg>",
        '<svg a="&#x1;"/>',
        "<svg>\u0001</svg>",
      ])
        await failure({ ...files, grain: bad }, 422, /asset "grain".*svg/i);
    });
    it("empty or larger than declared", async () => {
      const files = await goodFiles();
      await failure({ ...files, grain: "" }, 422, /asset "grain".*empty/i);
      await failure(
        {
          ...files,
          "hero-photo": Buffer.concat([files["hero-photo"], Buffer.alloc(200)]),
        },
        422,
        /asset "hero-photo".*larger than/i,
        hero(files["hero-photo"].byteLength + 100),
      );
    });
    it("symlinked file or directory, never followed", async () => {
      const files = await goodFiles();
      const outside = await mkdtemp(join(tmpdir(), "free-outside-"));
      dirs.push(outside);
      await writeFile(join(outside, "secret"), files["hero-photo"]);
      await failure(
        { grain: files.grain },
        422,
        /asset "hero-photo".*symbolic link/i,
        freeArtifact(),
        (dir) =>
          symlink(join(outside, "secret"), join(dir, freeId, "hero-photo")),
      );
      await mkdir(join(outside, "as-dir"));
      await writeFile(join(outside, "as-dir", "grain"), files.grain);
      await writeFile(
        join(outside, "as-dir", "hero-photo"),
        files["hero-photo"],
      );
      const dir = await mkdtemp(join(tmpdir(), "free-assets-"));
      dirs.push(dir);
      await symlink(join(outside, "as-dir"), join(dir, freeId));
      const { document } = await open(freeArtifact(), dir);
      const response = await document();
      expect(response.status).toBe(422);
      expect(await response.text()).not.toContain("data:");
    });
    it("a directory where a file is expected", async () => {
      const files = await goodFiles();
      await failure(
        { grain: files.grain },
        422,
        /asset "hero-photo"/i,
        freeArtifact(),
        (dir) => mkdir(join(dir, freeId, "hero-photo")),
      );
    });
    it("composed document over the cap", async () => {
      const big = Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        Buffer.alloc(2 * 1024 * 1024 - 8, 1),
      ]);
      const refs = Array.from(
        { length: 9 },
        () => '<img src="asset:big" alt="Big">',
      ).join("");
      const free = {
        document: `<!doctype html><html><body>${refs}</body></html>`,
        assets: [
          {
            id: "big",
            mediaType: "image/png",
            provenance: "provided",
            alt: "Big",
            bytes: 2 * 1024 * 1024,
          },
        ],
      };
      expect(FREE_COMPOSED_MAX_BYTES).toBe(16 * 1024 * 1024);
      await failure({ big }, 413, /composed.*16 MiB/i, free);
      // A single use of the same asset is within the cap.
      const dir = await assetsDir({ big });
      const { document } = await open(
        {
          ...free,
          document: `<!doctype html><html><body>${refs.slice(0, 31)}</body></html>`,
        },
        dir,
      );
      expect((await document()).status).toBe(200);
    });
  });

  it("restricts nested frames on the session's HTML document only", async () => {
    const { session, browser, document } = await open({
      document: "<!doctype html><html><body></body></html>",
      assets: [],
    });
    const get = (path: string, init: RequestInit = {}) =>
      fetch(session.origin + path, init);
    expect(EMBEDDER_CSP).toBe("frame-src about:");
    // Every text/html response carries it, whatever the path, method or Accept.
    // Only the app page is served; deep-link fallbacks are refused (JSON, not HTML).
    for (const path of ["/", "/index.html", "/?agentVisual=1"])
      for (const method of ["GET", "HEAD"])
        for (const accept of [undefined, "*/*", "text/html"]) {
          const response = await get(path, {
            method,
            headers: accept ? { Accept: accept } : {},
          });
          const label = `${method} ${path} accept=${accept}`;
          expect(response.status, label).toBe(200);
          expect(response.headers.get("content-type"), label).toContain(
            "text/html",
          );
          expect(response.headers.get("content-security-policy"), label).toBe(
            "frame-src about:",
          );
        }
    const policy = async (path: string, accept?: string) =>
      (
        await get(path, accept ? { headers: { Accept: accept } } : {})
      ).headers.get("content-security-policy");
    // The HTML body is the studio's build: hashed assets, no dev server.
    const page = await (
      await fetch(session.origin + "/", { headers: { Accept: "text/html" } })
    ).text();
    expect(page).not.toContain("/@vite/client");
    expect(page).not.toContain("/src/studio/main.tsx");
    const scripts = [...page.matchAll(/src="(\/assets\/[^"]+\.js)"/g)];
    expect(scripts.length).toBeGreaterThan(0);
    for (const path of ["/deep/link", "/a/b.html?x=1", "/entry.js"]) {
      const refused = await get(path, { headers: { Accept: "text/html" } });
      expect(refused.status, path).toBe(403);
      expect(refused.headers.get("content-type"), path).toContain(
        "application/json",
      );
    }
    // Module scripts and the HMR client carry no policy of their own, even when
    // the request claims to accept HTML.
    for (const accept of ["*/*", "text/html"])
      expect(await policy(scripts[0]![1]!, accept)).toBeNull();
    const module = await fetch(session.origin + scripts[0]![1]!);
    expect(module.status).toBe(200);
    expect(module.headers.get("content-type")).toMatch(/^text\/javascript/);
    expect(await module.text()).toContain("agentVisual");
    // JSON replies keep their own, stricter policy.
    const snapshot = await fetch(session.origin + "/__agent_visual/snapshot", {
      headers: browser,
    });
    expect(snapshot.headers.get("content-security-policy")).toBe(
      "default-src 'none'",
    );
    const reply = await document();
    expect(reply.headers.get("content-security-policy")).toBe(
      "default-src 'none'",
    );
    // A foreign Host is still refused before anything is served.
    const refused = await new Promise<number | undefined>((resolve) => {
      const request = httpRequest(
        session.origin + "/",
        { headers: { Host: "evil.example", Accept: "text/html" } },
        (response) => {
          response.resume();
          resolve(response.statusCode);
        },
      );
      request.end();
    });
    expect(refused).toBe(403);
  });

  it("never answers a conditional request for the session page with a policy-less 304", async () => {
    const { session } = await open({
      document: "<!doctype html><html><body></body></html>",
      assets: [],
    });
    for (const path of ["/", "/index.html"]) {
      const first = await fetch(session.origin + path);
      expect(first.status, path).toBe(200);
      // The session sends no validator for the page, but a client may still
      // revalidate with one (its own, a stale one from another server, or `*`).
      expect(first.headers.get("etag"), path).toBeNull();
      expect(first.headers.get("last-modified"), path).toBeNull();
      const etag = 'W/"studio-page"';
      const revalidations: Array<Record<string, string>> = [
        { "If-None-Match": etag },
        { "If-None-Match": "*" },
        {
          "If-Modified-Since": new Date(Date.now() + 86_400_000).toUTCString(),
        },
        {
          "If-None-Match": etag,
          "If-Modified-Since": new Date().toUTCString(),
        },
      ];
      for (const headers of revalidations) {
        const label = `${path} ${JSON.stringify(headers)}`;
        const again = await fetch(session.origin + path, { headers });
        // Always a full page with the policy, never a bare 304.
        expect(again.status, label).toBe(200);
        expect(again.headers.get("content-security-policy"), label).toBe(
          "frame-src about:",
        );
        expect(again.headers.get("cache-control"), label).toBe("no-store");
        expect(await again.text(), label).toContain("/assets/");
      }
    }
    // Built assets are never answered with a bare 304 either: nothing in the
    // session revalidates, so a cached copy cannot outlive the session.
    const page = await (await fetch(session.origin + "/")).text();
    const asset = /src="(\/assets\/[^"]+\.js)"/.exec(page)![1]!;
    const module = await fetch(session.origin + asset);
    expect(module.headers.get("etag")).toBeNull();
    const again = await fetch(session.origin + asset, {
      headers: {
        "If-None-Match": "*",
        "If-Modified-Since": new Date().toUTCString(),
      },
    });
    expect(again.status).toBe(200);
    expect(again.headers.get("content-security-policy")).toBeNull();
  }, 60_000);

  it("applies the embedder policy by response content type, however the response is written", async () => {
    const { createServer } = await import("node:http");
    const routes: Record<
      string,
      (res: import("node:http").ServerResponse) => void
    > = {
      "/set-end": (res) => {
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.end("<p>x</p>");
      },
      "/write-head": (res) => {
        res.writeHead(200, { "Content-Type": "TEXT/HTML" });
        res.end("<p>x</p>");
      },
      "/write-head-array": (res) => {
        res.writeHead(200, ["Content-Type", "text/html"]);
        res.end("<p>x</p>");
      },
      "/own-policy": (res) => {
        res.writeHead(200, {
          "Content-Type": "text/html",
          "Content-Security-Policy": "img-src 'self'",
        });
        res.end("<p>x</p>");
      },
      "/own-policy-set": (res) => {
        res.setHeader("Content-Security-Policy", "img-src 'self'");
        res.setHeader("Content-Type", "text/html");
        res.end("<p>x</p>");
      },
      "/js": (res) => {
        res.setHeader("Content-Type", "text/javascript");
        res.end("1");
      },
      "/json": (res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end("{}");
      },
      "/none": (res) => {
        res.statusCode = 204;
        res.end();
      },
    };
    const server = createServer((req, res) => {
      enforceEmbedderPolicy(res);
      routes[req.url ?? ""]!(res);
    });
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    try {
      const { port } = server.address() as { port: number };
      const csp = async (path: string) =>
        (await fetch(`http://127.0.0.1:${port}${path}`)).headers.get(
          "content-security-policy",
        );
      for (const path of ["/set-end", "/write-head", "/write-head-array"])
        expect(await csp(path), path).toBe("frame-src about:");
      // A response's own policy is kept; both are enforced (intersection).
      for (const path of ["/own-policy", "/own-policy-set"])
        expect(await csp(path), path).toBe("img-src 'self', frame-src about:");
      for (const path of ["/js", "/json", "/none"])
        expect(await csp(path), path).toBeNull();
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("reads assets lazily and picks up replacements", async () => {
    const dir = await assetsDir();
    const { session, browser, agent, document } = await open(
      freeArtifact(),
      dir,
    );
    const post = (
      path: string,
      headers: Record<string, string>,
      body: unknown,
    ) =>
      fetch(session.origin + path, {
        method: "POST",
        headers: {
          ...headers,
          Origin: session.origin,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
    expect((await document()).status).toBe(422);
    const files = await goodFiles();
    await writeFile(join(dir, freeId, "grain"), files.grain);
    await writeFile(join(dir, freeId, "hero-photo"), files["hero-photo"]);
    const first = await (await document()).json();
    expect(first.document).toContain(files.grain.toString("base64"));
    // The agent rewrites a file; the next request sees it.
    const changed = "<svg xmlns='http://www.w3.org/2000/svg'><g/></svg>";
    await writeFile(join(dir, freeId, "grain"), changed);
    expect((await (await document()).json()).document).toContain(
      Buffer.from(changed).toString("base64"),
    );
    // Replace the selected free proposal with new assets that appear on disk afterwards.
    const snapshot = await (
      await fetch(session.origin + "/__agent_visual/snapshot", {
        headers: browser,
      })
    ).json();
    expect(
      (
        await post("/__agent_visual/choose", browser, {
          id: freeId,
          version: 0,
        })
      ).status,
    ).toBe(200);
    const next = structuredClone(snapshot.bundle);
    next.proposals[0].free = {
      document:
        '<!doctype html><html><head><title>v2</title></head><body><img src="asset:second" alt="Second"></body></html>',
      assets: [
        {
          id: "second",
          mediaType: "image/jpeg",
          provenance: "provided",
          alt: "Second",
          bytes: 5000,
        },
      ],
    };
    expect(
      (
        await post("/__agent_visual/replace", agent, {
          id: freeId,
          version: 1,
          bundle: next,
        })
      ).status,
    ).toBe(200);
    const pending = await document();
    expect(pending.status).toBe(422);
    expect((await pending.json()).error).toMatch(/asset "second".*missing/i);
    await writeFile(join(dir, freeId, "second"), await fixture("pixel.jpg"));
    const after = await (await document()).json();
    expect(after.version).toBe(2);
    expect(after.document).toContain(
      `data:image/jpeg;base64,${(await fixture("pixel.jpg")).toString("base64")}`,
    );
    expect(after.document).toContain(
      `<head><meta http-equiv="Content-Security-Policy" content="${FREE_DOCUMENT_CSP}"><title>v2</title>`,
    );
    // Replacing with a structured-only proposal removes the document.
    const plain = structuredClone(snapshot.bundle);
    delete plain.proposals[0].free;
    expect(
      (
        await post("/__agent_visual/replace", agent, {
          id: freeId,
          version: 2,
          bundle: plain,
        })
      ).status,
    ).toBe(200);
    expect((await document()).status).toBe(404);
  });

  it("applies the concept check at startup and on replace, and ignores temp files next to atomic renames", async () => {
    const concept = (n: number) => ({
      name: `Concept ${n}`,
      metaphor: `Metaphor ${n}`,
      palette: `palette ${n}`,
      typePairing: `type ${n}`,
      composition: `composition ${n}`,
      imagery: `imagery ${n}`,
      interaction: `interaction ${n}`,
    });
    const plain = (n: number) => ({
      concept: concept(n),
      document: `<!doctype html><html><body><p>${n}</p></body></html>`,
      assets: [],
    });
    const all = structuredClone(parsed);
    all.proposals.forEach((p: { free?: unknown }, n: number) => {
      p.free = plain(n);
    });
    const duplicate = structuredClone(all);
    duplicate.proposals[1].free.concept = concept(0);
    await expect(startVisualSession(JSON.stringify(duplicate))).rejects.toThrow(
      /proposals\.1\.free\.concept/,
    );
    const session = await startVisualSession(JSON.stringify(all));
    sessions.push(session);
    const origin = session.origin;
    const post = (path: string, token: string, body: unknown) =>
      fetch(origin + path, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          Origin: origin,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
    const id: string = all.proposals[0].id;
    expect(
      (
        await post("/__agent_visual/choose", session.browserToken, {
          id,
          version: 0,
        })
      ).status,
    ).toBe(200);
    const clash = structuredClone(all);
    clash.proposals[0].free.concept = concept(4);
    const refused = await post("/__agent_visual/replace", session.agentToken, {
      id,
      version: 1,
      bundle: clash,
    });
    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({ error: "Invalid bundle." });
    const status = await fetch(origin + "/__agent_visual/status", {
      headers: { Authorization: `Bearer ${session.agentToken}` },
    });
    expect(await status.json()).toEqual({ selectedId: id, version: 1 });

    // Atomic write: a dot-named temp file beside the target is never read,
    // and the renamed file is served whole.
    const dir = await assetsDir();
    const withAsset = open(freeArtifact(), dir);
    const { document } = await withAsset;
    const files = await goodFiles();
    await writeFile(join(dir, freeId, ".tmp.hero"), files["hero-photo"]);
    await writeFile(join(dir, freeId, "grain"), files.grain);
    expect((await document()).status).toBe(422);
    await rename(
      join(dir, freeId, ".tmp.hero"),
      join(dir, freeId, "hero-photo"),
    );
    expect((await document()).status).toBe(200);
  });

  it("validates the assets directory at startup and never serves it", async () => {
    const missing = join(tmpdir(), "free-assets-does-not-exist");
    await expect(
      startVisualSession(bundleText, { assetsDir: missing }),
    ).rejects.toThrow(/assets directory/i);
    const file = join(scratch, "not-a-dir");
    await writeFile(file, "x");
    await expect(
      startVisualSession(bundleText, { assetsDir: file }),
    ).rejects.toThrow(/assets directory/i);
    // The package, what contains it and the studio build are refused: the
    // build is what the session serves, and asset bytes stay out of the package.
    const aliasToBuild = join(scratch, "alias-to-build");
    await symlink(join(projectRoot, "dist"), aliasToBuild);
    for (const refused of [
      projectRoot,
      join(projectRoot, ".."),
      join(projectRoot, "tests"),
      join(projectRoot, "dist"),
      join(projectRoot, "dist", "assets"),
      aliasToBuild,
    ])
      await expect(
        startVisualSession(bundleText, { assetsDir: refused }),
        refused,
      ).rejects.toThrow(/outside/i);
    // A directory that would hold the build (or the build's assets) is
    // refused whichever way it is reached.
    const fake = join(scratch, "fake-build-for-assets");
    await fakeBuild(fake);
    for (const refused of [
      fake,
      join(fake, "assets"),
      join(fake, "assets", "sub"),
    ])
      await expect(
        startVisualSession(bundleText, { assetsDir: refused, studioDir: fake }),
        refused,
      ).rejects.toThrow(/outside/i);
    // The launch directory is not served, so an assets directory inside it is
    // allowed: its bytes are reachable only through the token-guarded document.
    const dir = await assetsDir(await goodFiles());
    const inLaunch = join(scratch, "assets-in-launch");
    await mkdir(join(inLaunch, freeId), { recursive: true });
    for (const name of ["grain", "hero-photo"])
      await writeFile(
        join(inLaunch, freeId, name),
        await readFile(join(dir, freeId, name)),
      );
    const png = await fixture("pixel.png");
    for (const where of [dir, inLaunch]) {
      const { session, document } = await open(freeArtifact(), where);
      expect((await document()).status, where).toBe(200);
      for (const path of [
        `/${freeId}/hero-photo`,
        `/assets/${freeId}/hero-photo`,
        `/@fs${where}/${freeId}/hero-photo`,
        `/@fs/${where}/${freeId}/hero-photo`,
        `/@fs${where}/${freeId}/hero-photo?raw`,
        `/assets-in-launch/${freeId}/hero-photo`,
      ]) {
        const response = await fetch(session.origin + path);
        expect(response.status, path).toBe(403);
        expect(Buffer.from(await response.arrayBuffer()).equals(png)).toBe(
          false,
        );
      }
    }
  });

  it("accepts --assets on the CLI and rejects bad arguments", async () => {
    const dir = await assetsDir(await goodFiles());
    const input = JSON.stringify(withFree(freeArtifact()));
    const run = (args: string[]) => {
      const child = spawn(
        resolve(projectRoot, "node_modules/.bin/tsx"),
        [resolve(projectRoot, "scripts/agent-visual-session.ts"), ...args],
        {
          stdio: "pipe",
          cwd: scratch,
          env: { ...process.env, TMPDIR: tempRoot },
        },
      );
      child.stdin.end(input);
      let stdout = "",
        stderr = "";
      child.stdout.on("data", (d: Buffer) => (stdout += d.toString()));
      child.stderr.on("data", (d: Buffer) => (stderr += d.toString()));
      const exit = new Promise<{
        code: number | null;
        stdout: string;
        stderr: string;
      }>((done) => child.on("close", (code) => done({ code, stdout, stderr })));
      const line = new Promise<string>((done) =>
        child.stdout.on("data", () => {
          if (stdout.includes("\n")) done(stdout.split("\n")[0]!);
        }),
      );
      return { child, exit, line };
    };
    const served = run(["serve", "--assets", dir]);
    try {
      const output = JSON.parse(await served.line);
      expect(Object.keys(output).sort()).toEqual([
        "agentEndpoint",
        "agentToken",
        "previewUrl",
      ]);
      const url = new URL(output.previewUrl);
      const response = await fetch(
        `${url.origin}/__agent_visual/document?id=${freeId}`,
        { headers: { Authorization: `Bearer ${url.hash.slice(1)}` } },
      );
      expect(response.status).toBe(200);
      expect((await response.json()).document).toContain(
        "data:image/png;base64,",
      );
    } finally {
      served.child.kill("SIGTERM");
      await served.exit;
    }
    for (const args of [
      ["serve", "--assets"],
      ["serve", "--assets", dir, "--assets", dir],
      ["serve", "--other", dir],
      ["request", "--assets", dir],
      ["serve", "--assets", join(dir, "nope")],
      ["serve", "--assets", join(projectRoot, "tests")],
      ["serve", "--assets", join(projectRoot, "dist", "assets")],
    ]) {
      const result = await run(args).exit;
      expect(result.code, args.join(" ")).toBe(1);
      expect(result.stdout).toBe("");
      expect(JSON.parse(result.stderr).error).toBeTruthy();
    }
  });
});

/**
 * A minimal studio build: index.html plus hashed files under assets/, with
 * bait around it that must never be served (siblings of index.html, dot files,
 * names that need encoding, symbolic links).
 */
async function fakeBuild(root: string) {
  await mkdir(join(root, "assets", "sub"), { recursive: true });
  await mkdir(join(root, "design", "generated", "x"), { recursive: true });
  await writeFile(
    join(root, "index.html"),
    '<!doctype html><html><head><script type="module" crossorigin src="/assets/app-AbC123.js"></script><link rel="stylesheet" href="/assets/app-XyZ789.css"></head><body><div id="root"></div></body></html>',
  );
  const files: Record<string, string | Buffer> = {
    "app-AbC123.js": "export const app = 1;",
    "app-XyZ789.css": "body{margin:0}",
    "font-1.woff2": Buffer.from([0x77, 0x4f, 0x46, 0x32, 1, 2, 3]),
    "data-1.json": '{"a":1}',
    "logo-1.svg": "<svg xmlns='http://www.w3.org/2000/svg'/>",
    "pic-1.png": Buffer.from([0x89, 0x50, 0x4e, 0x47]),
    "odd-1.xyz": "unknown type",
    "page-1.html": "<p>an html file under assets is never rendered</p>",
    "sub/inner-1.js": "export const inner = 1;",
    ".hidden-1.js": "hidden",
    "pct%41.js": "percent",
    "plus+1.js": "plus",
    [`.${"en"}v`]: "DOT-SECRET",
  };
  for (const [name, content] of Object.entries(files))
    await writeFile(join(root, "assets", name), content);
  await writeFile(join(root, "secret.txt"), "BUILD-SIBLING-SECRET");
  await writeFile(
    join(root, "design", "generated", "x", "bundle.json"),
    '{"example":true}',
  );
  const outside = join(dirname(root), `${basename(root)}-outside`);
  await mkdir(outside, { recursive: true });
  await writeFile(join(outside, "stolen.js"), "OUTSIDE-SECRET");
  await symlink(join(outside, "stolen.js"), join(root, "assets", "link-1.js"));
  await symlink(outside, join(root, "assets", "linkdir"));
}

/** A raw request line, so dot segments and encodings reach the server unnormalized. */
function rawGet(
  origin: string,
  path: string,
  options: { method?: string; headers?: Record<string, string> } = {},
) {
  return new Promise<{
    status: number;
    headers: import("node:http").IncomingHttpHeaders;
    body: Buffer;
  }>((done, fail) => {
    const url = new URL(origin);
    const request = httpRequest(
      {
        host: url.hostname,
        port: url.port,
        path,
        method: options.method ?? "GET",
        headers: options.headers ?? {},
      },
      (response) => {
        const parts: Buffer[] = [];
        response.on("data", (chunk: Buffer) => parts.push(chunk));
        response.on("end", () =>
          done({
            status: response.statusCode ?? 0,
            headers: response.headers,
            body: Buffer.concat(parts),
          }),
        );
      },
    );
    request.on("error", fail);
    request.end();
  });
}

describe("agent visual session serves only the prebuilt studio, whatever the launch directory", () => {
  const GENERIC_BODY = '{"error":"Forbidden."}';
  const stops: Array<() => Promise<unknown>> = [];
  /** `/@fs` URL for an absolute path; components are encoded (paths may hold spaces). */
  const fsUrl = (path: string) =>
    "/@fs" + path.split("/").map(encodeURIComponent).join("/");
  afterAll(async () => {
    for (const stop of stops.splice(0)) await stop();
  });

  async function launch(cwd: string) {
    const run = cli("serve", bundleText, cwd);
    stops.push(async () => {
      run.child.kill("SIGTERM");
      await run.exit;
    });
    const output = JSON.parse(await run.line);
    return { origin: new URL(output.previewUrl).origin };
  }

  const raw = async (origin: string, path: string) => {
    const result = await rawGet(origin, path);
    return { status: result.status, body: result.body.toString("utf8") };
  };

  async function expectRefused(origin: string, path: string, secret: string) {
    const result = await raw(origin, path);
    expect(result.status, path).toBe(403);
    expect(result.body, path).toBe(GENERIC_BODY);
    expect(result.body, path).not.toContain(secret.slice(0, 24));
  }

  const assetsOf = (page: string) =>
    [...page.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]!);

  it("refuses repository files, sources and dev-server paths without the token", async () => {
    const ignoredDir = join(projectRoot, "test-results");
    await mkdir(ignoredDir, { recursive: true });
    const ignoredName = `s2-secret-${process.pid}-${Date.now()}.txt`;
    const ignoredSecret = "GITIGNORED-LOCAL-SECRET-0123456789";
    const ignoredFile = join(ignoredDir, ignoredName);
    const outside = join(scratch, "outside-the-root");
    await mkdir(outside, { recursive: true });
    const outsideSecret = "OUTSIDE-THE-ROOT-SECRET-0123456789";
    await writeFile(join(outside, "secret.txt"), outsideSecret);
    await writeFile(ignoredFile, ignoredSecret);
    try {
      const { origin } = await launch(projectRoot);
      const files = [
        "package.json",
        "README.md",
        "tsconfig.json",
        "docs/agent-visual-session.md",
        "tests/server/agent-visual-session.test.ts",
        "scripts/agent-visual-session.ts",
        "server/agent-visual-session.ts",
        "odd/tasks/session-hardening.md",
        "src/studio/main.tsx",
        "src/core/adaptive-guidance.json",
        "dist/index.html",
      ];
      for (const file of files) {
        const content = await readFile(join(projectRoot, file), "utf8");
        await expectRefused(origin, `/${file}`, content);
        await expectRefused(origin, fsUrl(`${projectRoot}/${file}`), content);
      }
      await expectRefused(
        origin,
        `/test-results/${ignoredName}`,
        ignoredSecret,
      );
      await expectRefused(origin, fsUrl(ignoredFile), ignoredSecret);
      await expectRefused(
        origin,
        fsUrl(join(outside, "secret.txt")),
        outsideSecret,
      );
      // Traversal, encodings and every dev-server path must be refused.
      for (const path of [
        "/src/../package.json",
        "/src/%2e%2e/package.json",
        "/src/%2E%2E%2Fpackage.json",
        "/src/%252e%252e/package.json",
        "/%2e%2e/package.json",
        "//package.json",
        "/src//../package.json",
        "/src/studio/main.tsx/../../../package.json",
        "/assets/../package.json",
        "/assets/%2e%2e/package.json",
        "/assets/%2e%2e%2fpackage.json",
        "/assets/..%2fpackage.json",
        "/assets/..\\package.json",
        "/assets/%5c..%5cpackage.json",
        "/assets/%252e%252e/package.json",
        "/assets//../package.json",
        "/assets/./x.js",
        "/assets/%00",
        "/assets%2f..%2fpackage.json",
        "/%69ndex.html",
        "/index.html%00.png",
        "/index.html/",
        "/index.html/..//package.json",
        fsUrl(`/${join(outside, "secret.txt")}`),
        fsUrl(`${projectRoot}/src/../package.json`),
        `/@fs${outside}/../outside-the-root/secret.txt`,
        "/@vite/client",
        "/@vite/env",
        "/@react-refresh",
        "/@id/package.json",
        "/@id/__x00__virtual",
        "/src/studio/main.tsx",
        "/src/core/adaptive-guidance.json",
        "/node_modules/zod/index.js",
        "/node_modules/.bin/tsx",
        "/node_modules/../package.json",
        "/design/generated/shared-workshop/bundle.json",
        "/dist/index.html",
        "/dist/assets/",
        "/assets",
        "/assets/",
        `/.${"en"}v`,
        "/.git/config",
        "/package.json?raw",
        "/package.json?import&raw",
        "/package.json?url",
        "/README.md?raw",
        "/src/%00",
      ]) {
        const result = await rawGet(origin, path);
        expect(result.status, path).toBe(403);
        expect(result.body.toString(), path).toBe(GENERIC_BODY);
        // The refusal carries the same hardening headers as every reply.
        expect(result.headers["x-content-type-options"], path).toBe("nosniff");
        expect(result.headers["cache-control"], path).toBe("no-store");
      }
      // The app itself keeps loading, with and without the query.
      for (const path of [
        "/",
        "/index.html",
        "/?agentVisual=1",
        "/index.html?agentVisual=1",
      ]) {
        const page = await rawGet(origin, path);
        expect(page.status, path).toBe(200);
        expect(page.headers["content-security-policy"], path).toBe(
          "frame-src about:",
        );
        expect(page.headers["cache-control"], path).toBe("no-store");
        expect(page.headers["x-content-type-options"], path).toBe("nosniff");
        expect(page.headers["content-type"], path).toMatch(/^text\/html/);
      }
    } finally {
      await rm(ignoredFile, { force: true });
    }
  }, 60_000);

  it("loads the page's hashed assets without a token, with their content types", async () => {
    const { origin } = await launch(projectRoot);
    const page = await raw(origin, "/");
    const urls = assetsOf(page.body);
    expect(urls.some((url) => url.endsWith(".js"))).toBe(true);
    expect(urls.some((url) => url.endsWith(".css"))).toBe(true);
    for (const url of urls) {
      const result = await rawGet(origin, url);
      expect(result.status, url).toBe(200);
      expect(result.headers["content-type"], url).toMatch(
        url.endsWith(".js") ? /^text\/javascript/ : /^text\/css/,
      );
      expect(result.headers["x-content-type-options"], url).toBe("nosniff");
      expect(result.headers["content-security-policy"], url).toBeUndefined();
      const onDisk = await readFile(join(projectRoot, "dist", url));
      expect(result.body.equals(onDisk), url).toBe(true);
    }
  }, 60_000);

  it("does not serve the launch directory (a broad directory such as the home directory)", async () => {
    const broad = join(scratch, "broad-launch");
    await mkdir(join(broad, "private"), { recursive: true });
    await mkdir(join(broad, "node_modules", "left-pad"), { recursive: true });
    await mkdir(join(broad, "assets"), { recursive: true });
    const marker = "LAUNCH-DIRECTORY-MARKER-0123456789";
    await writeFile(join(broad, "index.html"), `<p>${marker}</p>`);
    await writeFile(join(broad, "notes.txt"), marker);
    await writeFile(join(broad, "credentials"), marker);
    await writeFile(join(broad, "main.js"), `export const x = "${marker}";`);
    await writeFile(join(broad, "private", "key-file"), marker);
    await writeFile(join(broad, "assets", "mine-1.js"), marker);
    await writeFile(
      join(broad, "node_modules", "left-pad", "index.js"),
      `export default "${marker}";`,
    );
    const { origin } = await launch(broad);
    for (const path of [
      "/notes.txt",
      "/credentials",
      "/main.js",
      "/private/key-file",
      "/assets/mine-1.js",
      "/node_modules/left-pad/index.js",
      "/src/notes.txt",
      "/@fs" + join(broad, "notes.txt"),
      "/@fs" + join(broad, "private", "key-file"),
      "/@fs" + join(broad, "node_modules", "left-pad", "index.js"),
      "/src/../notes.txt",
    ])
      await expectRefused(origin, path, marker);
    // `/` is the packaged studio, not the launch directory's index.html.
    const index = await raw(origin, "/");
    expect(index.status).toBe(200);
    expect(index.body).not.toContain(marker);
    for (const url of assetsOf(index.body))
      expect((await raw(origin, url)).status, url).toBe(200);
  }, 60_000);

  describe("the static server's allowlist", () => {
    let build: string;
    let session: Awaited<ReturnType<typeof startVisualSession>>;
    beforeAll(async () => {
      build = join(scratch, "static-build");
      await fakeBuild(build);
      session = await startVisualSession(bundleText, { studioDir: build });
      stops.push(() => session.close());
    });

    it("serves exactly index.html and the regular files under assets/, byte for byte", async () => {
      const types: Array<[string, RegExp, string | Buffer]> = [
        ["/assets/app-AbC123.js", /^text\/javascript/, "export const app = 1;"],
        ["/assets/app-XyZ789.css", /^text\/css/, "body{margin:0}"],
        [
          "/assets/font-1.woff2",
          /^font\/woff2$/,
          Buffer.from([0x77, 0x4f, 0x46, 0x32, 1, 2, 3]),
        ],
        ["/assets/data-1.json", /^application\/json/, '{"a":1}'],
        [
          "/assets/logo-1.svg",
          /^image\/svg\+xml/,
          "<svg xmlns='http://www.w3.org/2000/svg'/>",
        ],
        [
          "/assets/pic-1.png",
          /^image\/png$/,
          Buffer.from([0x89, 0x50, 0x4e, 0x47]),
        ],
        [
          "/assets/sub/inner-1.js",
          /^text\/javascript/,
          "export const inner = 1;",
        ],
        // Unknown types and html files under assets/ are opaque bytes, never a page.
        ["/assets/odd-1.xyz", /^application\/octet-stream$/, "unknown type"],
        [
          "/assets/page-1.html",
          /^application\/octet-stream$/,
          "<p>an html file under assets is never rendered</p>",
        ],
        ["/assets/plus+1.js", /^text\/javascript/, "plus"],
      ];
      for (const [path, type, content] of types) {
        const result = await rawGet(session.origin, path);
        expect(result.status, path).toBe(200);
        expect(result.headers["content-type"], path).toMatch(type);
        expect(result.headers["x-content-type-options"], path).toBe("nosniff");
        expect(result.headers["cache-control"], path).toBe("no-store");
        expect(result.headers["content-security-policy"], path).toBeUndefined();
        expect(result.headers["content-length"], path).toBe(
          String(result.body.length),
        );
        expect(result.body.equals(Buffer.from(content)), path).toBe(true);
      }
      const page = await rawGet(session.origin, "/?agentVisual=1");
      expect(page.status).toBe(200);
      expect(page.body.toString()).toContain("/assets/app-AbC123.js");
    });

    it("refuses siblings, dot files, encoded names, symbolic links and directories", async () => {
      for (const path of [
        "/secret.txt",
        "/design/generated/x/bundle.json",
        "/assets/.hidden-1.js",
        `/assets/.${"en"}v`,
        "/assets/pct%41.js",
        "/assets/pctA.js",
        "/assets/pct%2541.js",
        "/assets/plus%2B1.js",
        "/assets/link-1.js",
        "/assets/linkdir/stolen.js",
        "/assets/linkdir",
        "/assets/sub",
        "/assets/sub/",
        "/assets/sub/..%2f..%2fsecret.txt",
        "/assets/nope-1.js",
        "/assets/app-AbC123.js/",
        "/assets/app-AbC123.js/x",
        "/assets/APP-ABC123.JS",
        "/assets/../secret.txt",
        "/assets/%2e%2e/secret.txt",
        "/index.htm",
        "/INDEX.HTML",
      ]) {
        const result = await rawGet(session.origin, path);
        expect(result.status, path).toBe(403);
        expect(result.body.toString(), path).toBe(GENERIC_BODY);
        expect(result.body.toString(), path).not.toMatch(/SECRET|DOT-/);
      }
    });

    it("answers HEAD without a body, and refuses other methods on served paths", async () => {
      for (const path of ["/", "/assets/app-AbC123.js"]) {
        const head = await rawGet(session.origin, path, { method: "HEAD" });
        expect(head.status, path).toBe(200);
        expect(head.body.length, path).toBe(0);
        expect(Number(head.headers["content-length"]), path).toBeGreaterThan(0);
        expect(head.headers["x-content-type-options"], path).toBe("nosniff");
        for (const method of ["POST", "PUT", "DELETE", "PATCH", "OPTIONS"]) {
          const result = await rawGet(session.origin, path, { method });
          expect(result.status, `${method} ${path}`).toBe(405);
          expect(result.headers.allow, `${method} ${path}`).toBe("GET, HEAD");
        }
      }
      const page = await rawGet(session.origin, "/", { method: "HEAD" });
      expect(page.headers["content-security-policy"]).toBe("frame-src about:");
      // A method on a path outside the allowlist is still a plain 403.
      const refused = await rawGet(session.origin, "/secret.txt", {
        method: "POST",
      });
      expect(refused.status).toBe(403);
    });

    it("keeps the host check in front of every path", async () => {
      const port = new URL(session.origin).port;
      for (const path of ["/", "/assets/app-AbC123.js", "/secret.txt"])
        for (const host of ["evil.example", "localhost", `localhost:${port}`]) {
          const result = await rawGet(session.origin, path, {
            headers: { Host: host },
          });
          expect(result.status, `${host} ${path}`).toBe(403);
          expect(result.body.toString(), `${host} ${path}`).toBe(
            '{"error":"Forbidden host."}',
          );
        }
    });

    it("serves the same build when reached through a symbolic link, and not what lies beside it", async () => {
      const link = join(scratch, "static-build-link");
      await symlink(build, link);
      const viaLink = await startVisualSession(bundleText, { studioDir: link });
      try {
        const asset = await rawGet(viaLink.origin, "/assets/app-AbC123.js");
        expect(asset.status).toBe(200);
        expect((await rawGet(viaLink.origin, "/")).status).toBe(200);
        for (const path of [
          "/secret.txt",
          "/assets/link-1.js",
          "/assets/../secret.txt",
        ])
          expect((await rawGet(viaLink.origin, path)).status, path).toBe(403);
      } finally {
        await viaLink.close();
      }
    });

    it("never serves an index.html or assets directory that is itself a link out of the build", async () => {
      const outside = join(scratch, "linked-out");
      await mkdir(join(outside, "assets"), { recursive: true });
      await writeFile(join(outside, "assets", "x-1.js"), "OUTSIDE-SECRET");
      const indexLinked = join(scratch, "index-linked-build");
      await fakeBuild(indexLinked);
      await rm(join(indexLinked, "index.html"));
      await writeFile(join(outside, "page.html"), "<p>OUTSIDE-SECRET</p>");
      await symlink(
        join(outside, "page.html"),
        join(indexLinked, "index.html"),
      );
      await expect(
        startVisualSession(bundleText, { studioDir: indexLinked }),
      ).rejects.toThrow(/npm run build/);
      const assetsLinked = join(scratch, "assets-linked-build");
      await fakeBuild(assetsLinked);
      await rm(join(assetsLinked, "assets"), { recursive: true });
      await symlink(join(outside, "assets"), join(assetsLinked, "assets"));
      // The page needs its assets, so a linked (hence unread) directory is an incomplete build...
      await expect(
        startVisualSession(bundleText, { studioDir: assetsLinked }),
      ).rejects.toThrow(/incomplete/);
      // ...and with a page that needs none, the linked directory is still not served.
      await writeFile(join(assetsLinked, "index.html"), "<!doctype html><p>x");
      const linked = await startVisualSession(bundleText, {
        studioDir: assetsLinked,
      });
      try {
        expect((await rawGet(linked.origin, "/assets/x-1.js")).status).toBe(
          403,
        );
        expect((await rawGet(linked.origin, "/")).status).toBe(200);
      } finally {
        await linked.close();
      }
    });
  });
});

describe("session input is decoded strictly and never echoed", () => {
  const context = JSON.parse(bundleText).brief.context;
  const INVALID_UTF8 = Buffer.from([0xc3, 0x28]); // a lead byte followed by ASCII
  const BOM = Buffer.from([0xef, 0xbb, 0xbf]);
  const NOT_JSON = "Input is not valid JSON.";
  const NOT_UTF8 = "Input is not valid UTF-8.";

  async function* chunks(...parts: Uint8Array[]) {
    yield* parts;
  }

  it("`request` reports invalid JSON generically, without echoing the input", async () => {
    const marker = "DISTINCTIVE_MARKER_8f3a1c";
    for (const input of [
      `{"note": ${marker}}`,
      `${marker} {`,
      `{"id": "${marker}"`,
    ]) {
      const result = await cli("request", input).exit;
      expect(result.code, input).toBe(1);
      expect(result.stdout).toBe("");
      expect(JSON.parse(result.stderr)).toEqual({ error: NOT_JSON });
      expect(result.stderr).not.toContain(marker);
    }
  });

  it("`request` does not echo input keys from a rejected context either", async () => {
    const marker = "LEAKY_KEY_7c1d90";
    const result = await cli(
      "request",
      JSON.stringify({ ...context, [marker]: 1 }),
    ).exit;
    expect(result.code).toBe(1);
    expect(result.stdout).toBe("");
    expect(Object.keys(JSON.parse(result.stderr))).toEqual(["error"]);
    expect(result.stderr).not.toContain(marker);
  });

  it("the CLI rejects invalid UTF-8 on stdin and accepts valid multibyte text", async () => {
    const bad = Buffer.concat([
      Buffer.from(
        JSON.stringify({ ...context, projectName: "@@" }).split("@@")[0]!,
      ),
      INVALID_UTF8,
      Buffer.from(
        JSON.stringify({ ...context, projectName: "@@" }).split("@@")[1]!,
      ),
    ]);
    const request = await cli("request", bad).exit;
    expect(request.code).toBe(1);
    expect(request.stdout).toBe("");
    expect(JSON.parse(request.stderr)).toEqual({ error: NOT_UTF8 });
    // `serve` stops before binding or starting a session.
    const serve = await cli(
      "serve",
      Buffer.concat([Buffer.from(bundleText), INVALID_UTF8]),
    ).exit;
    expect(serve.code).toBe(1);
    expect(serve.stdout).toBe("");
    expect(JSON.parse(serve.stderr)).toEqual({ error: NOT_UTF8 });

    const good = await cli(
      "request",
      Buffer.from(JSON.stringify({ ...context, projectName: "Señal" }), "utf8"),
    ).exit;
    expect(good.code).toBe(0);
    expect(JSON.parse(good.stdout).issues).toBeDefined();
  });

  it("a leading UTF-8 BOM is accepted and stripped, a BOM in the middle is not", async () => {
    const withBom = Buffer.concat([BOM, Buffer.from(JSON.stringify(context))]);
    const accepted = await cli("request", withBom).exit;
    expect(accepted.code).toBe(0);
    expect(JSON.parse(accepted.stdout).request.kind).toBe(
      "adaptive-conversation-request",
    );
    expect(await readBounded(chunks(BOM, Buffer.from("{}")))).toBe("{}");
    // Only one BOM is a BOM; a second one is text and invalid JSON.
    const twice = await cli("request", Buffer.concat([BOM, withBom])).exit;
    expect(twice.code).toBe(1);
    expect(JSON.parse(twice.stderr)).toEqual({ error: NOT_JSON });
  });

  it("readBounded decodes strictly, including sequences split across chunks", async () => {
    const señal = Buffer.from("Señal ✓ 🙂", "utf8");
    expect(await readBounded(chunks(señal))).toBe("Señal ✓ 🙂");
    // Split inside the two-byte `ñ` and the four-byte emoji.
    expect(
      await readBounded(
        chunks(señal.subarray(0, 3), señal.subarray(3, 14), señal.subarray(14)),
      ),
    ).toBe("Señal ✓ 🙂");
    for (const bytes of [
      INVALID_UTF8,
      Buffer.from([0xff]),
      Buffer.from([0xc0, 0x80]), // overlong NUL
      Buffer.from([0xed, 0xa0, 0x80]), // a surrogate
      Buffer.from([0xe2, 0x82]), // truncated at the end
    ])
      await expect(readBounded(chunks(bytes))).rejects.toThrow(NOT_UTF8);
    await expect(readBounded(chunks(Buffer.from("abcdef")), 3)).rejects.toThrow(
      "Input exceeds the 3 bytes size limit.",
    );
  });

  it("readBounded names the limit it was given", async () => {
    const MIB = 1024 * 1024;
    const over = (size: number, max?: number) =>
      readBounded(chunks(Buffer.alloc(size, 0x20)), max);
    // A bundle reader passes the bundle cap and prints the 4 MiB message.
    await expect(over(MAX_BUNDLE_BYTES + 1, MAX_BUNDLE_BYTES)).rejects.toThrow(
      new Error("Input exceeds the 4 MiB size limit."),
    );
    await expect(over(MIB + 1, MIB)).rejects.toThrow(
      new Error("Input exceeds the 1 MiB size limit."),
    );
    await expect(over(2049, 2048)).rejects.toThrow(
      new Error("Input exceeds the 2 KiB size limit."),
    );
    await expect(over(1537, 1536)).rejects.toThrow(
      new Error("Input exceeds the 1536 bytes size limit."),
    );
    // Exactly at the limit is accepted.
    expect(await over(2048, 2048)).toBe(" ".repeat(2048));
  });

  it("check-distinct reports invalid UTF-8 as «could not run» (exit 2) before doing anything", async () => {
    const child = spawn(
      resolve(projectRoot, "node_modules/.bin/tsx"),
      [resolve(projectRoot, "scripts/check-distinct.ts"), "--json"],
      {
        stdio: "pipe",
        cwd: scratch,
        env: { ...process.env, TMPDIR: tempRoot },
      },
    );
    child.stdin.end(Buffer.concat([Buffer.from(bundleText), INVALID_UTF8]));
    let stdout = "",
      stderr = "";
    child.stdout.on("data", (data: Buffer) => (stdout += data.toString()));
    child.stderr.on("data", (data: Buffer) => (stderr += data.toString()));
    const code = await new Promise((done) => child.on("close", done));
    expect(code).toBe(2);
    expect(stdout).toBe("");
    expect(JSON.parse(stderr)).toEqual({ error: NOT_UTF8 });
  });

  describe("HTTP routes", () => {
    let session: Awaited<ReturnType<typeof startVisualSession>>;
    let id: string;
    const browser = () => ({ Authorization: `Bearer ${session.browserToken}` });
    const agent = () => ({ Authorization: `Bearer ${session.agentToken}` });
    beforeAll(async () => {
      session = await startVisualSession(bundleText);
    });
    afterAll(async () => {
      await session.close();
    });

    function post(
      path: string,
      token: Record<string, string>,
      body: Uint8Array,
    ) {
      return new Promise<{ status: number; body: string }>((done, fail) => {
        const url = new URL(session.origin);
        const request = httpRequest(
          {
            host: url.hostname,
            port: url.port,
            path: `/__agent_visual/${path}`,
            method: "POST",
            headers: {
              ...token,
              Origin: session.origin,
              "Content-Type": "application/json",
            },
          },
          (response) => {
            let text = "";
            response.setEncoding("utf8");
            response.on("data", (chunk: string) => (text += chunk));
            response.on("end", () =>
              done({ status: response.statusCode ?? 0, body: text }),
            );
          },
        );
        request.on("error", fail);
        request.end(body);
      });
    }
    const snapshot = async () =>
      (
        await fetch(session.origin + "/__agent_visual/snapshot", {
          headers: browser(),
        })
      ).json();
    const GENERIC = JSON.stringify({ error: "Invalid or oversized JSON." });
    /** The JSON text of `value` with every "@@BAD@@" replaced by `bytes`. */
    const splice = (value: unknown, bytes: Uint8Array) => {
      const [head, ...rest] = JSON.stringify(value).split("@@BAD@@");
      return Buffer.concat([
        Buffer.from(head!),
        ...rest.flatMap((part) => [Buffer.from(bytes), Buffer.from(part)]),
      ]);
    };

    it("answers a generic 400 for invalid UTF-8 and leaves the session unchanged", async () => {
      const first = await snapshot();
      id = first.bundle.proposals[0].id;
      const chosen = await post(
        "choose",
        browser(),
        Buffer.from(JSON.stringify({ id, version: 0 })),
      );
      expect(chosen.status).toBe(200);
      const before = await snapshot();
      expect(before.version).toBe(1);

      // /choose: invalid bytes inside the id string.
      const choose = await post(
        "choose",
        browser(),
        splice({ id: "@@BAD@@", version: 1 }, INVALID_UTF8),
      );
      expect(choose.status).toBe(400);
      expect(choose.body).toBe(GENERIC);

      // /replace: a candidate that is valid except for one invalid byte sequence.
      const candidate = structuredClone(before.bundle);
      candidate.proposals[0].name = "@@BAD@@";
      const replace = await post(
        "replace",
        agent(),
        splice({ id, version: 1, bundle: candidate }, INVALID_UTF8),
      );
      expect(replace.status).toBe(400);
      expect(replace.body).toBe(GENERIC);
      expect(replace.body).not.toContain("\ufffd");

      expect(await snapshot()).toEqual(before);
      expect(
        await (
          await fetch(session.origin + "/__agent_visual/status", {
            headers: agent(),
          })
        ).json(),
      ).toEqual({ selectedId: id, version: 1 });
    });

    it("still accepts valid multibyte text, with or without a leading BOM", async () => {
      const before = await snapshot();
      const named = structuredClone(before.bundle);
      named.proposals[0].name = "Señal";
      const ok = await post(
        "replace",
        agent(),
        Buffer.from(
          JSON.stringify({ id, version: before.version, bundle: named }),
          "utf8",
        ),
      );
      expect(ok.status).toBe(200);
      expect((await snapshot()).bundle.proposals[0].name).toBe("Señal");

      named.proposals[0].name = "Señal 2";
      const bom = await post(
        "replace",
        agent(),
        Buffer.concat([
          BOM,
          Buffer.from(
            JSON.stringify({ id, version: before.version + 1, bundle: named }),
            "utf8",
          ),
        ]),
      );
      expect(bom.status).toBe(200);
      const after = await snapshot();
      expect(after.bundle.proposals[0].name).toBe("Señal 2");
      expect(after.version).toBe(before.version + 2);
    });
  });
});

describe("agent visual session --out (the round is saved in the project)", () => {
  const parsed = JSON.parse(bundleText);
  const freeId: string = parsed.proposals[0].id;
  const plainId: string = parsed.proposals[1].id;
  const withFree = () => {
    const data = structuredClone(parsed);
    data.proposals[0].free = freeArtifact();
    return JSON.stringify(data);
  };
  const dirs: string[] = [];
  const sessions: { close: () => Promise<void> }[] = [];
  afterAll(async () => {
    await Promise.all(sessions.map((session) => session.close()));
    await Promise.all(
      dirs.map((dir) => rm(dir, { recursive: true, force: true })),
    );
  });
  const temp = async (prefix: string) => {
    const dir = await mkdtemp(join(tmpdir(), prefix));
    dirs.push(dir);
    return dir;
  };
  async function assets() {
    const dir = await temp("round-assets-");
    await mkdir(join(dir, freeId));
    for (const [name, file] of [
      ["grain", "grain.svg"],
      ["hero-photo", "pixel.png"],
    ] as const)
      await writeFile(
        join(dir, freeId, name),
        await readFile(
          resolve(projectRoot, "tests/fixtures/free-assets", file),
        ),
      );
    return dir;
  }
  async function start(
    input: string,
    options: Parameters<typeof startVisualSession>[1],
  ) {
    const warnings: string[] = [];
    const session = await startVisualSession(input, {
      onOutputError: (line) => warnings.push(line),
      ...options,
    });
    sessions.push(session);
    const { origin } = session;
    const call = (
      path: string,
      token: string,
      body?: unknown,
    ): Promise<Response> =>
      fetch(origin + path, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body === undefined
            ? {}
            : { Origin: origin, "Content-Type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    return {
      session,
      warnings,
      snapshot: async () =>
        (
          await call("/__agent_visual/snapshot", session.browserToken)
        ).json() as Promise<{
          bundle: typeof parsed;
          selectedId: string | null;
          version: number;
        }>,
      document: async (id: string) =>
        (
          (await (
            await call(
              `/__agent_visual/document?id=${id}`,
              session.browserToken,
            )
          ).json()) as { document: string }
        ).document,
      choose: (id: string, version: number) =>
        call("/__agent_visual/choose", session.browserToken, { id, version }),
      replace: (id: string, version: number, bundle: unknown) =>
        call("/__agent_visual/replace", session.agentToken, {
          id,
          version,
          bundle,
        }),
    };
  }
  const json = async (path: string) =>
    JSON.parse(await readFile(path, "utf8")) as any;
  /** Every file below `dir`, relative, sorted. */
  const tree = async (dir: string): Promise<string[]> =>
    (await readdir(dir, { recursive: true, withFileTypes: true }))
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1))
      .sort();

  it("writes bundle.json and a small session.json on start, creating the directory", async () => {
    const out = join(await temp("round-out-"), "nested", "round");
    const { snapshot, session } = await start(bundleText, { outDir: out });
    expect(await tree(out)).toEqual(["bundle.json", "session.json"]);
    expect((await snapshot()).bundle).toEqual(
      await json(join(out, "bundle.json")),
    );
    const info = await json(join(out, "session.json"));
    expect(Object.keys(info).sort()).toEqual([
      "selectedId",
      "startedAt",
      "version",
    ]);
    expect(new Date(info.startedAt).toISOString()).toBe(info.startedAt);
    expect(info.version).toBe(0);
    expect(info.selectedId).toBeNull();
    // An existing, empty directory is fine too.
    const existing = await temp("round-existing-");
    await start(bundleText, { outDir: existing });
    expect(await tree(existing)).toEqual(["bundle.json", "session.json"]);
    expect(session.previewUrl).not.toContain(out);
  });

  it("writes nothing anywhere without outDir", async () => {
    const before = await tree(scratch);
    const { choose, replace, snapshot } = await start(bundleText, {});
    const first = (await snapshot()).bundle.proposals[0];
    expect((await choose(first.id, 0)).status).toBe(200);
    const next = structuredClone(parsed);
    next.proposals[0].name = "Renamed";
    expect((await replace(first.id, 1, next)).status).toBe(200);
    expect(await tree(scratch)).toEqual(before);
  });

  it("saves the chosen proposal with its free document exactly as served, and every replacement with history", async () => {
    const out = join(await temp("round-out-"), "round");
    const { session, snapshot, choose, replace, document, warnings } =
      await start(withFree(), { outDir: out, assetsDir: await assets() });
    const original = await json(join(out, "bundle.json"));

    // Choose a free proposal: its structure and the composed document.
    expect((await choose(freeId, 0)).status).toBe(200);
    expect(await tree(out)).toEqual([
      "bundle.json",
      `chosen/${freeId}/document.html`,
      `chosen/${freeId}/proposal.json`,
      `chosen/${freeId}/tokens.css`,
      `chosen/${freeId}/tokens.json`,
      "session.json",
    ]);
    const served = await document(freeId);
    expect(served).toContain("data:image/png;base64,");
    expect(
      await readFile(join(out, "chosen", freeId, "document.html"), "utf8"),
    ).toBe(served);
    expect(await json(join(out, "chosen", freeId, "proposal.json"))).toEqual(
      (await snapshot()).bundle.proposals[0],
    );
    expect(await json(join(out, "session.json"))).toMatchObject({
      version: 1,
      selectedId: freeId,
    });

    // A structured-only proposal has no document.html.
    expect((await choose(plainId, 1)).status).toBe(200);
    expect(await tree(out)).toContain(`chosen/${plainId}/proposal.json`);
    // The tokens are written for every chosen proposal, free or not, and are
    // exactly what the pure adaptive export gives for the proposal as served.
    for (const [id, index] of [
      [freeId, 0],
      [plainId, 1],
    ] as const) {
      const proposal = (await snapshot()).bundle.proposals[index];
      const expected = exportAdaptiveTokens(proposal);
      expect(
        await readFile(join(out, "chosen", id, "tokens.json"), "utf8"),
      ).toBe(expected.tokensJson);
      expect(
        await readFile(join(out, "chosen", id, "tokens.css"), "utf8"),
      ).toBe(expected.css);
    }
    expect(await tree(out)).not.toContain(`chosen/${plainId}/document.html`);

    // Replace: bundle.json is the new bundle, the previous one is kept in history.
    expect((await choose(freeId, 2)).status).toBe(200);
    const next = structuredClone(await json(join(out, "bundle.json")));
    next.proposals[0].name = "Renamed by the agent";
    expect((await replace(freeId, 3, next)).status).toBe(200);
    expect((await json(join(out, "bundle.json"))).proposals[0].name).toBe(
      "Renamed by the agent",
    );
    expect(await json(join(out, "bundle.json"))).toEqual(
      (await snapshot()).bundle,
    );
    expect(await json(join(out, "history", "bundle-3.json"))).toEqual(original);
    expect(await json(join(out, "session.json"))).toMatchObject({ version: 4 });

    // A second replace keeps both previous bundles.
    const again = structuredClone(next);
    again.proposals[0].name = "Renamed twice";
    expect((await replace(freeId, 4, again)).status).toBe(200);
    expect(
      (await json(join(out, "history", "bundle-4.json"))).proposals[0].name,
    ).toBe("Renamed by the agent");
    expect(await tree(out)).toContain("history/bundle-3.json");

    // No temporary files stay behind, and neither token is in any written file.
    const files = await tree(out);
    expect(files.filter((name) => /tmp/i.test(name))).toEqual([]);
    for (const name of files) {
      const text = await readFile(join(out, name), "utf8");
      expect(text, name).not.toContain(session.browserToken);
      expect(text, name).not.toContain(session.agentToken);
    }
    expect(warnings).toEqual([]);
  });

  it("refuses an output path that is a file, inside a file, or overlaps the studio build or package", async () => {
    const file = join(await temp("round-file-"), "not-a-dir");
    await writeFile(file, "keep");
    await expect(
      startVisualSession(bundleText, { outDir: file }),
    ).rejects.toThrow(/output directory/i);
    expect(await readFile(file, "utf8")).toBe("keep");
    await expect(
      startVisualSession(bundleText, { outDir: join(file, "sub") }),
    ).rejects.toThrow(/output directory/i);
    const link = join(await temp("round-link-"), "to-build");
    await symlink(join(projectRoot, "dist"), link);
    const fake = join(await temp("round-fake-"), "build");
    await fakeBuild(fake);
    for (const refused of [
      projectRoot,
      join(projectRoot, ".."),
      join(projectRoot, "tests"),
      join(projectRoot, "round-output"),
      join(projectRoot, "dist"),
      join(projectRoot, "dist", "assets"),
      join(projectRoot, "dist", "does", "not", "exist"),
      link,
      join(link, "assets"),
    ])
      await expect(
        startVisualSession(bundleText, { outDir: refused }),
        refused,
      ).rejects.toThrow(/outside/i);
    for (const refused of [fake, join(fake, "assets"), join(fake, "new")])
      await expect(
        startVisualSession(bundleText, { outDir: refused, studioDir: fake }),
        refused,
      ).rejects.toThrow(/outside/i);
    // Nothing was created by a refusal.
    await expect(stat(join(projectRoot, "round-output"))).rejects.toThrow();
    await expect(stat(join(projectRoot, "dist", "does"))).rejects.toThrow();
  });

  it("reports a write failure on stderr and keeps the session and its responses unchanged", async () => {
    const out = join(await temp("round-out-"), "round");
    const { session, choose, snapshot, warnings, document } = await start(
      withFree(),
      { outDir: out, assetsDir: await assets() },
    );
    // Make the chosen/ directory impossible to create.
    await writeFile(join(out, "chosen"), "in the way");
    const response = await choose(freeId, 0);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ selectedId: freeId, version: 1 });
    expect((await snapshot()).selectedId).toBe(freeId);
    expect(await document(freeId)).toContain("data:image/png;base64,");
    expect(warnings.length).toBeGreaterThan(0);
    for (const line of warnings) {
      expect(line.endsWith("\n")).toBe(true);
      const report = JSON.parse(line) as Record<string, string>;
      expect(Object.keys(report)).toEqual(["warning"]);
      expect(report.warning).toMatch(/chosen/);
      expect(line).not.toContain(session.browserToken);
      expect(line).not.toContain(session.agentToken);
    }
    // The session keeps accepting work after the failure.
    expect((await choose(plainId, 1)).status).toBe(200);
  });

  it("reports an unreadable asset for the document but still saves the proposal", async () => {
    const out = join(await temp("round-out-"), "round");
    // Free proposal with assets but no --assets directory: the document cannot be composed.
    const { choose, warnings } = await start(withFree(), { outDir: out });
    expect((await choose(freeId, 0)).status).toBe(200);
    expect(await tree(out)).toContain(`chosen/${freeId}/proposal.json`);
    expect(await tree(out)).toContain(`chosen/${freeId}/tokens.json`);
    expect(await tree(out)).toContain(`chosen/${freeId}/tokens.css`);
    expect(await tree(out)).not.toContain(`chosen/${freeId}/document.html`);
    expect(warnings.map((line) => JSON.parse(line).warning).join("\n")).toMatch(
      /document\.html/,
    );
  });

  it("starts with --out on the session script and saves the round", async () => {
    const out = join(await temp("round-cli-"), "round");
    const child = spawn(
      resolve(projectRoot, "node_modules/.bin/tsx"),
      [
        resolve(projectRoot, "scripts/agent-visual-session.ts"),
        "serve",
        "--out",
        out,
      ],
      {
        stdio: "pipe",
        cwd: scratch,
        env: { ...process.env, TMPDIR: tempRoot },
      },
    );
    child.stdin.end(bundleText);
    let stdout = "";
    let stderr = "";
    child.stderr.on("data", (data: Buffer) => (stderr += data.toString()));
    const line = new Promise<string>((done) =>
      child.stdout.on("data", (data: Buffer) => {
        stdout += data.toString();
        if (stdout.includes("\n")) done(stdout.split("\n")[0]!);
      }),
    );
    const closed = new Promise((done) => child.on("close", done));
    try {
      const output = JSON.parse(await line);
      expect(await tree(out)).toEqual(["bundle.json", "session.json"]);
      const url = new URL(output.previewUrl);
      const id = (await json(join(out, "bundle.json"))).proposals[0].id;
      const response = await fetch(`${url.origin}/__agent_visual/choose`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${url.hash.slice(1)}`,
          Origin: url.origin,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ id, version: 0 }),
      });
      expect(response.status).toBe(200);
      expect(await tree(out)).toContain(`chosen/${id}/proposal.json`);
      expect(await tree(out)).toContain(`chosen/${id}/tokens.json`);
      expect(await tree(out)).toContain(`chosen/${id}/tokens.css`);
      for (const name of await tree(out)) {
        const text = await readFile(join(out, name), "utf8");
        expect(text).not.toContain(url.hash.slice(1));
        expect(text).not.toContain(output.agentToken);
      }
      expect(stderr).toBe("");
    } finally {
      child.kill("SIGTERM");
      await closed;
    }
    // Bad arguments and a refused directory keep the usual failure shape.
    const file = join(await temp("round-cli-file-"), "f");
    await writeFile(file, "x");
    for (const args of [
      ["serve", "--out"],
      ["serve", "--out", out, "--out", out],
      ["request", "--out", out],
      ["serve", "--out", file],
      ["serve", "--out", join(projectRoot, "dist")],
    ]) {
      const bad = spawn(
        resolve(projectRoot, "node_modules/.bin/tsx"),
        [resolve(projectRoot, "scripts/agent-visual-session.ts"), ...args],
        { stdio: "pipe", cwd: scratch },
      );
      bad.stdin.end(bundleText);
      let text = "";
      let error = "";
      bad.stdout.on("data", (data: Buffer) => (text += data.toString()));
      bad.stderr.on("data", (data: Buffer) => (error += data.toString()));
      await new Promise((done) => bad.on("close", done));
      expect(text, args.join(" ")).toBe("");
      expect(JSON.parse(error).error, args.join(" ")).toBeTruthy();
    }
  });
});
