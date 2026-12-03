import { expect, test, type Page } from "@playwright/test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FREE_DOCUMENT_CSP, injectFreeCsp } from "../../server/free-document";

/**
 * Real-browser check of the composed free document: the injected CSP meta must
 * be the first element of the parsed <head> (not merely the first text in the
 * source) and the policy must actually block network access, for every prelude
 * variant the contract accepts. Documents come from the session's public route.
 */
test.use({ screenshot: "off", trace: "off", video: "off" });

const bundleText = await readFile(
  "design/generated/shared-workshop/bundle.json",
  "utf8",
);
const png = await readFile("tests/fixtures/free-assets/pixel.png");
const bundle = JSON.parse(bundleText);

const EXTERNAL = "https://example.invalid/probe";
// Reports, from inside the sandboxed frame, what the parser built and which
// requests the policy refused. Runs at the end of <body> in every variant.
const probe = (variant: string) =>
  `<script>
const seen = [];
document.addEventListener("securitypolicyviolation", (e) => seen.push(e.effectiveDirective));
addEventListener("load", () => {
  const first = document.head && document.head.firstElementChild;
  const picture = document.querySelector("img[data-local]");
  const report = () =>
    parent.postMessage(
      {
        variant: ${JSON.stringify(variant)},
        first: first && {
          tag: first.tagName,
          httpEquiv: first.getAttribute("http-equiv"),
          content: first.getAttribute("content"),
        },
        compat: document.compatMode,
        localLoaded: picture ? picture.naturalWidth > 0 : null,
        seen,
      },
      "*",
    );
  const img = new Image();
  img.onerror = () => setTimeout(report, 100);
  img.src = ${JSON.stringify(EXTERNAL + ".png")};
  fetch(${JSON.stringify(EXTERNAL)}).catch(() => {});
});
</script>`;

const page_ = (variant: string, prelude: string, body: string) =>
  `${prelude}${body}${probe(variant)}</body></html>`;
const variants: { name: string; document: string; assets?: boolean }[] = [
  {
    name: "plain",
    assets: true,
    document: page_(
      "plain",
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>t</title></head><body>',
      '<img data-local src="asset:pixel" alt="">',
    ),
  },
  {
    name: "bom",
    document: page_(
      "bom",
      "\uFEFF<!doctype html><html><head><title>t</title></head><body>",
      "<p>x</p>",
    ),
  },
  {
    name: "ascii-whitespace",
    document: page_(
      "ascii-whitespace",
      " \t\n\f\r<!doctype html>\n<html><head><title>t</title></head><body>",
      "<p>x</p>",
    ),
  },
  {
    name: "bom-then-whitespace",
    document: page_(
      "bom-then-whitespace",
      "\uFEFF \n<!DocType HtMl><HTML><HEAD><title>t</title></HEAD><BODY>",
      "<p>x</p>",
    ),
  },
  {
    name: "no-head",
    document: page_(
      "no-head",
      "<!doctype html><html><body>",
      "<p>no head element</p>",
    ),
  },
  {
    name: "html-attributes",
    document: page_(
      "html-attributes",
      '<!doctype html><html lang="en" data-x="<head>" class=a><body>',
      "<p>x</p>",
    ),
  },
  {
    name: "head-in-comment",
    document: page_(
      "head-in-comment",
      "<!doctype html><!-- <head><meta> --><html><!-- <head> --><body>",
      "<p>x</p>",
    ),
  },
  {
    name: "inert-script-before-head",
    document: page_(
      "inert-script-before-head",
      '<!doctype html><html><script type="text/plain">1</script><head><title>t</title></head><body>',
      "<p>x</p>",
    ),
  },
  {
    name: "text-before-head",
    document: page_(
      "text-before-head",
      "<!doctype html>hello <head><title>t</title></head><body>",
      "<p>x</p>",
    ),
  },
];
expect(variants.length).toBeLessThanOrEqual(bundle.proposals.length);

interface Report {
  variant: string;
  first: {
    tag: string;
    httpEquiv: string | null;
    content: string | null;
  } | null;
  compat: string;
  localLoaded: boolean | null;
  seen: string[];
}

/** Loads `html` as an iframe srcdoc with the sandbox the renderer must use. */
async function render(page: Page, html: string): Promise<Report> {
  return page.evaluate(
    (srcdoc) =>
      new Promise<Report>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error("no report from the frame")),
          10_000,
        );
        addEventListener("message", (event) => {
          clearTimeout(timer);
          resolve(event.data as Report);
        });
        const frame = document.createElement("iframe");
        frame.setAttribute("sandbox", "allow-scripts");
        frame.srcdoc = srcdoc;
        document.body.append(frame);
      }),
    html,
  );
}

test("composed free documents place the CSP first in the parsed head and block the network", async ({
  page,
}) => {
  const assets = await mkdtemp(join(tmpdir(), "free-doc-e2e-"));
  const data = structuredClone(bundle);
  variants.forEach((variant, index) => {
    data.proposals[index].free = {
      document: variant.document,
      assets: variant.assets
        ? [
            {
              id: "pixel",
              mediaType: "image/png",
              provenance: "provided",
              decorative: true,
              bytes: png.byteLength,
            },
          ]
        : [],
    };
  });
  await mkdir(join(assets, data.proposals[0].id), { recursive: true });
  await writeFile(join(assets, data.proposals[0].id, "pixel"), png);
  const child = spawn(
    "./node_modules/.bin/tsx",
    ["scripts/agent-visual-session.ts", "serve", "--assets", assets],
    { stdio: "pipe" },
  );
  child.stdin.end(JSON.stringify(data));
  const external: string[] = [];
  try {
    let output = "";
    while (!output.includes("\n")) {
      const [chunk] = await once(child.stdout, "data");
      output += String(chunk);
    }
    const session = JSON.parse(output.split("\n")[0]!);
    const url = new URL(session.previewUrl);
    const headers = { Authorization: `Bearer ${url.hash.slice(1)}` };
    await page.route(/example\.invalid/, (route) => {
      external.push(route.request().url());
      return route.abort();
    });
    await page.goto("about:blank");

    for (const [index, variant] of variants.entries()) {
      const response = await fetch(
        `${url.origin}/__agent_visual/document?id=${data.proposals[index].id}`,
        { headers },
      );
      expect(response.status, variant.name).toBe(200);
      const { document } = await response.json();
      const report = await render(page, document);
      expect(report.variant).toBe(variant.name);
      expect(report.first, `${variant.name}: first element of head`).toEqual({
        tag: "META",
        httpEquiv: "Content-Security-Policy",
        content: FREE_DOCUMENT_CSP,
      });
      expect(report.compat, variant.name).toBe("CSS1Compat");
      // The policy is effective: both the image and the fetch were refused...
      expect(report.seen, variant.name).toEqual(
        expect.arrayContaining(["img-src", "connect-src"]),
      );
      if (variant.assets) expect(report.localLoaded).toBe(true);
    }
    // ...and nothing ever reached the network layer.
    expect(external).toEqual([]);

    // Controls: this harness does detect a missing or misplaced policy.
    const noPolicy = await render(
      page,
      page_("control-no-csp", "<!doctype html><html><body>", "<p>x</p>"),
    );
    expect(noPolicy.seen).toEqual([]);
    expect(external.length).toBeGreaterThan(0);
    const meta = `<meta http-equiv="Content-Security-Policy" content="${FREE_DOCUMENT_CSP}">`;
    for (const prefix of ["\u00A0", " \uFEFF"]) {
      const before = external.length;
      const misplaced = await render(
        page,
        page_(
          "control-misplaced",
          `${prefix}<!doctype html><html><head>${meta}</head><body>`,
          "<p>x</p>",
        ),
      );
      expect(misplaced.first, JSON.stringify(prefix)).toBeNull();
      expect(external.length, JSON.stringify(prefix)).toBeGreaterThan(before);
    }
  } finally {
    child.kill("SIGTERM");
    await once(child, "exit");
    await rm(assets, { recursive: true, force: true });
  }
});

// The document CSP cannot stop a script from navigating its own frame: the
// embedding page's `frame-src` must (docs/agent-visual-session.md).
const NAVIGATION = "https://nav.invalid/nav";
const navigating = injectFreeCsp(
  `<!doctype html><html><body><script>location.href = ${JSON.stringify(NAVIGATION)};</script></body></html>`,
);
const frameSrc = `<meta http-equiv="Content-Security-Policy" content="frame-src about:">`;
for (const [name, policy] of [
  ["a request leaves the frame without the embedding page's frame-src", ""],
  ["no request leaves the frame with the embedding page's frame-src", frameSrc],
] as const)
  test(`frame navigation: ${name}`, async ({ page }) => {
    const requests: string[] = [];
    await page.route("https://parent.test/", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><html><head>${policy}</head><body></body></html>`,
      }),
    );
    await page.route(/nav\.invalid/, (route) => {
      requests.push(route.request().url());
      return route.abort();
    });
    await page.goto("https://parent.test/");
    await page.evaluate((srcdoc) => {
      (window as any).blocked = [];
      document.addEventListener("securitypolicyviolation", (event) =>
        (window as any).blocked.push(event.effectiveDirective),
      );
      const frame = document.createElement("iframe");
      frame.setAttribute("sandbox", "allow-scripts");
      frame.srcdoc = srcdoc;
      document.body.append(frame);
    }, navigating);
    if (policy) {
      await expect
        .poll(() => page.evaluate(() => (window as any).blocked))
        .toContain("frame-src");
      expect(requests).toEqual([]);
    } else await expect.poll(() => requests).toEqual([NAVIGATION]);
  });
