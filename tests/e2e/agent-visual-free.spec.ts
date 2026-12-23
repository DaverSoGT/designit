import { expect, test, type Frame, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FREE_DOCUMENT_CSP } from "../../server/free-document";

/**
 * T3 release gate: the actual Use view of the agent visual session renders the
 * server-composed document in an opaque-origin sandbox, with no access to the
 * tool page or its token and no outbound request of any kind.
 */
test.use({ screenshot: "off", trace: "off", video: "off" });
test.describe.configure({ mode: "serial" });

const read = (path: string) => readFile(path, "utf8");
const bundle = JSON.parse(
  await read("design/generated/shared-workshop/bundle.json"),
);
const fixture = (name: string) => read(`tests/fixtures/free-bundle/${name}`);
const png = await readFile("tests/fixtures/free-assets/pixel.png");
const svg = await readFile("tests/fixtures/free-assets/grain.svg");
const [mainDoc, revisedDoc, brokenDoc, plainDoc] = await Promise.all([
  fixture("free-main.html"),
  fixture("free-revised.html"),
  fixture("free-broken.html"),
  fixture("free-plain.html"),
]);

const FREE = bundle.proposals[0];
const STRUCTURED = bundle.proposals[1];
const BROKEN = bundle.proposals[2];
const PLAIN = bundle.proposals[3];
const MOBILE = bundle.proposals[4];
const EXTERNAL = /blocked\.example/;

const mobileDoc = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Workshop pocket app</title>
<style>
  body { margin: 0; font: 16px/1.5 system-ui, sans-serif; color: #14211d; background: #f3efe4; }
  main { max-width: 390px; margin: auto; padding: 0 20px 96px; }
  h1 { font-size: 1.6rem; }
  li { background: #fff; border: 1px solid #526760; border-radius: 8px; margin: 0 0 12px; padding: 16px; }
  ul { list-style: none; margin: 0; padding: 0; }
  button { font: inherit; padding: 12px 16px; }
  nav { position: fixed; bottom: 0; left: 50%; transform: translateX(-50%); width: 100%; max-width: 390px; display: flex; background: #fff; border-top: 1px solid #526760; }
  nav a { flex: 1; text-align: center; padding: 18px 0; color: #004f45; }
  nav a[aria-current] { font-weight: 700; background: #e2ece7; }
</style>
</head>
<body>
<main aria-label="Pocket app">
  <h1>Workshop pocket app</h1>
  <section id="home">
    <h2>Today</h2>
    <p>Two benches are free this afternoon.</p>
  </section>
  <section id="saved" hidden>
    <h2>Saved seats</h2>
    <button type="button">Add a seat</button>
    <p role="status">0 seats</p>
    <ul></ul>
  </section>
  <nav aria-label="Views">
    <a href="#/" aria-current="page">Home</a>
    <a href="#/saved">Saved</a>
  </nav>
</main>
<script>
  const list = document.querySelector("ul");
  for (let n = 1; n <= 14; n++) list.insertAdjacentHTML("beforeend", "<li>Bench " + n + "</li>");
  let seats = 0;
  document.querySelector("button").addEventListener("click", () => {
    document.querySelector("[role=status]").textContent = ++seats + " seats";
  });
  for (const link of document.querySelectorAll("nav a"))
    link.addEventListener("click", (event) => {
      event.preventDefault();
      const saved = link.getAttribute("href") === "#/saved";
      document.querySelector("#home").hidden = saved;
      document.querySelector("#saved").hidden = !saved;
      for (const other of document.querySelectorAll("nav a")) other.removeAttribute("aria-current");
      link.setAttribute("aria-current", "page");
    });
</script>
</body>
</html>`;

const assetManifest = [
  {
    id: "hero",
    mediaType: "image/png",
    provenance: "provided",
    alt: "A single bright pixel standing in for the workshop photo",
    bytes: png.byteLength,
  },
  {
    id: "grain",
    mediaType: "image/svg+xml",
    provenance: "generated-code",
    decorative: true,
    bytes: svg.byteLength,
  },
];
const sessionBundle = structuredClone(bundle);
sessionBundle.proposals[0].free = { document: mainDoc, assets: assetManifest };
sessionBundle.proposals[2].free = {
  document: brokenDoc,
  assets: [
    {
      id: "ghost",
      mediaType: "image/png",
      provenance: "provided",
      alt: "Missing file",
      bytes: 70,
    },
  ],
};
sessionBundle.proposals[3].free = { document: plainDoc, assets: [] };
sessionBundle.proposals[4].free = {
  surface: "mobile",
  views: [
    { id: "home", name: "Home", route: "/" },
    { id: "saved", name: "Saved", route: "/saved" },
  ],
  document: mobileDoc,
  assets: [],
};

let child: ChildProcess;
let assets: string;
let session: { previewUrl: string; agentEndpoint: string; agentToken: string };
let origin: string;
let token: string;
const shots = join(tmpdir(), "t3-screenshots");

test.beforeAll(async () => {
  assets = await mkdtemp(join(tmpdir(), "agent-visual-free-"));
  await mkdir(join(assets, FREE.id), { recursive: true });
  await writeFile(join(assets, FREE.id, "hero"), png);
  await writeFile(join(assets, FREE.id, "grain"), svg);
  // BROKEN has a manifest entry whose file is deliberately missing.
  await mkdir(join(assets, BROKEN.id), { recursive: true });
  await mkdir(shots, { recursive: true });
  child = spawn(
    "./node_modules/.bin/tsx",
    ["scripts/agent-visual-session.ts", "serve", "--assets", assets],
    { stdio: "pipe" },
  );
  child.stdin!.end(JSON.stringify(sessionBundle));
  let output = "";
  while (!output.includes("\n")) {
    const [chunk] = await once(child.stdout!, "data");
    output += String(chunk);
  }
  session = JSON.parse(output.split("\n")[0]!);
  const url = new URL(session.previewUrl);
  origin = url.origin;
  token = url.hash.slice(1);
});
test.afterAll(async () => {
  child.kill("SIGTERM");
  await once(child, "close");
  await rm(assets, { recursive: true, force: true });
});

const iframe = (page: Page) => page.locator("iframe.av-free-frame");
async function open(page: Page) {
  await page.goto(session.previewUrl);
  await expect(
    page.getByRole("heading", { name: "Visual proposals" }),
  ).toBeVisible();
}
async function frameOf(page: Page): Promise<Frame> {
  const handle = await iframe(page).elementHandle();
  const frame = await handle!.contentFrame();
  if (!frame) throw new Error("no frame");
  return frame;
}
const card = (page: Page, index: number) =>
  page.locator(".aw-cards button").nth(index);

test("the Use view renders the composed document in an opaque-origin sandbox", async ({
  page,
}) => {
  const documentRequests: { url: string; authorization?: string }[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/__agent_visual/document"))
      documentRequests.push({
        url: request.url(),
        authorization: request.headers().authorization,
      });
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await open(page);
  await expect(
    page.getByRole("heading", { name: /Previewing:/ }),
  ).toContainText(FREE.name);
  await expect(iframe(page)).toHaveCount(1);
  await expect(iframe(page)).toHaveAttribute("sandbox", "allow-scripts");
  await expect(iframe(page)).toHaveAttribute(
    "title",
    `${FREE.name} — vista libre`,
  );
  const attributes = await iframe(page).evaluate((element) => ({
    names: element.getAttributeNames().sort(),
    srcdoc: element.getAttribute("srcdoc")!,
    sandbox: [...(element as HTMLIFrameElement).sandbox],
  }));
  expect(attributes.sandbox).toEqual(["allow-scripts"]);
  // No src: nothing but the composed document goes in, and never the token.
  expect(attributes.names).not.toContain("src");
  expect(attributes.srcdoc).toContain(
    `<meta http-equiv="Content-Security-Policy" content="${FREE_DOCUMENT_CSP}">`,
  );
  expect(attributes.srcdoc).not.toContain(token);
  expect(attributes.srcdoc).not.toContain("asset:");
  expect(attributes.srcdoc).toContain("data:image/png;base64,");
  // The capability travels only as a header, never in a URL.
  expect(documentRequests).toHaveLength(1);
  expect(documentRequests[0]!.authorization).toBe(`Bearer ${token}`);
  expect(documentRequests[0]!.url).toBe(
    `${origin}/__agent_visual/document?id=${FREE.id}`,
  );

  const hero = page.frameLocator("iframe.av-free-frame").locator("#hero");
  await expect(hero).toBeVisible();
  expect(
    await hero.evaluate((image: HTMLImageElement) => ({
      loaded: image.complete && image.naturalWidth > 0,
      source: image.currentSrc.slice(0, 22),
    })),
  ).toEqual({ loaded: true, source: "data:image/png;base64," });
  const frame = await frameOf(page);
  expect(frame.url()).toBe("about:srcdoc");
  // Scripts run inside the frame (interaction works).
  await frame.getByRole("button", { name: "Hold me a seat" }).click();
  await expect(frame.getByRole("status")).toHaveText(
    "Seat held (practice only).",
  );

  // Layout at both widths: the frame fills the preview, scrolls by itself.
  for (const [width, height] of [
    [1280, 900],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await iframe(page).scrollIntoViewIfNeeded();
    const box = await iframe(page).evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const parent = element.parentElement!.getBoundingClientRect();
      return {
        width: rect.width,
        parentWidth: parent.width,
        height: rect.height,
        pageOverflow:
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      };
    });
    expect(Math.abs(box.width - box.parentWidth)).toBeLessThan(1);
    expect(box.height).toBeCloseTo(Math.min(height * 0.8, 900), 0);
    expect(box.pageOverflow).toBeLessThanOrEqual(0);
    await page.screenshot({
      path: join(shots, `use-view-free-${width}.png`),
      fullPage: false,
    });
  }
});

test("the frame cannot reach the tool page, its token or storage, and nothing leaves it", async ({
  page,
  context,
}) => {
  const external: string[] = [];
  const popups: string[] = [];
  await page.route(EXTERNAL, (route) => {
    external.push(route.request().url());
    return route.abort();
  });
  context.on("page", (opened) => popups.push(opened.url()));
  await page.addInitScript(() => {
    (window as unknown as { blocked: string[] }).blocked = [];
    document.addEventListener("securitypolicyviolation", (event) =>
      (window as unknown as { blocked: string[] }).blocked.push(
        event.effectiveDirective,
      ),
    );
  });
  await open(page);
  // The capability left the address bar before any frame existed.
  expect(page.url()).toBe(`${origin}/?agentVisual=1`);
  await expect(iframe(page)).toBeVisible();
  const frame = await frameOf(page);
  await expect
    .poll(() => frame.evaluate(() => (window as any).__probe?.done))
    .toBe(true);
  const probe = await frame.evaluate(() => (window as any).__probe);
  const failed = (name: string) => probe.results[name];
  expect(failed("origin")).toEqual({ ok: true, value: "null" });
  for (const name of [
    "parentDocument",
    "parentHref",
    "parentHash",
    "topHref",
    "cookie",
    "localStorage",
    "sessionStorage",
    "topNavigation",
  ])
    expect(failed(name), name).toEqual({ ok: false, error: "SecurityError" });
  // No popup: sandbox without allow-popups makes window.open return null.
  expect(failed("windowOpen")).toEqual({ ok: true, value: "null" });
  expect(failed("fetch")).toMatchObject({ ok: false });
  expect(probe.violations).toEqual(
    expect.arrayContaining(["img-src", "connect-src"]),
  );
  // Nothing the frame read or wrote contains the capability.
  expect(JSON.stringify(probe)).not.toContain(token);
  // Self-navigation (last, it may replace the document with an error page) is
  // refused by the embedding page's frame-src policy before any request.
  await frame.evaluate(() => (window as any).__selfNavigate());
  await expect
    .poll(() => page.evaluate(() => (window as any).blocked))
    .toContain("frame-src");
  expect(frame.url()).not.toContain("blocked.example");
  await page.waitForTimeout(500);
  expect(external).toEqual([]);
  expect(popups).toEqual([]);
  // The tool's own storage holds only the tab's capability, nothing the free
  // document wrote; no cookie, no local storage.
  expect(
    await page.evaluate(() => ({
      cookie: document.cookie,
      local: localStorage.length,
      session: Object.keys(sessionStorage),
    })),
  ).toEqual({ cookie: "", local: 0, session: ["agentVisualToken"] });

  // The embedding page itself carries the policy, as a response header.
  const html = await page.request.get(origin + "/", {
    headers: { Accept: "text/html" },
  });
  expect(html.headers()["content-security-policy"]).toBe("frame-src about:");
});

test("the frame cannot read the capability from its base URL, location or anything else it can see", async ({
  page,
}) => {
  await open(page);
  await expect(iframe(page)).toBeVisible();
  const frame = await frameOf(page);
  await expect
    .poll(() => frame.evaluate(() => (window as any).__probe?.done))
    .toBe(true);
  const { readable } = await frame.evaluate(() => (window as any).__probe);
  // srcdoc frames inherit the embedder's URL as base URL: it is the bare page.
  expect(readable.baseURI).toBe(`${origin}/?agentVisual=1`);
  expect(readable.base).toBe("");
  expect(readable.hash).toBe("");
  expect(readable.href).toBe("about:srcdoc");
  expect(readable.URL).toBe("about:srcdoc");
  const everything = JSON.stringify(readable);
  expect(everything).not.toContain(token);
  expect(everything).not.toContain(encodeURIComponent(token));
  expect(Object.keys(readable).some((key) => key.startsWith("scan:"))).toBe(
    true,
  );
  // The composed document and the frame's own DOM never carried it either.
  expect(
    await frame.evaluate(() => document.documentElement.outerHTML),
  ).not.toContain(token);
  expect(await iframe(page).getAttribute("srcdoc")).not.toContain(token);
  // The preview link's fragment is gone from the address bar and from history.
  expect(page.url()).toBe(`${origin}/?agentVisual=1`);
  expect(new URL(page.url()).search).toBe("?agentVisual=1");
  expect(
    await page.evaluate(() => [location.hash, String(history.state)]),
  ).toEqual(["", "null"]);
});

test("reloading keeps working from the tab's storage, and the shared link still opens in a new tab", async ({
  page,
  context,
}) => {
  await open(page);
  await expect(iframe(page)).toBeVisible();
  expect(page.url()).toBe(`${origin}/?agentVisual=1`);
  await page.reload();
  expect(page.url()).toBe(`${origin}/?agentVisual=1`);
  await expect(
    page.getByRole("heading", { name: "Visual proposals" }),
  ).toBeVisible();
  await expect(page.getByRole("status").first()).not.toContainText(
    "Session unavailable",
  );
  await expect(iframe(page)).toBeVisible();
  await expect(
    page.frameLocator("iframe.av-free-frame").locator("#hero"),
  ).toBeVisible();
  const reloaded = await frameOf(page);
  await expect
    .poll(() => reloaded.evaluate(() => (window as any).__probe?.done))
    .toBe(true);
  expect(
    JSON.stringify(await reloaded.evaluate(() => (window as any).__probe)),
  ).not.toContain(token);
  // The original link, opened in a new tab, works and is stripped as well.
  const other = await context.newPage();
  await other.goto(session.previewUrl);
  await expect(other.locator("iframe.av-free-frame")).toBeVisible();
  await expect(
    other.frameLocator("iframe.av-free-frame").locator("#hero"),
  ).toBeVisible();
  expect(other.url()).toBe(`${origin}/?agentVisual=1`);
  // A tab that never had the link (no fragment, no storage) has no capability.
  const bare = await context.newPage();
  await bare.goto(`${origin}/?agentVisual=1`);
  await expect(bare.getByRole("status").first()).toContainText(
    "Session unavailable or expired",
  );
  await expect(bare.locator("iframe")).toHaveCount(0);
});

/** What a freshly created free frame can read about the page that embeds it. */
async function frameView(page: Page) {
  const frame = await frameOf(page);
  return frame.evaluate(() => ({
    baseURI: document.baseURI,
    href: location.href,
    html: document.documentElement.outerHTML,
  }));
}
const parentUrl = (page: Page) =>
  page.evaluate(() => ({ href: location.href, hash: location.hash }));

test("reopening the shared link in the mounted tab never leaves the capability in the parent URL or in a new frame", async ({
  page,
}) => {
  await open(page);
  await expect(iframe(page)).toBeVisible();
  await page.getByRole("button", { name: "Review view" }).click();
  await expect(iframe(page)).toHaveCount(0);
  // Fragment-only navigation back to the original shared URL, in the same tab.
  await page.goto(session.previewUrl);
  await expect
    .poll(() => parentUrl(page))
    .toEqual({
      href: `${origin}/?agentVisual=1`,
      hash: "",
    });
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.getByRole("button", { name: "Use view" }).click();
  await expect(iframe(page)).toBeVisible();
  expect(await parentUrl(page)).toEqual({
    href: `${origin}/?agentVisual=1`,
    hash: "",
  });
  expect(page.url()).not.toContain(token);
  const view = await frameView(page);
  expect(view.baseURI).toBe(`${origin}/?agentVisual=1`);
  expect(view.href).toBe("about:srcdoc");
  expect(JSON.stringify(view)).not.toContain(token);
  expect(await iframe(page).getAttribute("srcdoc")).not.toContain(token);
  // The session still works with the held token.
  await expect(page.getByRole("status").first()).not.toContainText(
    "Session unavailable",
  );
});

test("every way the fragment can re-enter scrubs it, even when a different token is opened", async ({
  page,
}) => {
  await open(page);
  await expect(iframe(page)).toBeVisible();
  const clean = { href: `${origin}/?agentVisual=1`, hash: "" };
  // History navigation back to an entry that carried the fragment.
  await page.goto(session.previewUrl);
  await expect.poll(() => parentUrl(page)).toEqual(clean);
  await page.evaluate(() => history.back());
  await page.evaluate(() => history.forward());
  await expect.poll(() => parentUrl(page)).toEqual(clean);
  // A fragment appearing while the tab is hidden and shown again.
  await page.evaluate(() => {
    history.pushState(null, "", "/?agentVisual=1");
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "visible",
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => parentUrl(page)).toEqual(clean);
  // A different token (the newest link wins): the fragment is scrubbed, the old
  // capability is replaced, the rejected session is reported, and no frame
  // that could see the new fragment is ever created.
  const other = "different-token_123";
  await page.getByRole("button", { name: "Review view" }).click();
  await page.goto(`${origin}/?agentVisual=1#${other}`);
  await expect.poll(() => parentUrl(page)).toEqual(clean);
  await expect(page.getByRole("status").first()).toContainText(
    "Session unavailable or expired",
  );
  expect(
    await page.evaluate(() => sessionStorage.getItem("agentVisualToken")),
  ).toBe(other);
  await page.getByRole("button", { name: "Use view" }).click();
  await expect(page.locator(".av-free-error")).toBeVisible();
  await expect(iframe(page)).toHaveCount(0);
  expect(page.url()).not.toContain(other);
  // Reopening the real link recovers the session and the frame.
  await page.goto(session.previewUrl);
  await expect.poll(() => parentUrl(page)).toEqual(clean);
  await page.getByRole("button", { name: "Review view" }).click();
  await page.getByRole("button", { name: "Use view" }).click();
  await expect(iframe(page)).toBeVisible();
  expect(JSON.stringify(await frameView(page))).not.toContain(token);
  expect(
    await page.evaluate(() => sessionStorage.getItem("agentVisualToken")),
  ).toBe(token);
});

test("controls: the harness would catch a request, a frame request and a navigation", async ({
  page,
}) => {
  const external: string[] = [];
  await page.route(EXTERNAL, (route) => {
    external.push(route.request().url());
    return route.abort();
  });
  await page.route("https://parent.test/", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><html><body></body></html>",
    }),
  );
  await page.goto("https://parent.test/");
  // 1. Plain request from the page.
  await page.evaluate(() => {
    new Image().src = "https://blocked.example/control-page.png";
  });
  await expect.poll(() => external.length).toBe(1);
  // 2. Request from a sandboxed frame whose document has no CSP.
  await page.evaluate(() => {
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.srcdoc =
      '<!doctype html><img src="https://blocked.example/control-frame.png">';
    document.body.append(frame);
  });
  await expect.poll(() => external.length).toBe(2);
  // 3. Self-navigation of a sandboxed frame when the embedder has no frame-src.
  await page.evaluate(() => {
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.srcdoc =
      '<!doctype html><script>location.href="https://blocked.example/control-nav"</script>';
    document.body.append(frame);
  });
  await expect.poll(() => external.length).toBe(3);
  expect(external.map((url) => new URL(url).pathname)).toEqual([
    "/control-page.png",
    "/control-frame.png",
    "/control-nav",
  ]);
  // 4. The base-URL probe does see a fragment left in the embedder's URL.
  await page.goto("https://parent.test/#leaked-capability");
  const base = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const frame = document.createElement("iframe");
        frame.setAttribute("sandbox", "allow-scripts");
        frame.srcdoc =
          "<!doctype html><script>parent.postMessage(document.baseURI, '*')</script>";
        addEventListener("message", (event) => resolve(String(event.data)));
        document.body.append(frame);
      }),
  );
  expect(base).toContain("#leaked-capability");
});

test("the ordinary Studio dev server does not carry the session's embedder policy", async ({
  request,
}) => {
  const response = await request.get("/", { headers: { Accept: "text/html" } });
  expect(response.status()).toBe(200);
  expect(response.headers()["content-security-policy"]).toBeUndefined();
});

test("Review view and structured proposals stay on the escaped preview", async ({
  page,
}) => {
  await open(page);
  await expect(iframe(page)).toHaveCount(1);
  await page.getByRole("button", { name: "Review view" }).click();
  await expect(iframe(page)).toHaveCount(0);
  const preview = page.locator(".adaptive-preview");
  await expect(preview).toHaveCount(1);
  // Rationale and decisions come from the structured spec.
  await expect(preview).toContainText(FREE.decisions[0].rationale);
  await expect(page.locator(".aw-cards")).toContainText(FREE.rationale);
  await expect(
    page.getByText(
      "The free version of this proposal appears in the Use view.",
    ),
  ).toBeVisible();
  await page.getByRole("button", { name: "Use view" }).click();
  await expect(iframe(page)).toHaveCount(1);
  await card(page, 1).click();
  await expect(iframe(page)).toHaveCount(0);
  await expect(page.locator(".adaptive-preview")).toHaveCount(1);
  await expect(
    page.getByRole("heading", { name: `Previewing: ${STRUCTURED.name}` }),
  ).toBeVisible();
  await expect(page.locator(".av-free-note")).toHaveCount(0);
  await card(page, 0).click();
  await expect(iframe(page)).toHaveCount(1);
});

test("a document that cannot be composed shows a message and the structured preview", async ({
  page,
}) => {
  await open(page);
  await card(page, 2).click();
  const error = page.locator(".av-free-error");
  await expect(error).toBeVisible();
  await expect(error).toContainText("one of its images or files has a problem");
  await expect(error).toContainText("Showing the structured version instead.");
  // Plain language: no status code, route or file name leaks into the message.
  await expect(error).not.toContainText(/422|ghost|__agent_visual|asset/i);
  await expect(iframe(page)).toHaveCount(0);
  await expect(page.locator(".adaptive-preview")).toHaveCount(1);
  await expect(page.locator(".adaptive-preview")).toBeVisible();

  // Other failures of the route get their own clear message too.
  for (const [status, text] of [
    [404, "not available in the session"],
    [413, "too large"],
    [500, "could not be loaded"],
  ] as const) {
    await page.route(`**/__agent_visual/document?id=${PLAIN.id}`, (route) =>
      route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify({ error: "server detail must not be shown" }),
      }),
    );
    await card(page, 3).click();
    await expect(page.locator(".av-free-error")).toContainText(text);
    await expect(page.locator(".av-free-error")).not.toContainText(
      "server detail",
    );
    await expect(iframe(page)).toHaveCount(0);
    await expect(page.locator(".adaptive-preview")).toHaveCount(1);
    await page.unroute(`**/__agent_visual/document?id=${PLAIN.id}`);
    await card(page, 0).click();
    await expect(iframe(page)).toHaveCount(1);
  }
  // Unmocked, the same proposal renders.
  await card(page, 3).click();
  await expect(
    page.frameLocator("iframe.av-free-frame").getByRole("heading"),
  ).toHaveText("Plain free version");
});

const measure = (page: Page) =>
  iframe(page).evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const wrapper = element.parentElement!.getBoundingClientRect();
    const stage = element.parentElement!.parentElement!.getBoundingClientRect();
    return {
      width: rect.width,
      height: rect.height,
      wrapperWidth: wrapper.width,
      wrapperHeight: wrapper.height,
      left: wrapper.left - stage.left,
      right: stage.right - wrapper.right,
      stageWidth: stage.width,
      frameBorder: getComputedStyle(element).borderTopWidth,
      wrapperBorder: parseFloat(
        getComputedStyle(element.parentElement!).borderTopWidth,
      ),
      pageOverflow:
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    };
  });
const inner = async (page: Page) =>
  (await frameOf(page)).evaluate(() => [innerWidth, innerHeight]);
/** Screenshot of the controls and frame, for a person to look at. */
async function snap(page: Page, name: string) {
  await page
    .getByRole("group", { name: "Preview view" })
    .evaluate((element) => element.scrollIntoView({ block: "start" }));
  // The frame repaints a moment after a resize.
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(shots, `${name}.png`) });
}

test("a mobile proposal opens in a 390x844 phone frame that fits the window, and toggles to full width without reloading", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await open(page);
  // Not a mobile proposal: no frame-size control, today's frame.
  await expect(iframe(page)).toHaveCount(1);
  const sizes = page.getByRole("group", { name: "Frame size" });
  await expect(sizes).toHaveCount(0);
  await expect(page.locator(".av-phone")).toHaveCount(0);

  await card(page, 4).click();
  await expect(
    page.getByRole("heading", { name: `Previewing: ${MOBILE.name}` }),
  ).toBeVisible();
  const phone = sizes.getByRole("button", { name: "Phone frame" });
  const full = sizes.getByRole("button", { name: "Full width" });
  await expect(phone).toHaveAttribute("aria-pressed", "true");
  await expect(full).toHaveAttribute("aria-pressed", "false");
  await expect(iframe(page)).toHaveAttribute("sandbox", "allow-scripts");
  await expect(iframe(page)).toHaveAttribute("referrerpolicy", "no-referrer");
  expect(await inner(page)).toEqual([390, 844]);
  const caption = page.locator(".av-free-caption");

  // Phone and controls fit the window together; full size only when there is
  // room, and never below half size for height: there the page scrolls.
  for (const [width, height, least, most] of [
    [1280, 1100, 1, 1],
    [1280, 900, 0.9, 0.95],
    [1280, 720, 0.69, 0.75],
    [844, 390, 0.5, 0.5],
    [390, 844, 0.7, 0.79],
  ] as const) {
    await page.setViewportSize({ width, height });
    const scaleNow = async () => (await measure(page)).width / 390;
    await expect.poll(scaleNow).toBeGreaterThanOrEqual(least - 0.001);
    await expect.poll(scaleNow).toBeLessThanOrEqual(most + 0.001);
    await snap(page, `phone-${width}x${height}`);
    const box = await measure(page);
    const scale = box.width / 390;
    await expect(caption).toContainText("390 × 844");
    if (scale === 1) await expect(caption).not.toContainText("%");
    else
      await expect(caption).toContainText(
        `shown at ${Math.floor(scale * 100)}%`,
      );
    expect(box.height / 844).toBeCloseTo(scale, 3);
    // The wrapper takes the scaled size (plus its own border) and is centred.
    expect(box.frameBorder).toBe("0px");
    expect(box.wrapperBorder).toBeGreaterThan(0);
    expect(box.wrapperWidth - 2 * box.wrapperBorder).toBeCloseTo(box.width, 0);
    expect(box.wrapperHeight - 2 * box.wrapperBorder).toBeCloseTo(
      box.height,
      0,
    );
    expect(box.wrapperWidth).toBeLessThanOrEqual(box.stageWidth + 0.5);
    expect(Math.abs(box.left - box.right)).toBeLessThan(1);
    expect(box.pageOverflow).toBeLessThanOrEqual(0);
    // From the top of the controls to the foot of the phone.
    const top = await page
      .getByRole("group", { name: "Preview view" })
      .evaluate((node) => node.getBoundingClientRect().top);
    const bottom = await page
      .locator(".av-phone")
      .evaluate((node) => node.getBoundingClientRect().bottom);
    if (height === 390) expect(bottom - top).toBeGreaterThan(height);
    else expect(bottom - top).toBeLessThanOrEqual(height);
    // The case asked for: controls scrolled to the top, whole phone visible.
    if (height === 900) {
      expect(Math.abs(top)).toBeLessThan(1);
      expect(bottom).toBeLessThanOrEqual(height);
    }
    // Scaling never changes what the document sees.
    expect(await inner(page)).toEqual([390, 844]);
  }

  // Use the document: second view, a change of state, and its own scroll.
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect
    .poll(async () => (await measure(page)).width)
    .toBeGreaterThan(350);
  const fitted = (await measure(page)).width;
  const app = page.frameLocator("iframe.av-free-frame");
  // The tab bar sits at the foot of the phone: bring the whole frame on screen.
  await iframe(page).evaluate((node) => node.scrollIntoView({ block: "end" }));
  await app.getByRole("link", { name: "Saved" }).click();
  await app.getByRole("button", { name: "Add a seat" }).click();
  await iframe(page).hover();
  await page.mouse.wheel(0, 300);
  const frame = await frameOf(page);
  await expect.poll(() => frame.evaluate(() => scrollY)).toBeGreaterThan(0);
  const scrolled = await frame.evaluate(() => {
    (window as any).__kept = true;
    return scrollY;
  });
  const element = await iframe(page).elementHandle();
  await element!.evaluate((node) => node.setAttribute("data-kept", "1"));
  const kept = async () => {
    await expect(iframe(page)).toHaveAttribute("data-kept", "1");
    expect(
      await frame.evaluate(() => [(window as any).__kept, scrollY]),
    ).toEqual([true, scrolled]);
    await expect(
      app.getByRole("heading", { name: "Saved seats" }),
    ).toBeVisible();
    await expect(app.getByRole("status")).toHaveText("1 seats");
  };

  // Keyboard toggle: Tab between the two buttons, Space and Enter press them.
  await phone.focus();
  await page.keyboard.press("Tab");
  await expect(full).toBeFocused();
  expect(
    await full.evaluate((node) => getComputedStyle(node).outlineStyle),
  ).toBe("solid");
  await page.keyboard.press("Space");
  await expect(full).toHaveAttribute("aria-pressed", "true");
  await expect(phone).toHaveAttribute("aria-pressed", "false");
  await expect(full).toBeFocused();
  await kept();
  const wide = await iframe(page).evaluate((node) => ({
    width: node.getBoundingClientRect().width,
    height: node.getBoundingClientRect().height,
    parent: node.parentElement!.getBoundingClientRect().width,
  }));
  expect(Math.abs(wide.width - wide.parent)).toBeLessThan(1);
  expect(wide.height).toBeCloseTo(720, 0);
  await expect(caption).not.toContainText("390");
  for (const [width, height] of [
    [1280, 900],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    expect((await measure(page)).pageOverflow).toBeLessThanOrEqual(0);
    await snap(page, `full-${width}x${height}`);
  }
  await page.setViewportSize({ width: 1280, height: 900 });

  // The pressed state has a shape of its own, on both groups.
  const mark = (name: string) =>
    page
      .getByRole("button", { name, exact: true })
      .evaluate((node) => getComputedStyle(node, "::before").visibility);
  expect(await mark("Full width")).toBe("visible");
  expect(await mark("Phone frame")).toBe("hidden");
  expect(await mark("Use view")).toBe("visible");
  expect(await mark("Review view")).toBe("hidden");

  await phone.focus();
  await page.keyboard.press("Enter");
  await expect(phone).toHaveAttribute("aria-pressed", "true");
  await expect
    .poll(async () => (await measure(page)).width)
    .toBeCloseTo(fitted, 0);
  await kept();

  // The frame keeps its place in the tab order, right after the controls.
  await full.focus();
  await page.keyboard.press("Tab");
  await expect(iframe(page)).toBeFocused();

  for (const pressed of [phone, full]) {
    await pressed.click();
    const axe = await new AxeBuilder({ page })
      .include(".av-free")
      .include(".aw-actions")
      .analyze();
    expect(axe.violations).toEqual([]);
  }

  // The choice survives Review and back, and changing cards.
  await page.getByRole("button", { name: "Review view" }).click();
  await expect(sizes).toHaveCount(0);
  await page.getByRole("button", { name: "Use view" }).click();
  await expect(full).toHaveAttribute("aria-pressed", "true");
  await card(page, 0).click();
  await expect(sizes).toHaveCount(0);
  await card(page, 4).click();
  await expect(full).toHaveAttribute("aria-pressed", "true");
  await expect(iframe(page)).toHaveCount(1);
  await expect(page.locator(".av-phone")).toHaveCount(0);
});

test("axe finds no violations in the Use view of a free proposal", async ({
  page,
}) => {
  await open(page);
  await expect(
    page.frameLocator("iframe.av-free-frame").getByRole("heading"),
  ).toBeVisible();
  const axe = await new AxeBuilder({ page })
    .include(".av-free")
    .include(".aw-cards")
    .analyze();
  expect(axe.violations).toEqual([]);
  // The frame itself was scanned, not just skipped.
  expect(axe.passes.some((rule) => rule.id === "frame-title")).toBe(true);
  expect(
    axe.passes.some((rule) =>
      rule.nodes.some(
        (node) => Array.isArray(node.target) && node.target.length > 1,
      ),
    ),
  ).toBe(true);
});

test("the document is refetched when the version changes", async ({ page }) => {
  let fetches = 0;
  page.on("request", (request) => {
    if (request.url().includes("/__agent_visual/document")) fetches++;
  });
  await open(page);
  await expect(
    page.frameLocator("iframe.av-free-frame").locator("#hero"),
  ).toBeVisible();
  expect(fetches).toBe(1);
  // Choosing increments the version: one more fetch, same content.
  await page.getByRole("button", { name: "Choose this proposal" }).click();
  await expect(page.getByText(`Currently chosen: ${FREE.name}`)).toBeVisible();
  await expect.poll(() => fetches).toBe(2);
  // The agent replaces the selection; a refresh shows the new document.
  const revised = structuredClone(sessionBundle);
  revised.proposals[0].free = { document: revisedDoc, assets: [] };
  const response = await fetch(session.agentEndpoint + "/replace", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.agentToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ id: FREE.id, version: 1, bundle: revised }),
  });
  expect(response.status).toBe(200);
  await page.getByRole("button", { name: "Refresh proposals" }).click();
  await expect(
    page.frameLocator("iframe.av-free-frame").getByRole("heading"),
  ).toHaveText("Revised free version");
  expect(fetches).toBe(3);
});

test("Refresh proposals retries a failed document load and leaves a healthy frame alone", async ({
  page,
}) => {
  let failures = 1;
  let fetches = 0;
  await page.route(`**/__agent_visual/document?id=${FREE.id}`, (route) => {
    fetches++;
    if (failures-- > 0)
      return route.fulfill({ status: 500, body: "transient" });
    return route.continue();
  });
  await open(page);
  await expect(page.locator(".av-free-error")).toContainText(
    "Refresh the proposals to try again",
  );
  await expect(page.locator(".adaptive-preview")).toHaveCount(1);
  await expect(iframe(page)).toHaveCount(0);
  // Same proposal, same view, same session version: only a refresh.
  await page.getByRole("button", { name: "Refresh proposals" }).click();
  await expect(iframe(page)).toHaveCount(1);
  await expect(
    page.frameLocator("iframe.av-free-frame").getByRole("heading"),
  ).toBeVisible();
  await expect(page.locator(".av-free-error")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: `Previewing: ${FREE.name}` }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Use view" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(fetches).toBe(2);
  // A healthy frame is not reloaded by another refresh.
  const frame = await iframe(page).elementHandle();
  await frame!.evaluate((element) => element.setAttribute("data-kept", "1"));
  await page.getByRole("button", { name: "Refresh proposals" }).click();
  await expect(page.getByText("Proposals refreshed.")).toBeVisible();
  await expect(iframe(page)).toHaveAttribute("data-kept", "1");
  expect(fetches).toBe(2);
});
