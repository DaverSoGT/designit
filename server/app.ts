import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { z } from "zod";
import {
  ProjectBriefSchema,
  UXAnalysisSchema,
  DesignSpecSchema,
  EvaluationReportSchema,
} from "../src/core/contracts";
import { generateDesigns, type DesignProvider } from "../src/core/pipeline";

const MAX_BODY = 128 * 1024;
const requestSchema = z
  .object({ brief: ProjectBriefSchema, seed: z.string().max(128) })
  .strict();
const resultSchema = z
  .object({
    brief: ProjectBriefSchema,
    analysis: UXAnalysisSchema,
    specs: z.array(DesignSpecSchema).max(6),
    diversity: z.object({
      ok: z.boolean(),
      accepted: z.array(DesignSpecSchema).max(6),
      rejected: z
        .array(z.object({ id: z.string(), reason: z.string() }))
        .max(60),
      comparisons: z
        .array(
          z.object({
            leftId: z.string(),
            rightId: z.string(),
            similarity: z.number(),
            explanation: z.string(),
          }),
        )
        .max(180),
      attempts: z.number().int().min(1).max(2),
      errors: z.array(z.string()).max(3),
    }),
    evaluations: z.array(EvaluationReportSchema).max(6),
    stages: z
      .array(
        z.object({ name: z.string(), durationMs: z.number().nonnegative() }),
      )
      .max(10),
  })
  .strict();
export interface ServiceConfig {
  provider: DesignProvider | null;
  model: string | null;
  maxConcurrent?: number;
  bodyTimeoutMs?: number;
}
const allowedOrigins = new Set([
  "http://127.0.0.1:5173",
  "http://localhost:5173",
]);
function send(res: ServerResponse, status: number, data: unknown) {
  if (res.destroyed || res.writableEnded) return;
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  res.end(JSON.stringify(data));
}
function readBody(req: IncomingMessage, timeoutMs: number): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    const finish = (error?: number) => {
      clearTimeout(timer);
      req.removeListener("data", onData);
      req.removeListener("end", onEnd);
      req.removeListener("aborted", onAbort);
      req.removeListener("error", onAbort);
      if (error) {
        req.resume();
        reject(error);
      } else {
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
        } catch {
          reject(400);
        }
      }
    };
    const onData = (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY) finish(413);
      else chunks.push(chunk);
    };
    const onEnd = () => finish();
    const onAbort = () => finish(400);
    const timer = setTimeout(() => finish(408), timeoutMs);
    req.on("data", onData);
    req.once("end", onEnd);
    req.once("aborted", onAbort);
    req.once("error", onAbort);
  });
}

export function createService(config: ServiceConfig) {
  let active = 0;
  const server = createServer(async (req, res) => {
    const host = req.headers.host ?? "";
    if (!/^(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/.test(host))
      return send(res, 403, { error: "Forbidden host" });
    const origin = req.headers.origin;
    if (origin && !allowedOrigins.has(origin))
      return send(res, 403, { error: "Forbidden origin" });
    if (origin) {
      res.setHeader("access-control-allow-origin", origin);
      res.setHeader("vary", "Origin");
    }
    if (req.method === "OPTIONS" && req.url === "/api/generate" && origin) {
      res.writeHead(204, {
        "access-control-allow-methods": "POST",
        "access-control-allow-headers": "content-type",
      });
      return res.end();
    }
    if (req.method === "GET" && req.url === "/api/status")
      return send(res, 200, {
        configured: !!config.provider,
        provider: "openai",
        model: config.model,
      });
    if (req.method !== "POST" || req.url !== "/api/generate")
      return send(res, 404, { error: "Not found" });
    if (
      !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(
        req.headers["content-type"] ?? "",
      )
    )
      return send(res, 415, { error: "Expected application/json" });
    if (!config.provider)
      return send(res, 503, { error: "Provider is not configured" });
    if (active >= (config.maxConcurrent ?? 2))
      return send(res, 503, { error: "Service busy" });
    active++;
    try {
      if (Number(req.headers["content-length"] ?? 0) > MAX_BODY)
        return send(res, 413, { error: "Request too large" });
      let input: unknown;
      try {
        input = await readBody(req, config.bodyTimeoutMs ?? 10_000);
      } catch (status) {
        return send(res, typeof status === "number" ? status : 400, {
          error: status === 413 ? "Request too large" : "Invalid request body",
        });
      }
      const parsed = requestSchema.safeParse(input);
      if (!parsed.success)
        return send(res, 400, { error: "Invalid generation request" });
      const result = await generateDesigns(parsed.data.brief, {
        seed: parsed.data.seed,
        provider: config.provider,
      });
      if (!result.diversity.ok)
        return send(res, 502, {
          error: "Provider could not generate valid diverse designs",
        });
      const validated = resultSchema.safeParse(result);
      if (!validated.success)
        return send(res, 502, { error: "Invalid generation result" });
      return send(res, 200, validated.data);
    } catch {
      return send(res, 500, { error: "Generation failed" });
    } finally {
      active--;
    }
  });
  server.requestTimeout = 15_000;
  server.headersTimeout = 10_000;
  return server;
}
