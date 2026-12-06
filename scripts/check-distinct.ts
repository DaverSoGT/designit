import type { Browser } from "playwright-core";
import { basename, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  checkDistinctness,
  formatReport,
  type DistinctReport,
  type PixelGrid,
  type RenderedProposal,
  type TextSample,
} from "../src/core/distinctiveness";
import { composeFreeDocument, resolveAssetsDir } from "../server/free-document";
import { launchChromium } from "../src/cli/chromium";
import { readBounded } from "../server/input";
import {
  importAdaptiveBundle,
  MAX_BUNDLE_BYTES,
} from "../src/studio/adaptive-import";

/**
 * Visual distinctiveness check for the free proposals of a bundle. Each
 * document is composed by the session's own composer (assets inlined, CSP
 * injected), loaded in a sandboxed iframe (allow-scripts, opaque origin, host
 * page with frame-src about:) in a fresh Chromium context with every request
 * aborted, and screenshotted at a fixed viewport. Comparison lives in
 * src/core/distinctiveness.ts. Fully offline: nothing leaves the machine, and
 * any attempted request or CSP violation is reported in `attempts`.
 */
export const VIEWPORT = { width: 1280, height: 800 } as const;
/** Screenshot pixels averaged into one analysed pixel (1280x800 -> 128x80). */
export const BLOCK = 10;
/** Time for scripts and transitions to settle before the screenshot. */
export const SETTLE_MS = 400;
export const RENDER_TIMEOUT_MS = 30_000;

export interface CheckOutput extends DistinctReport {
  /** Proposals without a free document; not compared. */
  skipped: string[];
  /** Per proposal: requests that reached the network layer or CSP violations (all blocked). */
  attempts: Record<string, string[]>;
}

const HOST = `<!doctype html><meta http-equiv="Content-Security-Policy" content="frame-src about:"><style>html,body{margin:0;height:100%;overflow:hidden}iframe{border:0;display:block;width:100vw;height:100vh}</style><iframe sandbox="allow-scripts"></iframe>`;
const CSP_PROBE = `document.addEventListener("securitypolicyviolation", (e) => { (window.__csp = window.__csp || []).push(e.blockedURI + " (" + e.violatedDirective + ")"); });`;
// Plain strings, not functions: tsx's keepNames helpers do not exist in the page.
const EXTRACT = `(() => {
  const vh = innerHeight, vw = innerWidth, text = [];
  let visuals = 0;
  for (const el of [document.body, ...document.body.querySelectorAll("*")]) {
    if (el.parentElement && el.parentElement.closest("svg")) continue;
    const cs = getComputedStyle(el), r = el.getBoundingClientRect(), tag = el.tagName.toLowerCase();
    if (cs.display === "none" || cs.visibility === "hidden" || +cs.opacity < 0.05 || r.width < 1 || r.height < 1 || r.bottom <= 0 || r.right <= 0 || r.top >= vh || r.left >= vw) continue;
    const big = r.width >= 48 && r.height >= 48;
    if (["img", "video", "canvas", "object", "embed", "svg"].includes(tag)) { if (big && (tag !== "img" || el.naturalWidth > 0)) visuals++; }
    else if (big && el !== document.body && cs.backgroundImage !== "none" && r.width * r.height < 0.9 * vw * vh) visuals++;
    let chars = 0;
    for (const n of el.childNodes) if (n.nodeType === 3) chars += n.textContent.trim().length;
    if (chars) text.push({ family: cs.fontFamily.split(",")[0].trim().replace(/^["']|["']$/g, "").toLowerCase(), size: parseFloat(cs.fontSize), weight: parseInt(cs.fontWeight, 10) || 400, chars });
  }
  return { text: text.slice(0, 500), visuals, csp: window.__csp || [] };
})()`;
const downscale = (png: Buffer) => `(async () => {
  const img = new Image();
  img.src = "data:image/png;base64,${png.toString("base64")}";
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = img.width; canvas.height = img.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const k = ${BLOCK}, width = Math.floor(canvas.width / k), height = Math.floor(canvas.height / k), data = [];
  for (let by = 0; by < height; by++) for (let bx = 0; bx < width; bx++) {
    const sum = [0, 0, 0];
    for (let y = by * k; y < by * k + k; y++) for (let x = bx * k; x < bx * k + k; x++)
      for (let c = 0; c < 3; c++) sum[c] += px[(y * canvas.width + x) * 4 + c];
    data.push(Math.round(sum[0] / (k * k)), Math.round(sum[1] / (k * k)), Math.round(sum[2] / (k * k)), 255);
  }
  return { width, height, data };
})()`;

async function render(
  browser: Browser,
  id: string,
  document: string,
): Promise<{ proposal: RenderedProposal; attempts: string[] }> {
  const context = await browser.newContext({
    viewport: VIEWPORT,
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
    await page.setContent(HOST);
    await page.evaluate(
      `new Promise((done) => { const f = document.querySelector("iframe"); f.onload = () => done(); f.srcdoc = ${JSON.stringify(document)}; })`,
    );
    const frame = await (await page
      .locator("iframe")
      .elementHandle())!.contentFrame();
    if (!frame) throw new Error("the document frame did not load");
    await page.waitForTimeout(SETTLE_MS);
    const { text, visuals, csp } = (await frame.evaluate(EXTRACT)) as {
      text: TextSample[];
      visuals: number;
      csp: string[];
    };
    const png = await page.screenshot({
      animations: "disabled",
      caret: "hide",
    });
    for (const entry of csp) attempts.add(entry);
    // Decode in a separate, unrestricted page: data: only, no network involved.
    const analysis = await browser.newPage();
    try {
      const grid = (await analysis.evaluate(downscale(png))) as PixelGrid;
      return {
        proposal: { id, grid, text, visuals },
        attempts: [...attempts]
          .filter((url) => !/^(data|about):/.test(url))
          .map((url) => url.slice(0, 120)),
      };
    } finally {
      await analysis.close();
    }
  } finally {
    await context.close();
  }
}

/** Composes, renders and compares the free proposals of a bundle. Throws on invalid input or unrenderable documents. */
export async function checkBundle(
  input: string,
  options: {
    assetsDir?: string | undefined;
    /** Replaces the default Chromium launch (the CLI passes one that offers to install it). */
    launch?: () => Promise<Browser>;
  } = {},
): Promise<CheckOutput> {
  const bundle = importAdaptiveBundle(input);
  const assetsRoot = options.assetsDir
    ? await resolveAssetsDir(options.assetsDir, [])
    : undefined;
  const free = bundle.proposals.filter((spec) => spec.free);
  if (free.length < 2)
    throw new Error("The bundle needs at least two free proposals to compare.");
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
    const rendered: RenderedProposal[] = [];
    const attempts: Record<string, string[]> = {};
    for (const { id, document } of composed) {
      const result = await render(browser, id, document);
      rendered.push(result.proposal);
      if (result.attempts.length) attempts[id] = result.attempts;
    }
    return {
      ...checkDistinctness(rendered),
      skipped: bundle.proposals
        .filter((spec) => !spec.free)
        .map((spec) => spec.id),
      attempts,
    };
  } finally {
    await browser.close();
  }
}

export function formatOutput(output: CheckOutput): string {
  return [
    formatReport(output),
    ...Object.entries(output.attempts).map(
      ([id, urls]) =>
        `Blocked requests (warning, the session blocks them too) in ${id}: ${urls.join(", ")}`,
    ),
    ...(output.skipped.length
      ? [`Not compared (no free document): ${output.skipped.join(", ")}`]
      : []),
  ].join("\n");
}

const usage =
  "Usage: tsx scripts/check-distinct.ts [--assets <dir>] [--json] < bundle.json";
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
 * Returns the exit code instead of setting it: 0: distinct, 1: a pair is too similar or a proposal is generic, 2: could not run.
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

// Only `tsx scripts/check-distinct.ts` (the npm script) runs this file directly.
// The file name is checked too: a bundle whose entry file is the executed one
// must not read stdin and run the check; it imports `run` instead.
const entry = process.argv[1];
if (
  entry &&
  import.meta.url === pathToFileURL(entry).href &&
  /^check-distinct\.[cm]?[jt]s$/.test(basename(entry))
) {
  // Like console, ignore write errors (a reader that closed the pipe early
  // must not change the check's own exit code).
  for (const stream of [process.stdout, process.stderr])
    stream.on("error", () => undefined);
  void run(process.argv.slice(2), process).then((code) => {
    process.exitCode = code;
  });
}
