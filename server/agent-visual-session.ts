import { randomBytes, timingSafeEqual } from "node:crypto";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createServer, searchForWorkspaceRoot, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import {
  importAdaptiveBundle,
  MAX_BUNDLE_BYTES,
} from "../src/studio/adaptive-import";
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
 * load (docs/agent-visual-session.md). Only `frame-src` is set, so Vite's HMR
 * client and module scripts are unaffected.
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

const limit = MAX_BUNDLE_BYTES + 4096;

/**
 * Strict UTF-8: invalid bytes are rejected, never replaced with U+FFFD. One
 * leading byte order mark is accepted and stripped (TextDecoder's default; it
 * is valid UTF-8 and common in files saved by Windows editors); JSON.parse
 * would otherwise refuse it. The error never includes the input.
 */
export function decodeUtf8(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error("Input is not valid UTF-8.");
  }
}

export async function readBounded(
  stream: AsyncIterable<Uint8Array>,
  max = limit,
): Promise<string> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.byteLength;
    if (size > max) throw new Error("Input exceeds size limit.");
    parts.push(Buffer.from(chunk));
  }
  return decodeUtf8(Buffer.concat(parts));
}

function readRequest(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const parts: Buffer[] = [];
    let size = 0;
    const onData = (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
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
 * The package directory (the parent of `server/`), derived from this module and
 * never from `process.cwd()`: it is the session's Vite root, so what the session
 * can serve does not depend on where the CLI was launched.
 */
const packageRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));

/**
 * Whether the `/@fs/` URL tail lies inside `root`. Both sides use one form:
 * forward slashes, no leading slash before a drive letter (`/C:/x` and `C:\x`
 * agree), and case-folded on Windows, where Vite emits `/@fs/C:/…`.
 */
export function isInsideFsRoot(
  tail: string,
  root: string,
  foldCase = process.platform === "win32",
) {
  const form = (value: string) => {
    const plain = value
      .replace(/\\/g, "/")
      .replace(/^\/(?=[A-Za-z]:\/)/, "")
      .replace(/\/+$/, "");
    return foldCase ? plain.toLowerCase() : plain;
  };
  return form(tail).startsWith(`${form(root)}/`);
}

/**
 * Paths Vite answers with HTML: the page, any `.html` file and directory URLs.
 * Vite answers a matching `If-None-Match` with a bare 304 that has no
 * `Content-Type`, so the policy would be missing from the revalidated page.
 * The session drops the conditional headers for these paths and always sends a
 * full 200 (with the policy, `no-store`). Modules and JSON keep revalidating.
 */
export const isPagePath = (path: string) => /(^|\/)$|\.html?$/i.test(path);

/**
 * The only URL paths the agent visual app loads (measured from what the browser
 * requests in `tests/e2e/agent-visual-*.spec.ts`): the page itself, its modules
 * under `src/`, Vite's client and React Refresh runtime, dependencies under
 * `node_modules/`, and `/@fs/` files inside `fsRoots` (the optimizer cache).
 * Everything else (project files, docs, tests, the launch directory, virtual
 * `/@id/` ids, deep links) is refused before Vite sees it. Paths are judged
 * after one percent-decoding and rejected when they still contain `%`,
 * backslashes, NUL, empty or dot segments, so no encoding reaches Vite as a
 * different path than the one checked here.
 */
export function isAppPath(rawPath: string, fsRoots: readonly string[]) {
  if (!rawPath.startsWith("/")) return false;
  let path: string;
  try {
    path = decodeURIComponent(rawPath);
  } catch {
    return false;
  }
  if (/[%\\\0]/.test(path)) return false;
  const segments = path.split("/").slice(1);
  if (
    segments.some(
      (segment, index) =>
        segment === "." ||
        segment === ".." ||
        (segment === "" && index < segments.length - 1),
    )
  )
    return false;
  if (path === "/" || path === "/index.html" || path === "/@react-refresh")
    return true;
  if (path.startsWith("/@vite/") || path.startsWith("/src/")) return true;
  // Dependencies, but not `.bin`, `.vite`, `.package-lock.json` and the like.
  if (path.startsWith("/node_modules/") && !path.startsWith("/node_modules/."))
    return true;
  if (path.startsWith("/@fs/"))
    return fsRoots.some((root) =>
      isInsideFsRoot(path.slice("/@fs".length), root),
    );
  return false;
}

function reply(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, {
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
   * must lie outside the Vite project root so the dev server never serves it.
   */
  assetsDir?: string | undefined;
}

/** An isolated, ephemeral session. No plugin is registered in the normal Vite configuration. */
export async function startVisualSession(
  input: string,
  options: VisualSessionOptions = {},
) {
  let bundle = importAdaptiveBundle(input);
  // The launch directory is never served (Vite's root is the package), but an
  // assets directory in it, or in the package or its workspace, is still refused.
  const launchDir = process.cwd();
  const assetsRoot =
    options.assetsDir === undefined
      ? undefined
      : await resolveAssetsDir(options.assetsDir, [
          launchDir,
          searchForWorkspaceRoot(launchDir),
          packageRoot,
          searchForWorkspaceRoot(packageRoot),
        ]);
  let selectedId: string | null = null;
  let version = 0;
  const browserToken = randomBytes(32).toString("base64url");
  const agentToken = randomBytes(32).toString("base64url");
  let origin = "";
  const cacheDir = await mkdtemp(join(tmpdir(), "agent-visual-vite-"));
  const cleanup = () => rm(cacheDir, { recursive: true, force: true });
  // `/@fs/` roots the app may load: its source and dependencies, and the
  // optimizer cache (served as `/@fs/<cacheDir>/deps/…`), in both spellings.
  const fsDirs = [
    join(packageRoot, "src"),
    join(packageRoot, "node_modules"),
    cacheDir,
  ];
  const fsRoots = [
    ...new Set([
      ...fsDirs,
      ...(await Promise.all(
        fsDirs.map((dir) => realpath(dir).catch(() => dir)),
      )),
    ]),
  ];
  const plugin: Plugin = {
    name: "isolated-agent-visual-session",
    // Vite can close itself on SIGTERM independently of our CLI handler.
    closeServer: cleanup,
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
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
        if (!path?.startsWith(prefix)) {
          if (!isAppPath(path, fsRoots)) {
            reply(res, 403, { error: "Forbidden." });
            return;
          }
          if (isPagePath(path)) {
            delete req.headers["if-none-match"];
            delete req.headers["if-modified-since"];
          }
          next();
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
          if (path === `${prefix}choose`) {
            if (
              !bundle.proposals.some((proposal) => proposal.id === request.id)
            ) {
              reply(res, 400, { error: "Unknown proposal." });
              return;
            }
            selectedId = request.id;
            version++;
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
            try {
              bundle = importAdaptiveBundle(JSON.stringify(nextBundle));
            } catch {
              reply(res, 400, {
                error: "Replacement is incompatible with the session.",
              });
              return;
            }
            version++;
          }
          reply(res, 200, { selectedId, version });
        })().catch(() => {
          if (!res.headersSent) reply(res, 500, { error: "Internal error." });
          else res.end();
        });
      });
    },
  };
  let server: Awaited<ReturnType<typeof createServer>> | undefined;
  try {
    server = await createServer({
      configFile: false,
      root: packageRoot,
      cacheDir,
      plugins: [plugin, react()],
      // Keep the renderer and hook consumers in the same optimizer batch.
      optimizeDeps: {
        noDiscovery: true,
        include: [
          "react",
          "react-dom/client",
          "react/jsx-runtime",
          "react/jsx-dev-runtime",
        ],
      },
      server: {
        host: "127.0.0.1",
        port: 0,
        strictPort: true,
        cors: false,
        // Second barrier behind the path allowlist: only the app's source, its
        // dependencies and the optimizer cache. Vite's default deny list stays.
        fs: { strict: true, allow: fsDirs },
      },
      logLevel: "silent",
    });
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === "string")
      throw new Error("Could not bind session server.");
    origin = `http://127.0.0.1:${address.port}`;
    const activeServer = server;
    return {
      origin,
      browserToken,
      agentToken,
      previewUrl: `${origin}/?agentVisual=1#${browserToken}`,
      close: async () => {
        try {
          await activeServer.close();
        } finally {
          await cleanup();
        }
      },
    };
  } catch (error) {
    try {
      await server?.close();
    } finally {
      await cleanup();
    }
    throw error;
  }
}
