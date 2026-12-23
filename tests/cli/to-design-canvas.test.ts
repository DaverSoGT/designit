import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { injectFreeCsp } from "../../server/free-document";
import { isBrowserMissing } from "../../src/cli/chromium";
import { toDesign } from "../../src/cli/to-design";

/**
 * The exported artboard as the gentle-design canvas frames it: a sandboxed
 * iframe, the canvas's CSP header and an external inspector script of the same
 * loopback origin. Skipped when Chromium is not installed.
 */
const hasChromium = await chromium.launch().then(
  (browser) => browser.close().then(() => true),
  (error: unknown) => !isBrowserMissing(error),
);

const DOCUMENT = injectFreeCsp(
  "<!doctype html><html><head><title>t</title></head><body><h1>Home</h1></body></html>",
);
// Reports that it ran, then tries a script and an image of another origin.
const INSPECTOR = `
  document.body.dataset.inspector = "ran";
  const other = "http://other.test:" + location.port;
  const result = {};
  for (const [name, tag, path] of [["script", "script", "/other.js"], ["image", "img", "/other.png"]]) {
    const element = document.createElement(tag);
    const settle = (outcome) => () => {
      result[name] = outcome;
      if (Object.keys(result).length === 2) document.body.dataset.other = JSON.stringify(result);
    };
    element.onload = settle("loaded");
    element.onerror = settle("blocked");
    element.src = other + path;
    document.body.append(element);
  }`;
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const BOTH_BLOCKED = { script: "blocked", image: "blocked" };
// Fetches and frames another origin; resolves to the directives violated for it once the frame settled.
const PROBE = `new Promise((done) => {
  const other = "http://other.test:" + location.port;
  const violated = new Set();
  document.addEventListener("securitypolicyviolation", (e) => {
    if (e.blockedURI.startsWith(other)) violated.add(e.effectiveDirective);
  });
  const frame = document.createElement("iframe");
  const framed = new Promise((loaded) => (frame.onload = loaded));
  frame.src = other + "/other.html";
  document.body.append(frame);
  const fetched = fetch(other + "/other.txt", { mode: "no-cors" }).catch(() => undefined);
  Promise.all([framed, fetched]).then(() => setTimeout(() => done([...violated].sort()), 300));
})`;

describe.skipIf(!hasChromium)("the exported artboard in the canvas", () => {
  let scratch: string;
  let browser: Browser;
  let server: Server;
  let origin: string;
  const files = new Map<string, Buffer>();
  const otherOrigin: string[] = [];

  beforeAll(async () => {
    scratch = await mkdtemp(join(tmpdir(), "designit-canvas-"));
    const round = join(scratch, "round");
    const chosen = join(round, "chosen", "one");
    await mkdir(chosen, { recursive: true });
    await writeFile(
      join(round, "bundle.json"),
      JSON.stringify({ brief: { context: { description: "A brief" } } }),
    );
    await writeFile(
      join(round, "session.json"),
      JSON.stringify({ selectedId: "one" }),
    );
    await writeFile(
      join(chosen, "proposal.json"),
      JSON.stringify({ id: "one", name: "One", tradeoff: "Some" }),
    );
    await writeFile(join(chosen, "document.html"), DOCUMENT);
    await writeFile(join(chosen, "tokens.json"), "{}\n");
    await writeFile(join(chosen, "tokens.css"), ":root {}\n");
    const created = await toDesign(
      { from: round, slug: "canvas", root: scratch },
      scratch,
    );
    files.set("exported", await readFile(created.artboard));
    files.set("chosen", await readFile(join(chosen, "document.html")));

    server = createServer((request, response) => {
      const url = new URL(request.url!, "http://local");
      const host = request.headers.host!;
      if (host.startsWith("other.test")) otherOrigin.push(url.pathname);
      const send = (type: string, body: Buffer | string, csp?: string) => {
        response.writeHead(200, {
          "content-type": type,
          ...(csp && { "content-security-policy": csp }),
        });
        response.end(body);
      };
      if (url.pathname === "/inspector.js")
        return send("text/javascript", INSPECTOR);
      if (url.pathname === "/other.js") return send("text/javascript", "");
      if (url.pathname === "/other.png") return send("image/png", PIXEL);
      if (url.pathname === "/other.html")
        return send("text/html", "<!doctype html><title>other</title>");
      if (url.pathname === "/other.txt") return send("text/plain", "other");
      if (url.pathname === "/control")
        return send(
          "text/html",
          `<!doctype html><body><script src="/inspector.js"></script></body>`,
        );
      const file = files.get(url.searchParams.get("file") ?? "");
      if (url.pathname === "/frame" && file) {
        const text = file.toString("utf8");
        const at = text.lastIndexOf("</body>");
        return send(
          "text/html; charset=utf-8",
          `${text.slice(0, at)}<script src="/inspector.js"></script>${text.slice(at)}`,
          url.searchParams.has("header")
            ? `sandbox allow-scripts; default-src 'self' http://${host} 'unsafe-inline' data: blob:; connect-src 'none'; base-uri 'none'; form-action 'none'`
            : undefined,
        );
      }
      send(
        "text/html",
        `<!doctype html><iframe sandbox="allow-scripts" src="/frame${url.search}"></iframe>`,
      );
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    browser = await chromium.launch({
      args: ["--host-resolver-rules=MAP other.test 127.0.0.1"],
    });
  }, 60_000);

  afterAll(async () => {
    await browser?.close();
    server?.closeAllConnections();
    server?.close();
    if (scratch) await rm(scratch, { recursive: true, force: true });
  });

  async function framed(query: string) {
    const page = await browser.newPage();
    await page.goto(`${origin}/?${query}`, { waitUntil: "load" });
    const frame = page.frames()[1]!;
    await frame.waitForLoadState("load");
    return { page, frame };
  }

  it("can reach the other origin from a page without a policy", async () => {
    const page = await browser.newPage();
    await page.goto(`${origin}/control`, { waitUntil: "load" });
    await page.waitForSelector("body[data-other]");
    expect(
      JSON.parse((await page.getAttribute("body", "data-other"))!),
    ).toEqual({ script: "loaded", image: "loaded" });
    await page.close();
    expect(otherOrigin.sort()).toEqual(["/other.js", "/other.png"]);
    otherOrigin.length = 0;
  }, 30_000);

  it.each([
    ["with the canvas's CSP header", "file=exported&header=1"],
    ["by its own policy alone", "file=exported"],
  ])(
    "runs the external inspector and blocks other origins %s",
    async (_, query) => {
      const { page, frame } = await framed(query);
      await frame.waitForSelector("body[data-other]", {
        state: "attached",
        timeout: 5_000,
      });
      expect(await frame.getAttribute("body", "data-inspector")).toBe("ran");
      expect(
        JSON.parse((await frame.getAttribute("body", "data-other"))!),
      ).toEqual(BOTH_BLOCKED);
      expect(otherOrigin).toEqual([]);
      await page.close();
    },
    30_000,
  );

  it("can frame and fetch the other origin from a page without a policy", async () => {
    const page = await browser.newPage();
    await page.goto(`${origin}/control`, { waitUntil: "load" });
    await page.waitForSelector("body[data-other]");
    otherOrigin.length = 0;
    expect(await page.evaluate(PROBE)).toEqual([]);
    expect(otherOrigin.sort()).toEqual(["/other.html", "/other.txt"]);
    otherOrigin.length = 0;
    await page.close();
  }, 30_000);

  it.each([
    ["with the canvas's CSP header", "file=exported&header=1"],
    ["by its own policy alone", "file=exported"],
  ])(
    "blocks a frame and a fetch of another origin %s",
    async (_, query) => {
      const { page, frame } = await framed(query);
      await frame.waitForSelector("body[data-other]", {
        state: "attached",
        timeout: 5_000,
      });
      otherOrigin.length = 0;
      expect(await frame.evaluate(PROBE)).toEqual(["connect-src", "frame-src"]);
      expect(otherOrigin).toEqual([]);
      await page.close();
    },
    30_000,
  );

  it("keeps the inspector out of the chosen document", async () => {
    const { page, frame } = await framed("file=chosen&header=1");
    expect(await frame.textContent("h1")).toBe("Home");
    expect(await frame.getAttribute("body", "data-inspector")).toBeNull();
    await page.close();
  }, 30_000);
});
