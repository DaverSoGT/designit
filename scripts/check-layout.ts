import type { Browser } from "playwright-core";
import { basename, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  EMPTY_MIN_HEIGHT_RATIO,
  EMPTY_MIN_WIDTH_RATIO,
  VIEWS,
  checkLayout,
  formatLayoutReport,
  type LayoutMeasurement,
  type LayoutReport,
  type ViewName,
} from "../src/core/layout-quality";
import { composeFreeDocument, resolveAssetsDir } from "../server/free-document";
import { launchChromium } from "../src/cli/chromium";
import { readBounded } from "../server/input";
import {
  importAdaptiveBundle,
  MAX_BUNDLE_BYTES,
} from "../src/studio/adaptive-import";

/**
 * Layout quality check for the free proposals of a bundle. Each document is
 * composed by the session's own composer (assets inlined, CSP injected), loaded
 * in a sandboxed iframe (allow-scripts, opaque origin, host page with
 * frame-src about:) in a fresh Chromium context with every request aborted, at
 * the two Use-view frame widths of src/core/layout-quality.ts. The page is
 * scrolled once so scroll-triggered content appears, then measured in
 * document coordinates. Rules live in src/core/layout-quality.ts. Fully
 * offline: any attempted request or CSP violation is reported in `attempts`.
 */
/** Time for scripts and transitions to settle before measuring. */
export const SETTLE_MS = 400;
/** Wait after each scroll step so reveal-on-scroll scripts can run. */
export const SCROLL_STEP_MS = 60;
/** Upper bound for rendering and measuring one document in one view. */
export const RENDER_TIMEOUT_MS = 30_000;

export interface CheckOutput extends LayoutReport {
  /** Proposals without a free document; not measured. */
  skipped: string[];
  /** Per proposal: requests that reached the network layer or CSP violations (all blocked). */
  attempts: Record<string, string[]>;
}

const host = (view: ViewName) =>
  `<!doctype html><meta http-equiv="Content-Security-Policy" content="frame-src about:"><style>html,body{margin:0;overflow:hidden}iframe{border:0;display:block;width:${VIEWS[view].width}px;height:${VIEWS[view].height}px}</style><iframe sandbox="allow-scripts"></iframe>`;
const CSP_PROBE = `document.addEventListener("securitypolicyviolation", (e) => { (window.__csp = window.__csp || []).push(e.blockedURI + " (" + e.violatedDirective + ")"); });`;
// Finite animations jump to their end state; reveal-on-scroll scripts get one pass over the page.
const PREPARE = `(async () => {
  const s = document.createElement("style");
  s.textContent = "*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition:none!important;scroll-behavior:auto!important}";
  document.head.appendChild(s);
  const h = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
  const step = Math.max(200, innerHeight * 0.8);
  for (let y = 0, n = 0; y < h && n < 80; y += step, n++) { scrollTo(0, y); await new Promise((r) => setTimeout(r, ${SCROLL_STEP_MS})); }
  scrollTo(0, 0);
  await new Promise((r) => setTimeout(r, ${SETTLE_MS}));
})()`;

const MAX_TEXTS = 4000;
const MAX_BLOCKS = 2000;
/** Painted boxes thinner than this (px) are dividers and hairlines, not filler. */
const MIN_BOX_PX = 6;
/** Graphics smaller than this (px) are icons next to text, not blocks. */
const MIN_VISUAL_PX = 24;
// Plain string, not a function: tsx's keepNames helpers do not exist in the page.
const EXTRACT = `(() => {
  const W = innerWidth, H = innerHeight, texts = [], blocks = [];
  const rd = (n) => Math.round(n * 10) / 10;
  const box = (r) => ({ left: rd(r.left + scrollX), top: rd(r.top + scrollY), right: rd(r.right + scrollX), bottom: rd(r.bottom + scrollY) });
  const csOf = new Map();
  const style = (el) => { let c = csOf.get(el); if (!c) { c = getComputedStyle(el); csOf.set(el, c); } return c; };
  const clear = (c) => c === "rgba(0, 0, 0, 0)" || c === "transparent";
  const painted = (cs) => !clear(cs.backgroundColor) || cs.backgroundImage !== "none" || ["Top", "Right", "Bottom", "Left"].some((s) => parseFloat(cs["border" + s + "Width"]) > 0 && cs["border" + s + "Style"] !== "none" && cs["border" + s + "Style"] !== "hidden");
  const shown = (el) => el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  const apart = (a, b) => a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom;
  const hiddenText = (cs, r) => (cs.position === "absolute" || cs.position === "fixed") && ((cs.clip !== "auto" && /rect\\(\\s*(0|1)(px)?[ ,]+(0|1)(px)?[ ,]+(0|1)(px)?[ ,]+(0|1)(px)?\\s*\\)/.test(cs.clip)) || /inset\\((50|100)%/.test(cs.clipPath) || (r.width <= 2 && r.height <= 2 && cs.overflow !== "visible"));

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node && texts.length < MAX_TEXTS; node = walker.nextNode()) {
    const content = node.textContent.replace(/\\s+/g, " ").trim();
    const el = node.parentElement;
    if (!content || !el || !shown(el)) continue;
    let skip = false, container = null, stopped = false, rotated = false, floating = false, scale = 1;
    const clips = [];
    const svg = !!el.closest("svg");
    for (let a = el; a && a !== document.documentElement; a = a.parentElement) {
      const cs = style(a), r = a.getBoundingClientRect();
      if (a.getAttribute("aria-hidden") === "true" || a.hidden || hiddenText(cs, r)) { skip = true; break; }
      if (cs.position === "fixed") floating = true;
      if (!svg && cs.transform !== "none") {
        const m = new DOMMatrix(cs.transform);
        scale *= Math.hypot(m.a, m.b);
        if (Math.abs(m.b) > 0.01 || Math.abs(m.c) > 0.01) rotated = true;
      }
      if (cs.rotate !== "none" && cs.rotate !== undefined) rotated = true;
      if (a === document.body) continue;
      const scrolls = /auto|scroll/.test(cs.overflowX + cs.overflowY), cuts = /hidden|clip/.test(cs.overflowX + cs.overflowY);
      if (scrolls || cuts) clips.push({ rect: box(r), scrolls });
      if (stopped) continue;
      if (scrolls) { stopped = true; }
      else if (cuts || painted(cs)) { container = box(r); stopped = true; }
    }
    if (skip) continue;
    let size = parseFloat(style(el).fontSize);
    if (svg && el.getScreenCTM) {
      const m = el.getScreenCTM();
      if (m) { scale = Math.hypot(m.a, m.b); if (Math.abs(m.b) > 0.01 || Math.abs(m.c) > 0.01) rotated = true; }
    }
    size = rd(size * scale);
    range.selectNodeContents(node);
    for (const cr of range.getClientRects()) {
      if (cr.width < 1 || cr.height < 1) continue;
      let rect = box(cr);
      if (rect.right <= 0 || rect.bottom <= 0) continue;
      if (clips.some((c) => apart(rect, c.rect))) continue;
      for (const c of clips) if (c.scrolls) rect = { left: Math.max(rect.left, c.rect.left), top: Math.max(rect.top, c.rect.top), right: Math.min(rect.right, c.rect.right), bottom: Math.min(rect.bottom, c.rect.bottom) };
      texts.push({ text: content.slice(0, 60), size, rect, ...(container && { container }), ...(rotated && { rotated }), ...(floating && { floating }) });
      if (texts.length >= MAX_TEXTS) break;
    }
  }

  const minW = ${EMPTY_MIN_WIDTH_RATIO} * W, minH = ${EMPTY_MIN_HEIGHT_RATIO} * H;
  for (const el of document.body.querySelectorAll("*")) {
    if (blocks.length >= MAX_BLOCKS) break;
    if (el.parentElement && el.parentElement.closest("svg")) continue;
    if (!shown(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const cs = style(el), tag = el.tagName.toLowerCase(), rect = box(r);
    const decorative = !!el.closest("[aria-hidden='true']");
    if (["img", "video", "canvas", "object", "embed", "svg"].includes(tag)) {
      if (r.width >= MIN_VISUAL_PX && r.height >= MIN_VISUAL_PX && (tag !== "img" || el.naturalWidth > 0))
        blocks.push({ kind: "visual", rect, margin: !decorative && r.width < W * 0.98 });
    } else if (r.width >= MIN_BOX_PX && r.height >= MIN_BOX_PX && painted(cs)) {
      if (/url\\(/.test(cs.backgroundImage) && r.width >= MIN_VISUAL_PX && r.height >= MIN_VISUAL_PX) blocks.push({ kind: "visual", rect, margin: false });
      else if (r.width < minW || r.height < minH) blocks.push({ kind: "box", rect });
    }
  }
  const bottom = Math.max(0, ...texts.map((t) => t.rect.bottom), ...blocks.map((b) => b.rect.bottom));
  return { measurement: { viewport: { width: W, height: H }, pageHeight: Math.max(document.documentElement.scrollHeight, document.body.scrollHeight, bottom), texts, blocks }, csp: window.__csp || [] };
})()`
  .replace(/MAX_TEXTS/g, String(MAX_TEXTS))
  .replace(/MAX_BLOCKS/g, String(MAX_BLOCKS))
  .replace(/MIN_BOX_PX/g, String(MIN_BOX_PX))
  .replace(/MIN_VISUAL_PX/g, String(MIN_VISUAL_PX));

function withTimeout<T>(
  work: Promise<T>,
  ms: number,
  what: string,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${what} did not finish within ${ms / 1000} s`)),
      ms,
    );
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

async function measure(
  browser: Browser,
  document: string,
  view: ViewName,
): Promise<{ measurement: LayoutMeasurement; attempts: string[] }> {
  const context = await browser.newContext({
    viewport: VIEWS[view],
    deviceScaleFactor: 1,
    colorScheme: "light",
    serviceWorkers: "block",
  });
  const attempts = new Set<string>();
  try {
    await context.route("**/*", (route) => {
      attempts.add(route.request().url());
      return route.abort();
    });
    await context.addInitScript(CSP_PROBE);
    const page = await context.newPage();
    page.setDefaultTimeout(RENDER_TIMEOUT_MS);
    await page.setContent(host(view));
    await page.evaluate(
      `new Promise((done) => { const f = document.querySelector("iframe"); f.onload = () => done(); f.srcdoc = ${JSON.stringify(document)}; })`,
    );
    const frame = await (await page
      .locator("iframe")
      .elementHandle())!.contentFrame();
    if (!frame) throw new Error("the document frame did not load");
    await frame.evaluate(PREPARE);
    const { measurement, csp } = (await frame.evaluate(EXTRACT)) as {
      measurement: LayoutMeasurement;
      csp: string[];
    };
    for (const entry of csp) attempts.add(entry);
    return {
      measurement,
      attempts: [...attempts]
        .filter((url) => !/^(data|about):/.test(url))
        .map((url) => url.slice(0, 120)),
    };
  } finally {
    // A script stuck in a loop can block the page; do not wait for it forever.
    await Promise.race([
      context.close().catch(() => undefined),
      new Promise((done) => setTimeout(done, 5_000)),
    ]);
  }
}

/** Composes, renders and measures the free proposals of a bundle. Throws on invalid input, unrenderable documents or a timeout. */
export async function checkBundle(
  input: string,
  options: {
    assetsDir?: string | undefined;
    timeoutMs?: number;
    /** Replaces the default Chromium launch (the CLI passes one that offers to install it). */
    launch?: () => Promise<Browser>;
  } = {},
): Promise<CheckOutput> {
  const bundle = importAdaptiveBundle(input);
  const assetsRoot = options.assetsDir
    ? await resolveAssetsDir(options.assetsDir, [])
    : undefined;
  const free = bundle.proposals.filter((spec) => spec.free);
  if (free.length < 1)
    throw new Error("The bundle needs at least one free proposal to measure.");
  const composed: { id: string; document: string }[] = [];
  const problems: string[] = [];
  for (const spec of free)
    try {
      composed.push({
        id: spec.id,
        document: await composeFreeDocument({
          proposalId: spec.id,
          free: spec.free!,
          assetsRoot,
        }),
      });
    } catch (error) {
      problems.push(
        `${spec.id}: ${error instanceof Error ? error.message : "cannot compose"}`,
      );
    }
  if (problems.length)
    throw new Error(`Cannot compose: ${problems.join(" | ")}`);
  const browser = await (options.launch ?? launchChromium)();
  try {
    const attempts: Record<string, string[]> = {};
    const items = [];
    for (const { id, document } of composed) {
      const views = {} as Record<ViewName, LayoutMeasurement>;
      for (const view of Object.keys(VIEWS) as ViewName[]) {
        const result = await withTimeout(
          measure(browser, document, view),
          options.timeoutMs ?? RENDER_TIMEOUT_MS,
          `${id} (${view} frame)`,
        );
        views[view] = result.measurement;
        if (result.attempts.length)
          attempts[id] = [
            ...new Set([...(attempts[id] ?? []), ...result.attempts]),
          ];
      }
      items.push({ id, views });
    }
    return {
      ...checkLayout(items),
      skipped: bundle.proposals
        .filter((spec) => !spec.free)
        .map((spec) => spec.id),
      attempts,
    };
  } finally {
    await Promise.race([
      browser.close().catch(() => undefined),
      new Promise((done) => setTimeout(done, 5_000)),
    ]);
  }
}

export function formatOutput(output: CheckOutput): string {
  return [
    formatLayoutReport(output),
    ...Object.entries(output.attempts).map(
      ([id, urls]) =>
        `Blocked requests (warning, the session blocks them too) in ${id}: ${urls.join(", ")}`,
    ),
    ...(output.skipped.length
      ? [`Not measured (no free document): ${output.skipped.join(", ")}`]
      : []),
  ].join("\n");
}

const usage =
  "Usage: tsx scripts/check-layout.ts [--assets <dir>] [--json] < bundle.json";
/** Parses the arguments after the script name; throws the usage text on anything else. */
export function parseArguments(args: string[]) {
  let [assetsDir, json] = [undefined as string | undefined, false];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--json") json = true;
    else if (args[i] === "--assets" && args[i + 1])
      assetsDir = resolve(args[++i]!);
    else throw new Error(usage);
  }
  return { assetsDir, json };
}

/** Streams a run reads and writes; `process` supplies them for the real command, tests and the bundled CLI inject their own. */
export interface CheckIo {
  stdin: AsyncIterable<Uint8Array>;
  stdout: { write(text: string): unknown };
  stderr: { write(text: string): unknown };
}

/**
 * The whole command: arguments (without node and the script), bundle on
 * `io.stdin`, report on `io.stdout`, errors as `{"error"}` JSON on `io.stderr`.
 * Returns the exit code instead of setting it: 0: no hard finding (warnings may exist), 1: a hard finding (small text, crossing, overlap), 2: could not run.
 */
export async function run(
  argv: string[],
  io: CheckIo,
  options: { launch?: () => Promise<Browser> } = {},
): Promise<number> {
  try {
    const { assetsDir, json } = parseArguments(argv);
    const output = await checkBundle(
      await readBounded(io.stdin, MAX_BUNDLE_BYTES),
      { assetsDir, launch: options.launch },
    );
    io.stdout.write(
      `${json ? JSON.stringify(output) : formatOutput(output)}\n`,
    );
    return output.ok ? 0 : 1;
  } catch (error: unknown) {
    io.stderr.write(
      `${JSON.stringify({
        error: error instanceof Error ? error.message : "Unknown error",
      })}\n`,
    );
    return 2;
  }
}

// Only `tsx scripts/check-layout.ts` (the npm script) runs this file directly.
// The file name is checked too: a bundle whose entry file is the executed one
// must not read stdin and run the check; it imports `run` instead.
const entry = process.argv[1];
if (
  entry &&
  import.meta.url === pathToFileURL(entry).href &&
  /^check-layout\.[cm]?[jt]s$/.test(basename(entry))
) {
  // Like console, ignore write errors (a reader that closed the pipe early
  // must not change the check's own exit code).
  for (const stream of [process.stdout, process.stderr])
    stream.on("error", () => undefined);
  void run(process.argv.slice(2), process).then((code) => {
    process.exitCode = code;
    // A hung page must not keep the process alive after the result is known.
    setTimeout(() => process.exit(process.exitCode), 100).unref();
  });
}
