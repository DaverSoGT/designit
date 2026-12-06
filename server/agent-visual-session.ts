import { randomBytes, timingSafeEqual } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, readdir, realpath, stat } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { importAdaptiveBundle } from "../src/studio/adaptive-import";
import { exportAdaptiveTokens } from "../src/core/adaptive-tokens";
import { decodeUtf8, REQUEST_LIMIT } from "./input";
import { openRoundOutput, type RoundOutput } from "./round-output";
import {
  composeFreeDocument,
  FreeDocumentError,
  resolveAssetsDir,
} from "./free-document";

const prefix = "/__agent_visual/";
/**
 * Policy for every HTML response of the session. A free document cannot be
 * stopped by its own CSP from navigating its iframe (`location.href = "https://…"`),
 * so the embedding page must restrict nested frames: only `about:srcdoc` may
 * load (docs/agent-visual-session.md). Only `frame-src` is set, so the app's
 * module scripts are unaffected.
 */
export const EMBEDDER_CSP = "frame-src about:";

const POLICY = "content-security-policy";
const isHtml = (value: unknown) =>
  String(Array.isArray(value) ? value[value.length - 1] : (value ?? ""))
    .split(";")[0]!
    .trim()
    .toLowerCase() === "text/html";
const values = (value: unknown): string[] =>
  value === undefined || value === null
    ? []
    : Array.isArray(value)
      ? value.map(String)
      : [String(value)];

/**
 * Adds `frame-src about:` to every response that is `text/html`, judged by the
 * response itself when its head is written (not by path or `Accept`), however
 * the head is set: `setHeader` before `end`, or `writeHead` with an object or
 * raw array. A policy the response already has is kept; browsers enforce both.
 * HTML is also `Cache-Control: no-store`.
 */
export function enforceEmbedderPolicy(res: ServerResponse) {
  const original = res.writeHead.bind(res) as (...args: unknown[]) => unknown;
  res.writeHead = ((...args: unknown[]) => {
    const index = args.findIndex(
      (arg, position) =>
        position > 0 && arg !== null && typeof arg === "object",
    );
    let given = index < 0 ? undefined : args[index];
    let type: unknown = res.getHeader("content-type");
    let policies = values(res.getHeader(POLICY));
    if (Array.isArray(given)) {
      // Raw form: [name, value, name, value, ...]. Read it, never mutate it.
      const raw = given as unknown[];
      const copy: unknown[] = [];
      for (let at = 0; at < raw.length; at += 2) {
        const name = String(raw[at]).toLowerCase();
        if (name === "content-type") type = raw[at + 1];
        if (name === POLICY) policies = policies.concat(values(raw[at + 1]));
        else copy.push(raw[at], raw[at + 1]);
      }
      given = copy;
    } else if (given) {
      const copy: Record<string, unknown> = {};
      for (const [name, value] of Object.entries(given)) {
        if (name.toLowerCase() === "content-type") type = value;
        if (name.toLowerCase() === POLICY)
          policies = policies.concat(values(value));
        else copy[name] = value;
      }
      given = copy;
    }
    if (isHtml(type) && !policies.includes(EMBEDDER_CSP))
      policies.push(EMBEDDER_CSP);
    if (policies.length) res.setHeader(POLICY, policies);
    // A cached copy of the page must never outlive its policy (see `isPagePath`).
    if (isHtml(type)) res.setHeader("Cache-Control", "no-store");
    if (index >= 0) args[index] = given;
    return original(...args);
  }) as typeof res.writeHead;
}

function readRequest(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const parts: Buffer[] = [];
    let size = 0;
    const onData = (chunk: Buffer) => {
      size += chunk.length;
      if (size > REQUEST_LIMIT) {
        req.off("data", onData);
        req.resume();
        reject(new Error("Input exceeds size limit."));
      } else parts.push(chunk);
    };
    req.on("data", onData);
    req.once("end", () => {
      try {
        resolve(decodeUtf8(Buffer.concat(parts)));
      } catch (error) {
        reject(error);
      }
    });
    req.once("error", reject);
    req.once("aborted", () => reject(new Error("Request aborted.")));
  });
}

function authorized(req: IncomingMessage, token: string) {
  const value = req.headers.authorization ?? "";
  const expected = `Bearer ${token}`;
  return (
    Buffer.byteLength(value) === Buffer.byteLength(expected) &&
    timingSafeEqual(Buffer.from(value), Buffer.from(expected))
  );
}

/**
 * The package directory, derived from this module and never from
 * `process.cwd()`: the studio build is looked up here, so what the session
 * serves does not depend on where the CLI was launched. This module sits one
 * level below the package root both from source (`server/`) and inside the
 * bundled command (`dist-cli/designit.js`), so `..` is the root in both.
 */
const packageRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));

/** Message for a missing or unusable build (`npm run build` produces it). */
const buildMissing = (dir: string) =>
  new Error(`Studio build not found in ${dir}. Run \`npm run build\` first.`);

/** Total bytes of the build the session keeps in memory. */
const MAX_BUILD_BYTES = 64 * 1024 * 1024;

/** Names the session serves: no dot files, `%`, backslashes, spaces or NUL. */
const SERVED_NAME = /^[A-Za-z0-9][A-Za-z0-9._+@=~-]*$/;

const CONTENT_TYPES: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".wasm": "application/wasm",
};

interface StaticFile {
  body: Buffer;
  type: string;
}

/** Reads a regular file without following a link at its last component. */
async function readRegular(path: string): Promise<Buffer | null> {
  let handle;
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  } catch {
    return null;
  }
  try {
    return (await handle.stat()).isFile() ? await handle.readFile() : null;
  } finally {
    await handle.close();
  }
}

/**
 * Loads the studio build into memory as an exact allowlist: URL path to bytes.
 * Only `index.html` (as `/` and `/index.html`) and the regular files under the
 * build's `assets/` directory (recursively) are in it; names must match
 * `SERVED_NAME` and links are skipped. After startup the session never touches
 * the file system to serve a page, so no request path can select a file.
 * `dir` may be reached through a symbolic link (a global install): its real
 * path is what is read.
 */
async function loadStudioBuild(dir: string) {
  let root: string;
  try {
    root = await realpath(dir);
    if (!(await stat(root)).isDirectory()) throw new Error("not a directory");
  } catch {
    throw buildMissing(dir);
  }
  const files = new Map<string, StaticFile>();
  let total = 0;
  const keep = (url: string, body: Buffer, type: string) => {
    total += body.length;
    if (total > MAX_BUILD_BYTES) throw new Error("Studio build is too large.");
    files.set(url, { body, type });
  };
  const index = await readRegular(join(root, "index.html"));
  if (!index) throw buildMissing(dir);
  const html = "text/html; charset=utf-8";
  keep("/", index, html);
  keep("/index.html", index, html);
  const walk = async (directory: string, url: string) => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (!SERVED_NAME.test(entry.name)) continue;
      const path = join(directory, entry.name);
      if (entry.isDirectory()) await walk(path, `${url}/${entry.name}`);
      else if (entry.isFile()) {
        const body = await readRegular(path);
        if (body)
          keep(
            `${url}/${entry.name}`,
            body,
            // Anything else (including .html) is opaque bytes, never a page.
            CONTENT_TYPES[extname(entry.name).toLowerCase()] ??
              "application/octet-stream",
          );
      }
    }
  };
  const assets = join(root, "assets");
  if ((await lstat(assets).catch(() => null))?.isDirectory())
    await walk(assets, "/assets");
  // The snapshot is immutable, so a build caught mid-rebuild would never heal:
  // every local script, stylesheet and modulepreload the page needs must be in it.
  for (const tag of index
    .toString("utf8")
    .match(/<(?:script|link)\b[^>]*>/gi) ?? []) {
    const rel = /\brel\s*=\s*["']?([^"'\s>]+)/i.exec(tag)?.[1]?.toLowerCase();
    const attr = /^<script/i.test(tag) ? "src" : "href";
    if (attr === "href" && rel !== "stylesheet" && rel !== "modulepreload")
      continue;
    const ref = new RegExp(`\\b${attr}\\s*=\\s*["']([^"']+)["']`, "i").exec(
      tag,
    )?.[1];
    if (!ref) continue;
    let local: URL;
    try {
      local = new URL(ref, "http://studio.invalid/");
    } catch {
      continue;
    }
    if (local.host === "studio.invalid" && !files.has(local.pathname))
      throw new Error(
        `Studio build is incomplete: ${local.pathname} is missing. Run \`npm run build\` again.`,
      );
  }
  return { root, files };
}

function reply(
  res: ServerResponse,
  status: number,
  body: unknown,
  extra: Record<string, string> = {},
) {
  res.writeHead(status, {
    ...extra,
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'none'",
  });
  res.end(JSON.stringify(body));
}

export interface VisualSessionOptions {
  /**
   * Directory with free-mode asset bytes at `<dir>/<proposalId>/<assetId>`. It
   * must lie outside the package and the studio build (see `resolveAssetsDir`);
   * the launch directory is allowed because it is never served.
   */
  assetsDir?: string | undefined;
  /**
   * Directory with the studio build (`vite build` output). Defaults to `dist/`
   * in the package. Meant for tests; the CLI does not expose it.
   */
  studioDir?: string | undefined;
  /**
   * Directory where the round is saved (see `server/round-output.ts`): the
   * served bundle, every accepted replacement and, on choose, the chosen
   * proposal and its free document. Created when missing; it must lie outside
   * the package and the studio build. Without it nothing is written.
   */
  outDir?: string | undefined;
  /**
   * Receives one JSON line (`{"warning": "..."}` plus a newline) for each write
   * to `outDir` that fails after startup; the session carries on. Defaults to
   * stderr. It never receives a token.
   */
  onOutputError?: ((line: string) => void) | undefined;
}

const serialize = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/**
 * An isolated, ephemeral session: a plain `node:http` server that serves the
 * prebuilt studio and the token-guarded `/__agent_visual/` API. Nothing from
 * Vite is loaded at run time.
 */
export async function startVisualSession(
  input: string,
  options: VisualSessionOptions = {},
) {
  let bundle = importAdaptiveBundle(input);
  const studio = await loadStudioBuild(
    options.studioDir ?? join(packageRoot, "dist"),
  );
  // The server never serves the launch directory, only the in-memory build, so
  // an assets directory inside the launch directory is allowed. The package
  // and the build (what the session does serve) are refused, and so is
  // anything that contains them.
  const assetsRoot =
    options.assetsDir === undefined
      ? undefined
      : await resolveAssetsDir(options.assetsDir, [studio.root, packageRoot]);
  const rounds: RoundOutput | undefined =
    options.outDir === undefined
      ? undefined
      : await openRoundOutput({
          dir: options.outDir,
          protectedRoots: [studio.root, packageRoot],
          bundle: serialize(bundle),
          report:
            options.onOutputError ?? ((line) => process.stderr.write(line)),
        });
  let selectedId: string | null = null;
  let version = 0;
  const browserToken = randomBytes(32).toString("base64url");
  const agentToken = randomBytes(32).toString("base64url");
  let origin = "";
  const handle = (req: IncomingMessage, res: ServerResponse) => {
    enforceEmbedderPolicy(res);
    if (
      req.headers.host !== new URL(origin).host ||
      !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
        req.socket.remoteAddress ?? "",
      )
    ) {
      reply(res, 403, { error: "Forbidden host." });
      return;
    }
    const target = req.url ?? "";
    const mark = target.indexOf("?");
    const path = mark < 0 ? target : target.slice(0, mark);
    const query = mark < 0 ? "" : target.slice(mark + 1);
    if (!path.startsWith(prefix)) {
      // Exact lookup of the raw path in the build allowlist: no decoding,
      // no normalization, so nothing but an enumerated file can match.
      const file = studio.files.get(path);
      if (!file) {
        reply(res, 403, { error: "Forbidden." });
        return;
      }
      if (req.method !== "GET" && req.method !== "HEAD") {
        reply(
          res,
          405,
          { error: "Method not allowed." },
          { Allow: "GET, HEAD" },
        );
        return;
      }
      // No validators and conditional headers ignored: always a full 200
      // (with the embedder policy on HTML), never a bare 304.
      res.writeHead(200, {
        "Content-Type": file.type,
        "Content-Length": file.body.length,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
      });
      res.end(req.method === "HEAD" ? undefined : file.body);
      return;
    }
    void (async () => {
      const browserRoute =
        path === `${prefix}snapshot` ||
        path === `${prefix}document` ||
        path === `${prefix}choose`;
      const agentRoute =
        path === `${prefix}status` || path === `${prefix}replace`;
      if (!browserRoute && !agentRoute) {
        reply(res, 404, { error: "Not found." });
        return;
      }
      if (!authorized(req, browserRoute ? browserToken : agentToken)) {
        reply(res, 401, { error: "Unauthorized." });
        return;
      }
      const isRead =
        path === `${prefix}snapshot` ||
        path === `${prefix}document` ||
        path === `${prefix}status`;
      if (req.method !== (isRead ? "GET" : "POST")) {
        reply(res, 405, { error: "Method not allowed." });
        return;
      }
      if (path === `${prefix}document`) {
        const params = new URLSearchParams(query);
        const id = params.get("id");
        if (id === null || [...params.keys()].length !== 1) {
          reply(res, 400, { error: "Expected exactly one id parameter." });
          return;
        }
        // Capture one consistent view before any await: a concurrent
        // replace must not mix its version with another document.
        const proposal = bundle.proposals.find((item) => item.id === id);
        const current = version;
        if (!proposal) {
          reply(res, 404, { error: "Unknown proposal." });
          return;
        }
        if (!proposal.free) {
          reply(res, 404, { error: "Proposal has no free document." });
          return;
        }
        try {
          const document = await composeFreeDocument({
            proposalId: proposal.id,
            free: proposal.free,
            assetsRoot,
          });
          reply(res, 200, { id: proposal.id, version: current, document });
        } catch (error) {
          if (error instanceof FreeDocumentError)
            reply(res, error.status, { error: error.message });
          else throw error;
        }
        return;
      }
      if (isRead) {
        reply(
          res,
          200,
          browserRoute
            ? { bundle, selectedId, version }
            : { selectedId, version },
        );
        return;
      }
      if (
        (browserRoute && req.headers.origin !== origin) ||
        (req.headers.origin && req.headers.origin !== origin)
      ) {
        reply(res, 403, { error: "Invalid origin." });
        return;
      }
      if (
        req.headers["content-type"]?.split(";")[0]?.trim() !==
        "application/json"
      ) {
        reply(res, 415, { error: "Expected JSON." });
        return;
      }
      let data: unknown;
      try {
        data = JSON.parse(await readRequest(req));
      } catch {
        reply(res, 400, { error: "Invalid or oversized JSON." });
        return;
      }
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        reply(res, 400, { error: "Invalid request." });
        return;
      }
      const request = data as Record<string, unknown>;
      const keys =
        path === `${prefix}choose`
          ? ["id", "version"]
          : ["id", "version", "bundle"];
      if (
        Object.keys(request).length !== keys.length ||
        keys.some((key) => !(key in request)) ||
        typeof request.id !== "string" ||
        !Number.isSafeInteger(request.version) ||
        (request.version as number) < 0
      ) {
        reply(res, 400, { error: "Invalid request." });
        return;
      }
      if (request.version !== version) {
        reply(res, 409, { error: "Stale version." });
        return;
      }
      let persisted: Promise<void> | undefined;
      if (path === `${prefix}choose`) {
        if (!bundle.proposals.some((proposal) => proposal.id === request.id)) {
          reply(res, 400, { error: "Unknown proposal." });
          return;
        }
        selectedId = request.id;
        version++;
        const chosen = bundle.proposals.find(
          (proposal) => proposal.id === selectedId,
        )!;
        const { free } = chosen;
        // Queued here, with the state change; written before the reply below.
        persisted = rounds?.chosen({
          id: chosen.id,
          proposal: serialize(chosen),
          tokens: () => exportAdaptiveTokens(chosen),
          document: free
            ? () =>
                composeFreeDocument({ proposalId: chosen.id, free, assetsRoot })
            : undefined,
          version,
        });
      } else {
        if (selectedId === null || request.id !== selectedId) {
          reply(res, 409, { error: "Selection changed." });
          return;
        }
        let candidate: typeof bundle;
        try {
          candidate = importAdaptiveBundle(JSON.stringify(request.bundle));
        } catch {
          reply(res, 400, { error: "Invalid bundle." });
          return;
        }
        const replacement = candidate.proposals.find(
          (proposal) => proposal.id === selectedId,
        );
        if (!replacement) {
          reply(res, 400, { error: "Selected proposal missing." });
          return;
        }
        // Validate the actual result too: the candidate may have altered other proposals
        // or brief, while this operation must preserve them exactly.
        const nextBundle = {
          ...bundle,
          proposals: bundle.proposals.map((proposal) =>
            proposal.id === selectedId ? replacement : proposal,
          ),
        };
        const previous = bundle;
        try {
          bundle = importAdaptiveBundle(JSON.stringify(nextBundle));
        } catch {
          reply(res, 400, {
            error: "Replacement is incompatible with the session.",
          });
          return;
        }
        version++;
        persisted = rounds?.replaced({
          previousBundle: serialize(previous),
          previousVersion: request.version as number,
          bundle: serialize(bundle),
          version,
          selectedId,
        });
      }
      // Fix the answer before waiting: another request may change the state meanwhile.
      const result = { selectedId, version };
      // Never rejects; a failed write is reported on stderr and changes nothing here.
      await persisted;
      reply(res, 200, result);
    })().catch(() => {
      if (!res.headersSent) reply(res, 500, { error: "Internal error." });
      else res.end();
    });
  };
  const server = createServer(handle);
  try {
    await new Promise<void>((done, fail) => {
      server.once("error", fail);
      server.listen(0, "127.0.0.1", () => {
        server.off("error", fail);
        done();
      });
    });
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("Could not bind session server.");
    origin = `http://127.0.0.1:${address.port}`;
    return {
      origin,
      browserToken,
      agentToken,
      previewUrl: `${origin}/?agentVisual=1#${browserToken}`,
      close: async () => {
        // Let queued writes settle so the saved round is complete when this returns.
        await rounds?.idle();
        await new Promise<void>((done) => {
          server.close(() => done());
          server.closeAllConnections();
        });
      },
    };
  } catch (error) {
    server.close();
    throw error;
  }
}
