import { randomBytes, timingSafeEqual } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
const limit = MAX_BUNDLE_BYTES + 4096;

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
  return Buffer.concat(parts).toString("utf8");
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
    req.once("end", () => resolve(Buffer.concat(parts).toString("utf8")));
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
  const root = process.cwd();
  const assetsRoot =
    options.assetsDir === undefined
      ? undefined
      : await resolveAssetsDir(options.assetsDir, [
          root,
          searchForWorkspaceRoot(root),
        ]);
  let selectedId: string | null = null;
  let version = 0;
  const browserToken = randomBytes(32).toString("base64url");
  const agentToken = randomBytes(32).toString("base64url");
  let origin = "";
  const cacheDir = await mkdtemp(join(tmpdir(), "agent-visual-vite-"));
  const cleanup = () => rm(cacheDir, { recursive: true, force: true });
  const plugin: Plugin = {
    name: "isolated-agent-visual-session",
    // Vite can close itself on SIGTERM independently of our CLI handler.
    closeServer: cleanup,
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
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
      server: { host: "127.0.0.1", port: 0, strictPort: true, cors: false },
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
