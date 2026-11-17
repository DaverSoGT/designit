import { z } from "zod";
import { DesignSpecSchema } from "../src/core/contracts";
import type { DesignProvider } from "../src/core/pipeline";
import prompt from "./prompts/v1/generation.json";

const envelope = z
  .object({ specs: z.array(DesignSpecSchema).length(6) })
  .strict();
const MAX_OUTPUT_BYTES = 256 * 1024;
const endpoint = "https://api.openai.com/v1/chat/completions";

export interface OpenAIConfig {
  apiKey: string;
  model: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

/** No upstream diagnostics, prompts or credentials cross this boundary. */
export function createOpenAIProvider(config: OpenAIConfig): DesignProvider {
  const fetcher = config.fetch ?? fetch;
  return {
    async generate(request) {
      const controller = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error("timeout"));
        }, config.timeoutMs ?? 30_000);
      });
      const work = async () => {
        const response = await fetcher(endpoint, {
          method: "POST",
          signal: controller.signal,
          headers: {
            authorization: `Bearer ${config.apiKey}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            model: config.model,
            response_format: { type: "json_object" },
            messages: [
              {
                role: "system",
                content: `${prompt.system}\nPrompt version: ${prompt.version}\nDesignSpec schema version 1.0; JSON Schema: ${JSON.stringify(z.toJSONSchema(envelope))}`,
              },
              { role: "user", content: JSON.stringify(request) },
            ],
          }),
        });
        if (!response.ok || !response.body) throw new Error("upstream");
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let size = 0;
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > MAX_OUTPUT_BYTES) {
              controller.abort();
              throw new Error("limit");
            }
            chunks.push(value);
          }
        } finally {
          reader.releaseLock();
        }
        const bytes = new Uint8Array(size);
        let offset = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, offset);
          offset += chunk.length;
        }
        const outer = z
          .object({
            choices: z
              .array(
                z.object({
                  message: z.object({
                    content: z.string().max(MAX_OUTPUT_BYTES),
                  }),
                }),
              )
              .min(1)
              .max(8),
          })
          .parse(
            JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)),
          );
        return envelope.parse(JSON.parse(outer.choices[0]!.message.content))
          .specs;
      };
      try {
        return await Promise.race([work(), timeout]);
      } catch {
        controller.abort();
        throw new Error("AI provider request failed");
      } finally {
        if (timer) clearTimeout(timer);
      }
    },
  };
}
